import { RIBBON, type VortexParams } from "../core/vortex";
import { EMBER, EMBER_PEAK, GENJUTSU, REVEAL } from "../core/dissolve";
import { HOLO, RAINBOW } from "../core/hologram";
import { DUST_FRONT_SOFT, GLASS } from "../core/dustCube";
import { GRID_COLUMNS, GRID_ROWS, type Gain } from "../core/plateMatch";
import { BOLT_FLOATS } from "../core/boltShape";
import { FIRE_FLOATS, FIRE_RAMP, type FireLight } from "../core/fireShape";
import { atlasCell, ATLAS_COLUMNS, crowBackOutline, crowFrontOutline, crowOutline, wingPose, type Point } from "../core/crowShape";
import type { CompositePlan } from "../core/compositePlan";
import { guidedCoefficients, guidedUpsample } from "../core/guidedMask";
import { CHARM_GRADE, CLOUD_COVER, type HeartFrame } from "../core/charm";
import { CLONE_SHADOW, REVEAL as CLONE_REVEAL, type CloneTone } from "../core/clones";
import { WRAP_STRENGTH, wrapWidth } from "../core/matte";
import { BLOOM_STRENGTH, bloomLevels, GRAIN_SD, grainAmplitude, IDENTITY_LEVELS, type Levels } from "../core/post";
import { SMOKE_FRAME } from "../core/smoke";
import { LOG_LIGHT, type LogLight } from "../core/substitution";
import { HAIR_SHAPE, ONI_FACE, ONI_HORN, REAPER, type ReaperLights, VEIL_SHAPE } from "../core/reaper";

// The GL compositor owns the final frame: the 2D canvas, which holds the whole scene, is uploaded as
// the base texture and the sprites are drawn over it on one WebGL2 OffscreenCanvas.
// Sprites are instanced quads. Per instance: x, y (px, y down), size (px), heading (rad, 0 = facing right), alpha, atlas cell
// (0-7 crow top-view flap frames, 8-11 crow front view, 12-13 feathers, 14 smoke, 15-18 crow back view),
// roll (rad: a crow's bank, a feather's flip).
export const CROW_FLOATS = 7;
const CROW_FRAMES = 12;
const TOP_FRAMES = 8;
const BACK_FIRST = 15;
const BACK_FRAMES = 4;
const CELL = 256;
// The 16 px gutter keeps mip levels up to 4 (1 px of gutter left) from bleeding between cells.
const MAX_MIP = 4;

const VERTEX = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 posSizeHeading;
layout(location = 2) in vec2 alphaFrame;
layout(location = 3) in float roll;
uniform vec2 viewport;
uniform float flip;
out vec2 uv;
out float alpha;
void main() {
  float c = cos(posSizeHeading.w), s = sin(posSizeHeading.w);
  // A crow heading left is mirrored, not turned upside down: its back stays up. A tumbling feather
  // is not, or it would flip each half turn.
  vec2 k = c < 0.0 && alphaFrame.y < ${CROW_FRAMES}.0 - 0.5 ? vec2(corner.x, -corner.y) : corner;
  // Banking tilts the wings toward or away from the camera: the span shortens and the wings shear.
  // A feather flipping end over end only squashes.
  float shear = alphaFrame.y < ${CROW_FRAMES}.0 - 0.5 ? 0.3 * sin(roll) : 0.0;
  k = vec2(k.x + shear * k.y, k.y * cos(roll));
  vec2 p = posSizeHeading.xy + mat2(c, s, -s, c) * (k * posSizeHeading.z);
  gl_Position = vec4(p.x / viewport.x * 2.0 - 1.0, (1.0 - p.y / viewport.y * 2.0) * flip, 0.0, 1.0);
  float cell = floor(alphaFrame.y + 0.5);
  vec2 colRow = vec2(mod(cell, ${ATLAS_COLUMNS}.0), floor(cell / ${ATLAS_COLUMNS}.0));
  uv = (colRow + corner + 0.5) / ${ATLAS_COLUMNS}.0;
  alpha = alphaFrame.x;
}`;

// Stage 3 post terms for synthetic pixels, uniform post = (black, white, grain amplitude, seed):
// the camera's black and white levels, and signed grain that changes every frame.
const POST = `
precision highp int;
uniform highp vec4 post;
float grain(highp vec2 p) {
  uvec2 q = uvec2(p);
  uint h = q.x * 1973u + q.y * 9277u + uint(post.w) * 26699u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  h ^= h >> 16u;
  return (float(h & 65535u) / 65535.0 * 2.0 - 1.0) * post.z;
}
vec3 grade(vec3 c) { return post.x + c * (post.y - post.x); }`;

const FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D atlas;
in vec2 uv;
in float alpha;
out vec4 color;
${POST}
void main() {
  // Premultiplied: the levels and the grain scale with the sprite's own alpha.
  vec4 c = texture(atlas, uv) * alpha;
  color = vec4(post.x * c.a + c.rgb * (post.y - post.x) + grain(gl_FragCoord.xy) * c.a, c.a);
}`;

// Fire: instanced quads, per instance x, y, r (px, y down), alpha, kind (0 ball, 1 burst, 2 ring,
// 3 smoke), progress. q is the pixel's place in radii from the centre, y down.
const FIRE_VERTEX = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 posRadiusAlpha;
layout(location = 2) in vec2 kindProgress;
uniform vec2 viewport;
uniform float flip;
out vec2 q;
out float alpha;
out float kind;
out float progress;
out float seed;
void main() {
  kind = kindProgress.x;
  // Tongues rise past the ball's radius; a ring stays near its own; smoke covers its square.
  float reach = kind > 2.5 ? 1.0 : kind > 1.5 ? 1.15 : 1.6;
  q = corner * 2.0 * reach;
  vec2 p = posRadiusAlpha.xy + q * posRadiusAlpha.z;
  gl_Position = vec4(p.x / viewport.x * 2.0 - 1.0, (1.0 - p.y / viewport.y * 2.0) * flip, 0.0, 1.0);
  alpha = posRadiusAlpha.w;
  progress = kindProgress.y;
  seed = float(gl_InstanceID);
}`;

// The blade's bolts: one quad per segment, a white core and a blue halo by distance to the segment,
// added as light. Each joint is split along its bisector, so every pixel belongs to one segment; the
// polyline's ends get round caps. Additive light is not graded: a black lift would show its quad.
// Palette (look.w): 0 the blade, light only (alpha 0, so it adds); 1 the genjutsu, a purple halo added
// around a near-black core that covers what is under it; 2 the dust cube glass, 3 the reaper soul wisps, both light only.
const BOLT_VERTEX = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 ends;
layout(location = 2) in vec4 look;
layout(location = 3) in vec4 cuts;
uniform vec2 viewport;
uniform float flip;
out vec2 q;
out vec2 fromA;
out vec2 fromB;
out vec4 cut;
out float len;
out float width;
out float alpha;
out float palette;
void main() {
  vec2 a = ends.xy, b = ends.zw;
  float l = length(b - a);
  len = max(1e-3, l);
  // A zero-length segment (a spark on its first frame) still gets a quad: a round dot.
  vec2 u = l > 1e-3 ? (b - a) / l : vec2(1.0, 0.0), n = vec2(-u.y, u.x);
  width = look.x;
  float pad = 10.0 * width;
  q = vec2(mix(-pad, len + pad, corner.x + 0.5), corner.y * 2.0 * pad);
  vec2 p = a + u * q.x + n * q.y;
  gl_Position = vec4(p.x / viewport.x * 2.0 - 1.0, (1.0 - p.y / viewport.y * 2.0) * flip, 0.0, 1.0);
  fromA = p - a;
  fromB = p - b;
  cut = cuts;
  alpha = look.y;
  palette = look.w;
}`;

const vec3 = (c: readonly number[]) => `vec3(${c.map((x) => x.toFixed(3)).join(", ")})`;

const BOLT_FRAGMENT = `#version 300 es
precision highp float;
in vec2 q;
in vec2 fromA;
in vec2 fromB;
in vec4 cut;
in float len;
in float width;
in float alpha;
in float palette;
out vec4 color;
void main() {
  if (dot(fromA, cut.xy) < 0.0 || dot(fromB, cut.zw) > 0.0) discard;
  float d = length(vec2(q.x - clamp(q.x, 0.0, len), q.y));
  float core = exp(-(d / width) * (d / width) * 4.0);
  float halo = 0.5 * exp(-d / (2.5 * width));
  if (palette > 2.5) {
    color = vec4((${vec3(REAPER.stream)} * core + ${vec3(REAPER.soul)} * halo) * alpha, 0.0);
    return;
  }
  if (palette > 1.5) {
    color = vec4((${vec3(GLASS.core)} * core + ${vec3(GLASS.halo)} * halo) * alpha, 0.0);
    return;
  }
  if (palette > 0.5) {
    color = vec4((vec3(0.5, 0.15, 1.0) * halo * (1.0 - core) + vec3(0.05, 0.0, 0.09) * core) * alpha, core * alpha);
    return;
  }
  color = vec4((vec3(core) + vec3(0.35, 0.6, 1.0) * halo) * alpha, 0.0);
}`;

// Flame colour by temperature, from the same stops as fireColor (src/core/fireShape.ts).
const RAMP = `vec3 ramp(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c = vec3(${FIRE_RAMP[0][1].join(", ")});
${FIRE_RAMP.slice(1)
  .map(([t, c], i) => `  c = mix(c, vec3(${c.join(", ")}), clamp((t - ${FIRE_RAMP[i][0].toFixed(3)}) / ${(t - FIRE_RAMP[i][0]).toFixed(3)}, 0.0, 1.0));`)
  .join("\n")}
  return c;
}`;

// Value noise and 4-octave fBm, kept small (coordinates under about 500) for float precision.
const NOISE = `
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(17.0, 9.0);
    a *= 0.5;
  }
  return v / 0.9375;
}
`;

const FIRE_FRAGMENT = `#version 300 es
precision highp float;
in vec2 q;
in float alpha;
in float kind;
in float progress;
in float seed;
uniform float time;
out vec4 color;
${POST}
${RAMP}
${NOISE}
// Premultiplied, with the camera's levels and grain like the sprites.
vec4 finish(vec3 rgb, float a) {
  return vec4(post.x * a + rgb * a * (post.y - post.x) + grain(gl_FragCoord.xy) * a, a);
}
void main() {
  vec2 o = vec2(seed * 7.31, seed * 3.17);
  float s = time;
  if (kind > 2.5) {
    // Smoke: slow rolling grey.
    float n = fbm(q * 3.0 + o + vec2(s * 0.15, s * 0.35));
    color = finish(vec3(0.24, 0.22, 0.2), alpha * smoothstep(0.25, 0.8, n));
    return;
  }
  if (kind > 1.5) {
    // Shockwave: a thin hot ring, broken by noise.
    float d = length(q);
    float band = exp(-pow((d - 1.0) / 0.05, 2.0)) * (0.5 + fbm(q * 6.0 + o + s));
    color = finish(ramp(0.85), clamp(band, 0.0, 1.0) * alpha);
    return;
  }
  // The top half stretches upward (y down): the ball leans into its rising tongues.
  vec2 p = vec2(q.x, q.y < 0.0 ? q.y / 1.35 : q.y);
  float d = length(p);
  // Domain-warped fBm scrolling upward at 1.8 radii a second.
  vec2 w = vec2(fbm(q * 1.6 + o + vec2(0.0, s * 0.9)), fbm(q * 1.6 + o + vec2(5.2, 1.3 + s * 0.9)));
  float n = fbm((q + vec2(0.0, 1.8 * s)) * 2.4 + 1.6 * w + o);
  float edge = d + (0.5 - n) * 0.8 * smoothstep(0.15, 0.9, d);
  float dens = 1.0 - smoothstep(0.78, 1.0, edge);
  float t = 1.15 - edge * 1.05 + (n - 0.5) * 0.4;
  if (kind > 0.5) {
    // A burst opens from the centre and cools as it spreads.
    float open = smoothstep(progress * 0.9 - 0.15, progress * 0.9 + 0.1, edge);
    dens *= mix(1.0, open, smoothstep(0.0, 0.2, progress));
    t *= 1.0 - 0.55 * progress;
  }
  vec3 rgb = ramp(t) * (0.3 + 0.7 * smoothstep(-0.05, 0.25, t));
  color = finish(rgb, dens * alpha);
}`;

// Vortex: the room swirls, the person twirls into ribbons pulled into the eye (twirl, roomSwirl and
// ribbonAlpha in src/core/vortex.ts), then the overlay (ink, wind, the eye) goes on top. All three
// textures are premultiplied canvases, row 0 at the top, sampled at canvas pixels.
const VORTEX_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D room;
uniform sampler2D person;
uniform sampler2D over;
uniform vec2 viewport;
uniform float flip;
uniform vec2 pivot;
uniform vec4 roomA;
uniform vec4 wave;
uniform vec4 personA;
uniform vec4 flags;
uniform vec3 core;
out vec4 color;
${POST}
${NOISE}
vec4 at(sampler2D t, vec2 p) {
  vec2 uv = p / viewport;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(0.0);
  return texture(t, uv);
}
float ribbon(vec2 d, float threshold) {
  float r = max(1e-6, length(d));
  float band = 0.5 + 0.5 * cos(${RIBBON.arms.toFixed(1)} * (atan(d.y, d.x) + ${RIBBON.wind.toFixed(2)} * log(r)));
  return clamp((band - threshold + ${RIBBON.soft.toFixed(2)} * (1.0 - threshold)) / ${RIBBON.soft.toFixed(2)}, 0.0, 1.0);
}
mat2 turn(float a) {
  return mat2(cos(a), sin(a), -sin(a), cos(a));
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, flip > 0.0 ? viewport.y - gl_FragCoord.y : gl_FragCoord.y);
  vec2 d = p - pivot;
  float r = length(d);
  vec4 acc = vec4(0.0);
  // roomA = (radius, turn, alpha, plate); wave = (k, phase, turn, light).
  if (flags.y > 0.5 && r < roomA.x) {
    float near = 1.0 - r / roomA.x;
    vec4 c = at(room, pivot + turn((roomA.y + wave.z * sin(r * wave.x - wave.y)) * near * near) * d);
    if (c.a > 0.0) {
      float band = sin(r * wave.x * 0.5 + 2.0 * atan(d.y, d.x) - wave.y);
      float light = band > 0.0 ? wave.w * near * band * band : 0.0;
      float a = near * roomA.z;
      acc = vec4((c.rgb + (c.a - c.rgb) * light) * a, c.a * a);
    }
  }
  // personA = (radius, turn, pinch, shade); flags = (ribbons, room, person, overlay).
  if (flags.z > 0.5) {
    vec2 s = p;
    if (personA.y > 0.0 && r > 0.0 && r < personA.x) {
      float f = pow(1.0 - r / personA.x, 2.0);
      s = pivot + turn(personA.y * f) * d * (1.0 + personA.z * f / (1.0 - personA.z));
    }
    vec4 c = at(person, s);
    if (c.a > 0.0 && flags.x > 0.0) c *= ribbon(d, flags.x);
    acc = vec4(c.rgb * personA.w, c.a) + acc * (1.0 - c.a);
  }
  acc *= roomA.w;
  // core = (strength, dot radius, seconds): pale streaks running inward to the eye.
  if (core.x > 0.0 && r > 0.0) {
    float n = vnoise(d / r * 9.0 + vec2(log(r / core.y) * 2.5 + core.z * 5.0, 0.0));
    float reach = (1.0 - smoothstep(core.y, 4.0 * core.y, r)) * smoothstep(0.3 * core.y, 0.8 * core.y, r);
    acc.rgb += vec3(1.0, 0.8, 0.75) * pow(smoothstep(0.55, 1.0, n), 2.0) * reach * core.x;
  }
  if (flags.w > 0.5) {
    vec4 o = at(over, p);
    o = vec4(post.x * o.a + o.rgb * (post.y - post.x) + grain(gl_FragCoord.xy) * o.a, o.a);
    acc = o + acc * (1.0 - o.a);
  }
  color = acc;
}`;

// Crow vanish reveal, opaque, over the scene: the plate (graded per cell of a 4 x 3 grid, grained)
// covers the person where the dissolve front has passed (revealFront, revealBytes and emberAt in
// src/core/dissolve.ts), an ember band burns at the front, then the genjutsu (genjutsuGrade) grades
// the whole frame. The mask holds time in R and cover in G; mask and plate hold row 0 at the top.
const REVEAL_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D scene;
uniform sampler2D plate;
uniform sampler2D mask;
uniform vec2 viewport;
uniform float flip;
uniform vec4 reveal;
uniform vec3 gains[${GRID_COLUMNS * GRID_ROWS}];
out vec4 color;
${POST}
${NOISE}
vec3 gainAt(vec2 uv) {
  vec2 c = clamp(uv * vec2(${GRID_COLUMNS}.0, ${GRID_ROWS}.0) - 0.5, vec2(0.0), vec2(${GRID_COLUMNS - 1}.0, ${GRID_ROWS - 1}.0));
  ivec2 i = ivec2(min(floor(c), vec2(${GRID_COLUMNS - 2}.0, ${GRID_ROWS - 2}.0)));
  vec2 f = c - vec2(i);
  int k = i.y * ${GRID_COLUMNS} + i.x;
  return mix(mix(gains[k], gains[k + 1], f.x), mix(gains[k + ${GRID_COLUMNS}], gains[k + ${GRID_COLUMNS + 1}], f.x), f.y);
}
vec3 ember(float e) {
  vec3 c = mix(${vec3(EMBER[0][1])}, ${vec3(EMBER[1][1])}, clamp(e / ${EMBER[1][0].toFixed(2)}, 0.0, 1.0));
  return mix(c, ${vec3(EMBER[2][1])}, clamp((e - ${EMBER[1][0].toFixed(2)}) / ${(EMBER[2][0] - EMBER[1][0]).toFixed(2)}, 0.0, 1.0));
}
void main() {
  ivec2 size = textureSize(scene, 0);
  ivec2 q = ivec2(int(gl_FragCoord.x), flip > 0.0 ? size.y - 1 - int(gl_FragCoord.y) : int(gl_FragCoord.y));
  vec2 p = vec2(q) + 0.5;
  vec2 uv = p / viewport;
  vec3 c = texelFetch(scene, q, 0).rgb;
  // reveal = (front, whole, atmosphere, plate: 0 none, 1 the room graded per cell, 2 a picture as is).
  if (reveal.w > 0.5) {
    float alpha = reveal.y;
    float e = 0.0;
    if (reveal.y < 1.0) {
      vec4 m = texture(mask, uv);
      // Full-res noise breaks the edge finer than a mask pixel.
      float time = m.r + 0.04 * (vnoise(p / 3.0) - 0.5);
      float f = clamp((reveal.x - time) / ${REVEAL.soft.toFixed(2)}, 0.0, 1.0);
      alpha = max(m.g * f, reveal.y);
      e = ${EMBER_PEAK.toFixed(2)} * m.g * 4.0 * f * (1.0 - f) * (1.0 - reveal.y);
    }
    vec3 room = textureLod(plate, uv, 0.0).rgb;
    if (reveal.w < 1.5) room *= gainAt(uv);
    room += grain(gl_FragCoord.xy);
    c = mix(c, room, alpha) + ember(e) * e;
  }
  float a = reveal.z;
  if (a > 0.0) {
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(c, lum * ${vec3(GENJUTSU.red)}, ${GENJUTSU.mix.toFixed(2)} * a);
    float d = length(p - viewport * 0.5) / (0.5 * length(viewport));
    c *= 1.0 - ${GENJUTSU.vignette.toFixed(2)} * a * smoothstep(${GENJUTSU.inner.toFixed(2)}, 1.0, d);
  }
  color = vec4(c, 1.0);
}`;

// Hologram, opaque, over the scene (see HOLO in src/core/hologram.ts): the room dims, the person becomes
// a dark hollow projection (camera trace, green tint, rainbow fading in downward, scanlines, a sweep band
// and an inner rim), with a jagged edge split into green and rainbow, then the overlay (clouds, eyes).
// The mask holds confidence in R and the edge band at two seeds in G and B; mask and overlay hold row 0
// at the top. A glitch line reads the hologram shifted sideways; the room stays put.
const HOLO_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D scene;
uniform sampler2D over;
uniform sampler2D mask;
uniform vec2 viewport;
uniform float flip;
uniform vec4 holo;
uniform vec4 box;
uniform vec4 glitch;
uniform float overOn;
out vec4 color;
${POST}
const vec3 GREEN = ${vec3(HOLO.green)};
vec3 rainbow(float u) {
  float v = ${RAINBOW.span.toFixed(2)} * clamp(u, 0.0, 1.0);
  return ${RAINBOW.gain.toFixed(2)} * (0.5 + 0.5 * cos(6.2831853 * (v - vec3(0.0, 1.0 / 3.0, 2.0 / 3.0))));
}
float conf(vec2 p) { return texture(mask, p / viewport).r; }
float band(vec2 p) {
  vec4 m = texture(mask, p / viewport);
  return mix(m.g, m.b, holo.z);
}
void main() {
  ivec2 size = textureSize(scene, 0);
  ivec2 q = ivec2(int(gl_FragCoord.x), flip > 0.0 ? size.y - 1 - int(gl_FragCoord.y) : int(gl_FragCoord.y));
  vec2 p = vec2(q) + 0.5;
  vec3 c = texelFetch(scene, q, 0).rgb;
  // holo = (level, split shift, morph, sweep centre); box = the person box, 0 to 1; glitch = (y, h, dx, on).
  float level = holo.x;
  vec3 room = mix(c, ${vec3(HOLO.dimColor)}, ${HOLO.dim.toFixed(2)} * level);
  vec2 h = p;
  if (glitch.w > 0.5 && p.y >= glitch.x && p.y < glitch.x + glitch.y) h.x -= glitch.z;
  vec2 uv = h / viewport;
  float a = smoothstep(0.4, 0.6, conf(h));
  vec3 cam = texelFetch(scene, ivec2(clamp(int(h.x), 0, size.x - 1), q.y), 0).rgb;
  bool hasBox = box.z > box.x && box.w > box.y;
  float u = hasBox ? (uv.x - box.x) / (box.z - box.x) : 0.0;
  vec3 body = mix(vec3(0.0), cam, ${HOLO.trace.toFixed(2)});
  body = mix(body, GREEN, ${HOLO.tint.toFixed(2)});
  if (hasBox) {
    float from = box.y + ${HOLO.colourFrom.toFixed(2)} * (box.w - box.y);
    body = mix(body, rainbow(u), ${HOLO.colour.toFixed(2)} * clamp((uv.y - from) / max(1e-4, box.w - from), 0.0, 1.0));
  }
  body *= 1.0 - ${HOLO.scan.toFixed(2)} * (0.5 + 0.5 * sin(6.2831853 * p.y / (${HOLO.scanPeriod.toFixed(6)} * viewport.y)));
  float sw = (p.y / viewport.y - holo.w) / ${HOLO.sweepWidth.toFixed(3)};
  body += GREEN * ${HOLO.sweep.toFixed(2)} * exp(-sw * sw);
  float r = ${HOLO.rimReach.toFixed(4)} * viewport.y;
  float b = 0.25 * (conf(h + vec2(r, 0.0)) + conf(h - vec2(r, 0.0)) + conf(h + vec2(0.0, r)) + conf(h - vec2(0.0, r)));
  body += GREEN * ${HOLO.rim.toFixed(2)} * a * clamp(2.5 * (1.0 - b), 0.0, 1.0);
  float eg = band(h - vec2(holo.y, 0.0));
  float er = hasBox ? band(h + vec2(holo.y, 0.0)) : 0.0;
  vec3 edge = GREEN * eg + rainbow(u) * er;
  float alpha = min(1.0, a + max(eg, er));
  vec3 layer = body * a + edge + grain(gl_FragCoord.xy) * alpha;
  c = room * (1.0 - level * alpha) + level * layer;
  if (overOn > 0.5) {
    vec4 o = texture(over, uv);
    float k = a * level;
    c = c * (1.0 - o.a * k) + o.rgb * k;
  }
  color = vec4(c, 1.0);
}`;

// Dust cube, opaque, over the scene (see GLASS in src/core/dustCube.ts). Inside the landed cube the frame
// turns into the void from the middle out (mask R the dust time, G inside), its crumbling front speckled
// pale; the room plate fades in over all of it. The glass shifts what is under it toward its middle, tints
// it and lights its border; then the overlay (motes, core, orbit, boom, shards), then the flash.
const DUST_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D scene;
uniform sampler2D plate;
uniform sampler2D mask;
uniform sampler2D over;
uniform vec2 viewport;
uniform float flip;
uniform vec4 dust;
uniform vec4 glass;
uniform vec2 hull[8];
uniform int hullN;
uniform vec3 flags;
out vec4 color;
${NOISE}
ivec2 size;
vec3 under(vec2 p) {
  vec3 c = texelFetch(scene, clamp(ivec2(p), ivec2(0), size - 1), 0).rgb;
  // dust = (progress, void level, room level, flash); flags = (mask on, plate on, overlay on).
  if (flags.x > 0.5) {
    vec4 m = texture(mask, p / viewport);
    if (m.g > 0.5) {
      float time = m.r + 0.06 * (vnoise(p / 3.0) - 0.5);
      float f = clamp((dust.x * (1.0 + ${DUST_FRONT_SOFT.toFixed(2)}) - time) / ${DUST_FRONT_SOFT.toFixed(2)}, 0.0, 1.0);
      c = mix(c, ${vec3(GLASS.void)}, f * dust.y);
      if (vnoise(p / 2.5) > 0.45) c += ${vec3(GLASS.pale)} * 0.6 * 4.0 * f * (1.0 - f) * dust.y;
    }
  }
  if (flags.y > 0.5) c = mix(c, texture(plate, p / viewport).rgb, dust.z);
  return c;
}
void main() {
  size = textureSize(scene, 0);
  ivec2 q = ivec2(int(gl_FragCoord.x), flip > 0.0 ? size.y - 1 - int(gl_FragCoord.y) : int(gl_FragCoord.y));
  vec2 p = vec2(q) + 0.5;
  // glass = (centre x, centre y, half side, alpha); hull in pixels, either winding.
  float lo = 1e9, hi = -1e9, d = 1e9;
  for (int i = 0; i < 8; i++) {
    if (i >= hullN) break;
    vec2 a = hull[i], b = hull[i + 1 < hullN ? i + 1 : 0];
    vec2 e = b - a;
    float s = (e.x * (p.y - a.y) - e.y * (p.x - a.x)) / max(1e-3, length(e));
    lo = min(lo, s);
    hi = max(hi, s);
    d = min(d, abs(s));
  }
  vec3 c;
  float a = glass.w;
  if (a > 0.0 && hullN >= 3 && (lo >= 0.0 || hi <= 0.0)) {
    c = under(glass.xy + (p - glass.xy) * (1.0 - ${GLASS.refract.toFixed(2)} * a));
    c = mix(c, ${vec3(GLASS.face)}, ${GLASS.tint.toFixed(2)} * a);
    c += ${vec3(GLASS.halo)} * ${GLASS.fresnel.toFixed(2)} * a * exp(-d / (${GLASS.fresnelReach.toFixed(2)} * glass.z));
  } else c = under(p);
  if (flags.z > 0.5) {
    vec4 o = texture(over, p / viewport);
    c = c * (1.0 - o.a) + o.rgb;
  }
  c += 0.7 * dust.w;
  color = vec4(c, 1.0);
}`;

// The substitution log, blended over either base (see LOG_LIGHT in src/core/substitution.ts). A soft contact
// shadow on the floor, then the log's flat albedo placed by its pose and shaded as a cylinder lit by the room:
// its tint and level, the key light from the brighter side. Premultiplied out = log + dst (1 - a), with
// a = 1 - (1 - shadow)(1 - log): the shadow darkens what is under the log, then the log covers it.
const LOG_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D albedo;
uniform vec2 viewport;
uniform float flip;
uniform vec4 rect;
uniform vec4 pose;
uniform vec3 shadow;
uniform vec4 tint;
uniform float key;
out vec4 color;
${POST}
void main() {
  vec2 p = vec2(gl_FragCoord.x, flip > 0.0 ? viewport.y - gl_FragCoord.y : gl_FragCoord.y);
  // rect = (x, y, w, h) at rest; shadow = (alpha, scale, unused), centred on the base on the floor.
  vec2 floorAt = vec2(rect.x + 0.5 * rect.z, rect.y + rect.w);
  vec2 e = (p - floorAt) / (vec2(${LOG_LIGHT.shadowRx.toFixed(2)}, ${LOG_LIGHT.shadowRy.toFixed(2)}) * rect.z * max(1e-3, shadow.y));
  float s = shadow.x * (1.0 - smoothstep(0.3, 1.0, length(e)));
  vec3 c = vec3(0.0);
  float k = 0.0;
  // pose = (dy share of the height, angle in radians, squash x, squash y); alpha in tint.w.
  vec2 d = p - (floorAt + vec2(0.0, pose.x * rect.w));
  float cs = cos(pose.y), sn = sin(pose.y);
  d = vec2(cs * d.x + sn * d.y, -sn * d.x + cs * d.y);
  vec2 uv = vec2(d.x / (rect.z * pose.z) + 0.5, 1.0 + d.y / (rect.w * pose.w));
  if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
    vec4 a = texture(albedo, uv);
    float nx = 2.0 * uv.x - 1.0;
    vec3 n = vec3(nx, 0.0, sqrt(max(0.0, 1.0 - nx * nx)));
    float lit = ${LOG_LIGHT.ambient.toFixed(2)} + ${LOG_LIGHT.diffuse.toFixed(2)} * max(0.0, dot(n, normalize(vec3(key, 0.0, 1.0))));
    vec3 l = a.rgb * tint.rgb * lit;
    k = a.a * tint.w;
    // Premultiplied: the levels and the grain scale with the log's own alpha, like the sprites.
    c = (post.x * a.a + l * (post.y - post.x) + grain(p) * a.a) * tint.w;
  }
  color = vec4(c, 1.0 - (1.0 - s) * (1.0 - k));
}`;

// The reaper, blended over either base (see REAPER in src/core/reaper.ts), one draw per mode: 0 the night
// multiply with its vignette, 1 the blue lift, 2 the soul and flame light (dst x (1 + light)), 3 the person
// texture under the same night and light, 4 the front overlay as is. Textures are premultiplied.
const REAPER_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D tex;
uniform vec2 viewport;
uniform float flip;
uniform float mood;
uniform vec4 soul;
uniform vec2 flames;
uniform float body;
uniform int mode;
out vec4 color;
float night(vec2 p) {
  float r = length(p - viewport * 0.5) / (0.5 * length(viewport));
  return (1.0 - 0.3 * mood) * (1.0 - ${REAPER.vignette.toFixed(2)} * mood * smoothstep(0.4, 1.0, r));
}
vec3 grade(vec3 c, vec2 p) {
  return c * mix(vec3(1.0), ${vec3(REAPER.night)}, mood) * night(p);
}
vec3 light(vec2 p) {
  float k = max(0.0, 1.0 - length(p - soul.xy) / max(1.0, soul.z));
  float e = 1.0 - smoothstep(0.0, max(1.0, flames.y), min(p.x, viewport.x - p.x));
  return ${vec3(REAPER.soul)} * soul.w * k * k + ${vec3(REAPER.flame)} * flames.x * e;
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, flip > 0.0 ? viewport.y - gl_FragCoord.y : gl_FragCoord.y);
  if (mode == 0) color = vec4(grade(vec3(1.0), p), 1.0);
  else if (mode == 1) color = vec4(${vec3(REAPER.lift)} * 0.3 * mood, 0.0);
  else if (mode == 2) color = vec4(light(p), 0.0);
  else {
    vec4 t = texture(tex, p / viewport);
    if (mode == 3) {
      vec3 c = (grade(t.rgb, p) + ${vec3(REAPER.lift)} * 0.3 * mood * t.a) * (1.0 + light(p));
      color = vec4(c, t.a) * body;
    } else color = t;
  }
}`;

// The fire's light: dst + dst * colour, so it warms what is there instead of washing it out.
const LIGHT_FRAGMENT = `#version 300 es
precision highp float;
uniform vec4 light;
uniform vec2 viewport;
uniform float flip;
out vec4 color;
void main() {
  // Canvas rows run down; the frame exit is drawn flipped, the buffer exit is not.
  vec2 p = vec2(gl_FragCoord.x, flip > 0.0 ? viewport.y - gl_FragCoord.y : gl_FragCoord.y);
  float k = max(0.0, 1.0 - length(p - light.xy) / light.z);
  color = vec4(vec3(1.0, 0.588, 0.235) * light.w * k * k, 1.0);
}`;

// Bloom: dual Kawase over the emissive canvas (row 0 at the top in every target). Down and up
// passes sample in texels of their source; the last up pass adds the glow to the frame.
const KAWASE_DOWN = `#version 300 es
precision mediump float;
uniform sampler2D src;
uniform vec2 target;
out vec4 color;
void main() {
  vec2 uv = gl_FragCoord.xy / target;
  vec2 d = 1.0 / vec2(textureSize(src, 0));
  color = (4.0 * texture(src, uv) + texture(src, uv - d) + texture(src, uv + d)
    + texture(src, uv + vec2(d.x, -d.y)) + texture(src, uv - vec2(d.x, -d.y))) / 8.0;
}`;

const KAWASE_UP = `#version 300 es
precision mediump float;
uniform sampler2D src;
uniform vec2 target;
uniform float flip;
uniform float strength;
uniform float last;
out vec4 color;
${POST}
void main() {
  vec2 p = gl_FragCoord.xy;
  // Into the frame, rows follow the base: flipped unless the buffer exit reads them bottom-up.
  if (last > 0.0 && flip > 0.0) p.y = target.y - p.y;
  vec2 uv = p / target;
  vec2 d = 1.0 / vec2(textureSize(src, 0));
  vec3 c = (texture(src, uv + vec2(-2.0 * d.x, 0.0)).rgb + texture(src, uv + vec2(2.0 * d.x, 0.0)).rgb
    + texture(src, uv + vec2(0.0, -2.0 * d.y)).rgb + texture(src, uv + vec2(0.0, 2.0 * d.y)).rgb
    + 2.0 * (texture(src, uv + d).rgb + texture(src, uv - d).rgb
    + texture(src, uv + vec2(d.x, -d.y)).rgb + texture(src, uv - vec2(d.x, -d.y)).rgb)) / 12.0;
  // Added light: the levels only scale it (a black offset would lift the whole frame).
  if (last > 0.0) c = strength * (c * (post.y - post.x) + grain(gl_FragCoord.xy) * dot(c, vec3(0.299, 0.587, 0.114)));
  color = vec4(c, 1.0);
}`;

// The base is a full-frame triangle copying the 2D canvas, row 0 at the top unless flipped.
const BASE_VERTEX = `#version 300 es
void main() {
  gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0);
}`;

// texelFetch, not a sampled uv: a mediump uv past 1024 px can land on the next texel.
const BASE_FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D base;
uniform float flip;
out vec4 color;
void main() {
  ivec2 size = textureSize(base, 0);
  ivec2 p = ivec2(gl_FragCoord.xy);
  color = vec4(texelFetch(base, ivec2(p.x, flip > 0.0 ? size.y - 1 - p.y : p.y), 0).rgb, 1.0);
}`;

// The guided matte (He et al.), on the GPU: the person mask fitted window by window as a linear
// function of the image's luma, applied at full res. P1 and P2 run at mask size into half-float
// targets, P3 composites the camera over the picture. All textures hold row 0 at the top.
// P1: per mask pixel, a and b over the 5 x 5 window (cut at the borders) of the coarse guide's luma
// and the cut-out alpha, plus the 3 x 3 min and max of that alpha (floor and ceiling).
const MATTE_P1 = `#version 300 es
precision highp float;
uniform sampler2D mask;
uniform sampler2D guide;
out vec4 color;
float cut(ivec2 q) { return clamp((texelFetch(mask, q, 0).r - 0.3) / 0.4, 0.0, 1.0); }
float luma(ivec2 q) { return dot(texelFetch(guide, q, 0).rgb, vec3(0.299, 0.587, 0.114)); }
void main() {
  ivec2 size = textureSize(mask, 0);
  ivec2 p = ivec2(gl_FragCoord.xy);
  float n = 0.0, mI = 0.0, mP = 0.0, mIP = 0.0, mII = 0.0;
  for (int dy = -2; dy <= 2; dy++) for (int dx = -2; dx <= 2; dx++) {
    ivec2 q = p + ivec2(dx, dy);
    if (q.x < 0 || q.y < 0 || q.x >= size.x || q.y >= size.y) continue;
    float i = luma(q), c = cut(q);
    n += 1.0; mI += i; mP += c; mIP += i * c; mII += i * i;
  }
  mI /= n; mP /= n; mIP /= n; mII /= n;
  float a = (mIP - mI * mP) / (mII - mI * mI + 0.001);
  float m = 0.0;
  for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) m += cut(clamp(p + ivec2(dx, dy), ivec2(0), size - 1));
  m /= 9.0;
  color = vec4(a, mP - a * mI, clamp(2.0 * m - 1.0, 0.0, 1.0), clamp(2.0 * m, 0.0, 1.0));
}`;

// P2: a and b averaged over the same window; floor and ceiling carried.
const MATTE_P2 = `#version 300 es
precision highp float;
uniform sampler2D coef;
out vec4 color;
void main() {
  ivec2 size = textureSize(coef, 0);
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec2 ab = vec2(0.0);
  float n = 0.0;
  for (int dy = -2; dy <= 2; dy++) for (int dx = -2; dx <= 2; dx++) {
    ivec2 q = p + ivec2(dx, dy);
    if (q.x < 0 || q.y < 0 || q.x >= size.x || q.y >= size.y) continue;
    ab += texelFetch(coef, q, 0).xy;
    n += 1.0;
  }
  color = vec4(ab / n, texelFetch(coef, p, 0).zw);
}`;

// The matte alpha at a pixel: A I + B held between floor and ceiling. Shared by P3 and the clones' cut.
const MATTE_ALPHA = `
float matteAlpha(vec4 k, vec3 cam) {
  return clamp(k.x * dot(cam, vec3(0.299, 0.587, 0.114)) + k.y, k.z, k.w);
}`;

// P3: alpha = A I + B held between floor and ceiling, the coefficients read bilinearly at the pixel
// centre. The picture, blurred through its mips, spills onto the edge (light wrap). showAlpha writes
// the matte itself, for the self-test.
const MATTE_P3 = `#version 300 es
precision highp float;
uniform sampler2D camera;
uniform sampler2D coef;
uniform sampler2D picture;
uniform float flip;
uniform float wrapLod;
uniform float wrapStrength;
uniform float showAlpha;
out vec4 color;
${POST}
${MATTE_ALPHA}
void main() {
  ivec2 size = textureSize(camera, 0);
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 q = ivec2(p.x, flip > 0.0 ? size.y - 1 - p.y : p.y);
  vec2 uv = (vec2(q) + 0.5) / vec2(size);
  vec3 cam = texelFetch(camera, q, 0).rgb;
  vec4 k = texture(coef, uv);
  float alpha = matteAlpha(k, cam);
  vec3 pic = grade(textureLod(picture, uv, 0.0).rgb) + grain(gl_FragCoord.xy);
  vec3 person = mix(cam, grade(textureLod(picture, uv, wrapLod).rgb), wrapStrength * alpha * (1.0 - k.z));
  color = showAlpha > 0.0 ? vec4(vec3(alpha), 1.0) : vec4(mix(pic, person, alpha), 1.0);
}`;

// The clones' cut: this frame's person, camera x matte alpha, premultiplied, into a ring slot. Rows as the
// camera's (row 0 at the top), no flip: the slot is read back like any top-down texture.
const CLONE_CUT = `#version 300 es
precision highp float;
uniform sampler2D camera;
uniform sampler2D coef;
out vec4 color;
${MATTE_ALPHA}
void main() {
  ivec2 size = textureSize(camera, 0);
  ivec2 q = ivec2(gl_FragCoord.xy);
  vec3 cam = texelFetch(camera, q, 0).rgb;
  float a = matteAlpha(texture(coef, (vec2(q) + 0.5) / vec2(size)), cam);
  color = vec4(cam * a, a);
}`;

// A ring slot placed by its clone transform (p = scale s + shift): 0 its shadow, the alpha read through
// the mips, offset and dark; 1 the clone, toned, tinted, revealed from its box centre out with a noisy
// edge (REVEAL from core/clones); 2 the live person as cut. In charm mode the clone takes the rose grade
// (charmGrade in core/charm) and a pink light on its edge. Premultiplied, over.
const CLONES_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D tex;
uniform vec2 viewport;
uniform float flip;
uniform int mode;
uniform vec3 xf;
uniform vec3 shadow;
uniform vec3 gain;
uniform float contrast;
uniform float charm;
uniform vec4 rect;
uniform float reveal;
out vec4 color;
${NOISE}
// The reveal at a canvas pixel of the clone: 0 outside the growing noisy disc, 1 inside.
float revealed(vec2 p) {
  float d = length((p - rect.xy) / (0.5 * rect.zw));
  float n = vnoise(p / (0.08 * rect.z));
  float x = clamp((${CLONE_REVEAL.reach.toFixed(3)} * reveal - d - ${CLONE_REVEAL.noise.toFixed(3)} * n) / ${CLONE_REVEAL.soft.toFixed(3)}, 0.0, 1.0);
  // Over the last tenth the whole clone eases in (revealAlpha in core/clones).
  return max(x * x * (3.0 - 2.0 * x), smoothstep(0.9, 1.0, reveal));
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, flip > 0.0 ? viewport.y - gl_FragCoord.y : gl_FragCoord.y);
  vec2 s = ((mode == 0 ? p - shadow.xy : p) - xf.yz) / xf.x;
  vec2 uv = s / viewport;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) {
    color = vec4(0.0);
    return;
  }
  if (mode == 0) {
    color = vec4(0.0, 0.0, 0.0, textureLod(tex, uv, ${CLONE_SHADOW.lod.toFixed(1)}).a * shadow.z * revealed(p - shadow.xy));
    return;
  }
  vec4 c = textureLod(tex, uv, 0.0);
  if (mode == 2) {
    color = c;
    return;
  }
  vec3 rgb = c.rgb / max(c.a, 0.0001);
  rgb = clamp(((rgb - 0.5) * contrast + 0.5) * gain, 0.0, 1.0);
  if (charm > 0.0) {
    float luma = dot(rgb, vec3(0.299, 0.587, 0.114));
    vec3 ramp = luma < 0.5 ? mix(${vec3(CHARM_GRADE.dark)}, ${vec3(CHARM_GRADE.mid)}, luma * 2.0) : mix(${vec3(CHARM_GRADE.mid)}, ${vec3(CHARM_GRADE.light)}, luma * 2.0 - 1.0);
    rgb = mix(rgb, ramp, ${CHARM_GRADE.mix.toFixed(3)});
    // Light from behind: strongest where the blurred silhouette falls away, up and to the sides.
    float edge = 1.0 - textureLod(tex, uv - vec2(0.0, 0.006), 4.0).a;
    rgb = 1.0 - (1.0 - rgb) * (1.0 - vec3(1.0, 0.55, 0.75) * 0.9 * smoothstep(0.15, 0.6, edge));
  }
  float a = c.a * revealed(p);
  color = vec4(rgb * a, a);
}`;

// Charm mode's clouds over the clones: two banks of cumulus, the far one higher, rosier and slower. A bank
// is round puffs scattered on a grid at two sizes, blended like metaballs; a puff is as big as the cover
// (cloudCover in core/charm) at its own centre, so the top breaks into domes. Lit from above by the puffs'
// blended normals, the edge frayed by noise.
const CLOUDS_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 viewport;
uniform float flip;
uniform vec4 rects[2];
uniform int count;
uniform sampler2D person;
uniform float reveal;
uniform float t;
out vec4 color;
${POST}
${NOISE}
float cover(vec2 p, float lift) {
  float c = 0.0;
  for (int i = 0; i < count; i++) {
    vec4 r = rects[i];
    float u = abs(p.x - r.x) / r.z;
    // The bank rises from the bottom of the clone with the reveal.
    float v = (p.y - r.y) / r.w + 0.5 + lift - 0.5 * (1.0 - reveal);
    c = max(c, smoothstep(${CLOUD_COVER.top.toFixed(3)}, ${CLOUD_COVER.full.toFixed(3)}, v) * (1.0 - smoothstep(${CLOUD_COVER.side.toFixed(3)}, ${CLOUD_COVER.end.toFixed(3)}, u)));
  }
  return c;
}
// The puffs of one grid at p: their blended outward normal (xy) and height above the cloud's skin (z),
// in cells.
vec3 puffs(vec2 p, float lift, float cell, vec2 drift) {
  vec2 q = p / cell + drift, i = floor(q);
  float sum = 0.0001;
  vec2 n = vec2(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 k = i + vec2(float(x), float(y));
      vec2 o = k + 0.2 + 0.6 * vec2(hash(k), hash(k + 31.7));
      float r = (0.6 + 0.35 * hash(k + 71.3)) * cover((o - drift) * cell, lift);
      if (r < 0.05) continue;
      vec2 d = q - o;
      float w = exp(9.0 * (r - length(d)));
      sum += w;
      n += w * d / r;
    }
  }
  return vec3(n / sum, log(sum) / 9.0);
}
// Premultiplied colour of one bank.
vec4 bank(vec2 p, float lift, float cell, vec2 drift, vec3 shade, vec3 lit) {
  if (cover(p + vec2(0.0, cell), lift) <= 0.0) return vec4(0.0);
  vec2 f = p / cell + drift;
  float fray = fbm(f * 3.0 + vec2(0.0, t * 0.00015)) - 0.5;
  vec3 big = puffs(p + fray * 0.2 * cell, lift, cell, drift);
  vec3 small = puffs(p + fray * 0.12 * cell, lift, cell * 0.42, drift * 2.4 + 5.3);
  float z = max(big.z, 0.42 * small.z + 0.06) + 0.16 * fray;
  float a = smoothstep(0.0, 0.16, z);
  vec2 n = big.xy + 0.55 * small.xy;
  float light = smoothstep(-0.75, 0.75, dot(n, vec2(-0.35, -0.95)) + 0.35 * fray);
  vec3 col = mix(shade, lit, light);
  // Thin edges let the light through.
  col = mix(col, lit, 0.4 * (1.0 - smoothstep(0.0, 0.1, z)));
  return vec4(col * a, a);
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, flip > 0.0 ? viewport.y - gl_FragCoord.y : gl_FragCoord.y);
  // Hidden by the live person, drawn next: skip the work.
  if (textureLod(person, p / viewport, 0.0).a > 0.99) {
    color = vec4(0.0);
    return;
  }
  // The puffs reach past their centres: gone by the cover's top, so the face stays clear.
  float clear = 0.0;
  for (int i = 0; i < count; i++) clear = max(clear, smoothstep(${CLOUD_COVER.top.toFixed(3)}, ${(CLOUD_COVER.top + 0.05).toFixed(3)}, (p.y - rects[i].y) / rects[i].w + 0.5));
  if (clear <= 0.0) {
    color = vec4(0.0);
    return;
  }
  float w = rects[0].z;
  vec4 far = bank(p, -0.02, 0.2 * w, vec2(3.0 + t * 0.00005, 3.0), vec3(0.78, 0.46, 0.62), vec3(1.0, 0.86, 0.92));
  vec4 near = bank(p, -0.14, 0.25 * w, vec2(17.0 - t * 0.00008, 9.0), vec3(0.86, 0.56, 0.71), vec3(1.0, 0.97, 0.98));
  vec4 c = (near + far * (1.0 - near.a)) * clear;
  color = c.a > 0.0 ? vec4(grade(c.rgb / c.a) * c.a + grain(gl_FragCoord.xy) * c.a, c.a) : vec4(0.0);
}`;

// One heart: a quad 3.6 sizes wide (room for the burst), the heart's distance field domed into a glossy
// body, turned about its upright axis; bursting, it thins out as a ring of sparks flies off (light, added).
const HEART_VERTEX = `#version 300 es
uniform vec2 viewport;
uniform float flip;
uniform vec4 heart;
out vec2 q;
void main() {
  q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 3.6 - 1.8;
  vec2 p = heart.xy + q * heart.z;
  gl_Position = vec4(p.x / viewport.x * 2.0 - 1.0, (1.0 - p.y / viewport.y * 2.0) * flip, 0.0, 1.0);
}`;
const HEART_FRAGMENT = `#version 300 es
precision highp float;
in vec2 q;
uniform vec4 heart;
uniform vec4 pose;
uniform float level;
out vec4 color;
${POST}
float dot2(vec2 v) { return dot(v, v); }
// q in heart widths, y down; negative inside.
float sdHeart(vec2 p) {
  p = vec2(abs(p.x), 0.55 - p.y * 1.2) * vec2(1.2, 1.0);
  // Rounds the crease on the axis, so the dome has no ridge.
  p.x = sqrt(p.x * p.x + 0.0016);
  if (p.y + p.x > 1.0) return sqrt(dot2(p - vec2(0.25, 0.75))) - 0.35355;
  return sqrt(min(dot2(p - vec2(0.0, 1.0)), dot2(p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y);
}
float dome(vec2 p) {
  float k = clamp(-sdHeart(p) / 0.34, 0.0, 1.0);
  return 0.34 * sqrt(1.0 - (1.0 - k) * (1.0 - k));
}
void main() {
  float c = cos(pose.x), s = sin(pose.x);
  vec2 p = mat2(c, -s, s, c) * q;
  p.x /= cos(pose.y);
  float px = fwidth(p.y) * 1.2;
  float d = sdHeart(p);
  float a = (1.0 - smoothstep(-px, px, d)) * heart.w;
  vec2 e = vec2(0.03, 0.0);
  vec3 n = normalize(vec3(dome(p - e.xy) - dome(p + e.xy), dome(p - e.yx) - dome(p + e.yx), 0.06));
  n = normalize(n + vec3(sin(pose.y) * 0.6, 0.0, 0.0));
  float diff = max(0.0, dot(n, normalize(vec3(-0.4, -0.7, 0.6))));
  vec3 body = mix(vec3(0.72, 0.05, 0.30), vec3(1.0, 0.42, 0.66), diff);
  // Light through the rim, then the gloss: one sharp spot and a soft sheen.
  body += vec3(1.0, 0.45, 0.65) * 0.45 * pow(max(0.0, 1.0 - n.z), 3.0);
  float spec = max(0.0, dot(n, normalize(vec3(-0.35, -0.6, 1.1))));
  body += vec3(1.0, 0.95, 0.97) * (0.75 * smoothstep(0.975, 0.992, spec) * (1.0 - smoothstep(-0.08, 0.02, p.x)) + 0.22 * pow(spec, 14.0));
  vec3 rgb = (grade(min(body, 1.0)) + grain(gl_FragCoord.xy)) * a;
  // A soft pink halo off the body, fading with it.
  vec3 light = vec3(1.0, 0.35, 0.6) * 0.22 * heart.w * exp(-max(d, 0.0) * 9.0) * (1.0 - a);
  float burst = pose.z;
  if (burst > 0.0) {
    float out1 = 1.0 - (1.0 - burst) * (1.0 - burst);
    float fade = (1.0 - burst) * smoothstep(0.0, 0.12, burst);
    // Nine sparks, long and thin along their way out.
    float ang = atan(q.y, q.x) + pose.w;
    float step9 = 6.28319 / 9.0;
    float k = floor(ang / step9);
    float off = (fract(ang / step9) - 0.5) * step9;
    float reach = 0.45 + (0.45 + 0.7 * fract(sin(mod(k, 9.0) * 12.9 + pose.w) * 43.7)) * out1;
    float r = length(q);
    vec2 sp = vec2(r * cos(off) - reach, r * sin(off));
    float star = exp(-dot2(sp / vec2(0.11, 0.028))) + 0.6 * exp(-dot2(sp / vec2(0.05)));
    float off2 = (r - 0.35 - 0.8 * out1) / 0.05;
    float ring = 0.25 * exp(-off2 * off2);
    light += (vec3(1.0, 0.75, 0.86) * star + vec3(1.0, 0.45, 0.68) * ring) * fade;
  }
  color = vec4(rgb + light, a) * level;
}`;

// The chakra aura from the live mask (alpha, mipmapped): a rim just outside the silhouette and flame
// tongues, the mask read lower down through noise so it licks upward, fading as it rises. Added as light.
const AURA_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D mask;
uniform vec2 viewport;
uniform float flip;
uniform vec4 aura;
uniform float t;
out vec4 color;
${NOISE}
void main() {
  vec2 p = vec2(gl_FragCoord.x, flip > 0.0 ? viewport.y - gl_FragCoord.y : gl_FragCoord.y);
  vec2 uv = p / viewport;
  float m = textureLod(mask, uv, 0.0).a;
  float rim = max(0.0, textureLod(mask, uv, 1.5).a - m);
  float f = fbm(vec2(uv.x * 6.0 * viewport.x / viewport.y, uv.y * 6.0 - t * 0.0012));
  float sway = fbm(vec2(uv.x * 9.0 + 7.0, uv.y * 4.0 - t * 0.0009)) - 0.5;
  float tongue = textureLod(mask, uv + vec2(0.03 * sway, 0.12 * f), 2.0).a * (1.0 - m);
  float flame = tongue * smoothstep(0.3, 0.6, f) * 1.6;
  vec3 col = aura.rgb * (flame + 1.4 * rim) + vec3(1.0) * 0.6 * rim * rim;
  color = vec4(col * aura.a, 0.0);
}`;

function path(g: OffscreenCanvasRenderingContext2D, pts: Point[]) {
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.x * CELL, p.y * CELL) : g.moveTo(p.x * CELL, p.y * CELL)));
  g.closePath();
}

// Blue-black plumage: a sheen on the leading edge and the back, near black at the wingtips.
function plumage(g: OffscreenCanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  const fill = g.createLinearGradient(x0 * CELL, y0 * CELL, x1 * CELL, y1 * CELL);
  fill.addColorStop(0, "#1b2233");
  fill.addColorStop(1, "#05060a");
  return fill;
}

function drawCrow(g: OffscreenCanvasRenderingContext2D, o: { body: Point[]; wings: Point[][] }, front: boolean) {
  for (const [i, wing] of o.wings.entries()) {
    const out = front ? (i ? 0.45 : -0.45) : 0;
    g.fillStyle = front ? plumage(g, 0, -0.1, out, 0.1) : plumage(g, 0.1, 0, -0.1, i ? 0.45 : -0.45);
    path(g, wing);
    g.fill();
  }
  g.fillStyle = front ? plumage(g, 0, -0.2, 0, 0.25) : plumage(g, 0.15, -0.05, -0.2, 0.05);
  path(g, o.body);
  g.fill();
}

function drawAtlas(): OffscreenCanvas {
  const atlas = new OffscreenCanvas(CELL * ATLAS_COLUMNS, CELL * ATLAS_COLUMNS);
  const g = atlas.getContext("2d")!;
  const inCell = (index: number, draw: () => void) => {
    const { col, row } = atlasCell(index, ATLAS_COLUMNS);
    g.save();
    g.translate(col * CELL + CELL / 2, row * CELL + CELL / 2);
    draw();
    g.restore();
  };
  for (let f = 0; f < TOP_FRAMES; f++) inCell(f, () => drawCrow(g, crowOutline(wingPose(f)), false));
  for (let f = 0; f < CROW_FRAMES - TOP_FRAMES; f++) inCell(TOP_FRAMES + f, () => drawCrow(g, crowFrontOutline(f), true));
  for (let f = 0; f < BACK_FRAMES; f++) inCell(BACK_FIRST + f, () => drawCrow(g, crowBackOutline(f), true));
  // Two black feathers lying along x: a straight one and a curled one, quill to the left. Drawn on a 64 px grid.
  [0, 0.25].forEach((curl, i) =>
    inCell(CROW_FRAMES + i, () => {
      g.scale(CELL / 64, CELL / 64);
      g.fillStyle = "#050505";
      g.beginPath();
      g.moveTo(-26, 0);
      g.quadraticCurveTo(-4, -11 - curl * 20, 26, -curl * 24);
      g.quadraticCurveTo(-2, 9 - curl * 10, -26, 0);
      g.fill();
      g.strokeStyle = "#1a1a1a";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(-26, 1);
      g.quadraticCurveTo(0, -2 - curl * 12, 26, -curl * 24);
      g.stroke();
    }),
  );
  // A soft grey-white smoke ball, denser in the middle.
  inCell(SMOKE_FRAME, () => {
    const smoke = g.createRadialGradient(0, 0, 0, 0, 0, CELL / 2);
    smoke.addColorStop(0, "rgba(235, 235, 235, 0.9)");
    smoke.addColorStop(0.5, "rgba(210, 210, 210, 0.5)");
    smoke.addColorStop(1, "rgba(200, 200, 200, 0)");
    g.fillStyle = smoke;
    g.fillRect(-CELL / 2, -CELL / 2, CELL, CELL);
  });
  return atlas;
}

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "shader");
  return shader;
}

function link(gl: WebGL2RenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertex));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragment));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "link");
  return program;
}

export type Compositor = NonNullable<ReturnType<typeof createCompositor>>;

type Pixels = TexImageSource | { data: Uint8Array; width: number; height: number };
const sizeOf = (src: Pixels) => ("data" in src ? src : { width: (src as OffscreenCanvas).width, height: (src as OffscreenCanvas).height });

function texture(gl: WebGL2RenderingContext, filter: number) {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.LINEAR_MIPMAP_LINEAR ? gl.LINEAR : filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}

function upload(gl: WebGL2RenderingContext, src: Pixels) {
  if ("data" in src) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, src.width, src.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, src.data);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
}

// Unpack state for camera-like uploads: straight colour, no flip, no conversion.
function unpackPlain(gl: WebGL2RenderingContext) {
  gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
  gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
  gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
}

// The self-test: an 8 x 2 mask and guide under a 16 x 4 camera, so the upsample scale is exercised,
// with a luma step at the middle column. The ramp's edge moves by row, so a vertical flip shows.
const TEST_W = 16;
const TEST_H = 4;
const TEST_MW = 8;
const TEST_MH = 2;
const testRamp = (x: number, y: number) => Math.min(1, Math.max(0, 1 - (x - 1 - 2 * y) / 3));
const grey = (w: number, h: number, v: (x: number) => number) => new Uint8Array(w * h * 4).map((_, i) => (i % 4 === 3 ? 255 : v((i >> 2) % w)));

export type VortexFrame = {
  room: OffscreenCanvas | null;
  roomKey: unknown;
  person: OffscreenCanvas | null;
  over: OffscreenCanvas | null;
  params: VortexParams;
  pivot: { x: number; y: number };
  dotRadius: number;
  plate: number;
  tMs: number;
};

// This frame's crow reveal: the plate (re-uploaded when it changes), the mask bytes (revealBytes, at
// mask size, null once the plate covers everything), the front, the shown gain grid and the atmosphere.
export type RevealFrame = {
  plate: OffscreenCanvas | null;
  graded: boolean;
  mask: Uint8Array | null;
  maskWidth: number;
  maskHeight: number;
  front: number;
  whole: number;
  gains: Gain[];
  atmosphere: number;
};

// This frame's hologram: the mask bytes (holoBytes, at mask size), the overlay (clouds and eyes, null
// without a face), the level, the split shift in pixels, the morph between the two bands, the sweep
// centre (share of the height), the eased person box (0 to 1) and the glitch line in pixels.
export type HoloFrame = {
  mask: Uint8Array;
  maskWidth: number;
  maskHeight: number;
  over: OffscreenCanvas | null;
  level: number;
  shift: number;
  morph: number;
  sweep: number;
  box: { x0: number; y0: number; x1: number; y1: number } | null;
  glitch: { y: number; h: number; dx: number } | null;
};

// This frame's dust cube: the void mask (voidBytes, at grid size, null before the cube lands; uploaded again
// when its key changes), the room
// plate and its key (uploaded again when either changes), the overlay (null when nothing is on it), the dust
// progress, void, room and flash levels, and the glass (null when no cube shows): its centre, half side and
// alpha, and its outline in pixels.
export type DustFrame = {
  mask: Uint8Array | null;
  maskWidth: number;
  maskHeight: number;
  maskKey: number;
  plate: OffscreenCanvas | null;
  plateKey: number;
  over: OffscreenCanvas | null;
  dust: number;
  void: number;
  room: number;
  flash: number;
  glass: { x: number; y: number; r: number; alpha: number; hull: { x: number; y: number }[] } | null;
};

// This frame's substitution log: its flat albedo (uploaded when the canvas changes), its rest rect in pixels,
// its pose (dy share of the height, angle in degrees, squash, alpha), the contact shadow and the room light.
export type LogFrame = {
  albedo: OffscreenCanvas;
  rect: { x: number; y: number; w: number; h: number };
  dy: number;
  angle: number;
  sx: number;
  sy: number;
  alpha: number;
  shadow: { alpha: number; scale: number };
  light: LogLight;
};

// This frame's reaper: the night's level, the person cut-out (greyed, not graded) at body alpha and the front
// overlay (soul, hands, flames), each null when absent, and the soul and flame light.
// The oni in head widths (q) about its head: face and horns as domes from their outline distance, lit by a
// cold key from above and the front and a soul-blue rim, a noise skin; the hair strands shaded across their
// width behind the face; the veil fading from 0.7 to 0.25 down, its edge warped by noise, with noise folds.
// Graded with the camera levels and grained; the eyes glow on top, after the grade. Premultiplied, over.
const ONI_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 viewport;
uniform float flip;
uniform vec4 pose;
uniform vec4 veil;
uniform vec4 soul;
uniform float lite;
out vec4 color;
${POST}
${NOISE}
const vec2 FACE[${ONI_FACE.length}] = vec2[${ONI_FACE.length}](${ONI_FACE.map((p) => `vec2(${p.x.toFixed(4)}, ${p.y.toFixed(4)})`).join(", ")});
const vec2 HORN[${ONI_HORN.length}] = vec2[${ONI_HORN.length}](${ONI_HORN.map((p) => `vec2(${p.x.toFixed(4)}, ${p.y.toFixed(4)})`).join(", ")});
float sdFace(vec2 p) {
  float d = dot(p - FACE[0], p - FACE[0]), s = 1.0;
  for (int i = 0, j = ${ONI_FACE.length} - 1; i < ${ONI_FACE.length}; j = i, i++) {
    vec2 e = FACE[j] - FACE[i], w = p - FACE[i];
    vec2 b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    d = min(d, dot(b, b));
    bvec3 c = bvec3(p.y >= FACE[i].y, p.y < FACE[j].y, e.x * w.y > e.y * w.x);
    if (all(c) || all(not(c))) s = -s;
  }
  return s * sqrt(d);
}
float sdHorn(vec2 p) {
  p.x = abs(p.x);
  float d = dot(p - HORN[0], p - HORN[0]), s = 1.0;
  for (int i = 0, j = ${ONI_HORN.length} - 1; i < ${ONI_HORN.length}; j = i, i++) {
    vec2 e = HORN[j] - HORN[i], w = p - HORN[i];
    vec2 b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    d = min(d, dot(b, b));
    bvec3 c = bvec3(p.y >= HORN[i].y, p.y < HORN[j].y, e.x * w.y > e.y * w.x);
    if (all(c) || all(not(c))) s = -s;
  }
  return s * sqrt(d);
}
float skin(vec2 p) {
  return lite > 0.5 ? (vnoise(p) * 0.67 + vnoise(p * 2.03 + 17.0) * 0.33) : fbm(p);
}
const vec3 KEY = vec3(0.0, -0.6, 0.8);
// A dome over a shape: height sqrt of the distance in over 0.4, the normal from its slope.
vec3 dome(float d, float dx, float dy) {
  float h = 0.4 * sqrt(clamp(-d / 0.4, 0.0, 1.0));
  float hx = 0.4 * sqrt(clamp(-dx / 0.4, 0.0, 1.0));
  float hy = 0.4 * sqrt(clamp(-dy / 0.4, 0.0, 1.0));
  return normalize(vec3(-(hx - h) / 0.01, -(hy - h) / 0.01, 1.0));
}
vec3 shade(vec3 albedo, vec3 n, vec2 q, vec2 sq) {
  float key = max(0.0, dot(n, normalize(KEY)));
  vec3 lit = albedo * (0.35 + 0.9 * key * vec3(0.85, 0.95, 1.1));
  vec2 toSoul = sq - q;
  float facing = max(0.0, dot(normalize(n.xy + 1e-4), normalize(toSoul + 1e-4)));
  float rim = pow(1.0 - n.z, 2.0) * facing * soul.w;
  return lit + ${vec3(REAPER.soul)} * rim;
}
vec4 over(vec4 top, vec4 under) { return top + under * (1.0 - top.a); }
void main() {
  vec2 p = vec2(gl_FragCoord.x, flip > 0.0 ? viewport.y - gl_FragCoord.y : gl_FragCoord.y);
  float hw = pose.z;
  vec2 q = (p - pose.xy) / hw;
  vec2 sq = (soul.xy - pose.xy) / hw;
  float t = veil.w;
  vec4 c = vec4(0.0);
  // The veil: held at the corners, out and down to the bottom.
  float spread = veil.x, sway = veil.y, bottom = veil.z;
  float out_ = ${VEIL_SHAPE.out.toFixed(3)} + ${VEIL_SHAPE.spread.toFixed(3)} * spread;
  float up = ${VEIL_SHAPE.up.toFixed(3)} - ${VEIL_SHAPE.rise.toFixed(3)} * spread + (q.x < 0.0 ? 1.0 : -1.0) * ${VEIL_SHAPE.sway.toFixed(3)} * sway;
  vec2 wq = q + (vec2(vnoise(q * 1.7 + vec2(0.0, t * 0.0006)), vnoise(q * 1.7 + vec2(31.0, t * 0.0005))) - 0.5) * 0.3;
  float ax = abs(wq.x);
  // A cloak hung from the neck to each held corner, sagging between them (veilTopEdge in core/reaper).
  float u = smoothstep(0.8, out_, ax);
  float top = mix(${VEIL_SHAPE.neck.toFixed(3)}, up, u) + ${VEIL_SHAPE.sag.toFixed(3)} * sin(3.14159265 * u);
  float side = out_ + spread * sqrt(clamp((wq.y - up) / max(0.1, bottom - up), 0.0, 1.0));
  float inVeil = min(min(side - ax, wq.y - top), bottom - wq.y);
  if (inVeil > -0.05) {
    float k = clamp(q.y / bottom, 0.0, 1.0);
    float a = k < 0.6 ? mix(0.7, 0.45, k / 0.6) : mix(0.45, 0.25, (k - 0.6) / 0.4);
    float fold = vnoise(vec2(q.x * 2.5 * (1.0 - 0.3 * k), q.y * 0.35 - t * 0.0002));
    vec3 v = mix(${vec3(REAPER.veil)}, ${vec3(REAPER.fold)}, smoothstep(0.45, 0.85, fold) * 0.8);
    // Folds fanning down from the held corner on this side, fading away from it; deeper toward the hem.
    vec2 fc = q - vec2((q.x < 0.0 ? -1.0 : 1.0) * out_, up);
    float fan = 0.5 + 0.5 * cos(atan(fc.y, abs(fc.x)) * 14.0 + 2.0 * vnoise(q * 0.8));
    v *= 1.0 - 0.3 * fan * exp(-length(fc) / 3.0) - 0.15 * k;
    // The hem under the top edge turns in, a little darker.
    v *= 1.0 - 0.25 * exp(-max(0.0, wq.y - top) / 0.25);
    v = mix(${vec3(REAPER.dark)}, v, smoothstep(0.0, 0.05, inVeil));
    // The soul held in the closed veil, lit through the cloth, which thickens around it.
    float hd = length(q - sq) / 1.1;
    float hl = soul.z * exp(-hd * hd) * (0.925 + 0.075 * sin(t * 0.006));
    v = mix(v, ${vec3(REAPER.stream)}, 0.8 * hl) + ${vec3(REAPER.soul)} * 0.4 * hl;
    a = max(a, 0.9 * hl);
    a *= smoothstep(-0.05, 0.0, inVeil);
    c = vec4(v * a, a);
  }
  // The hair, behind the face.
  if (q.y > -3.7 && q.y < 5.2 && abs(q.x) < 4.6) {
    int n = lite > 0.5 ? 16 : 28;
    for (int i = 0; i < 28; i++) {
      if (i >= n) break;
      float fi = float(i);
      float an = 3.14159265 * (0.02 + 0.96 * fi / float(n - 1));
      vec2 o = vec2(-cos(an), -sin(an));
      vec2 root = vec2(o.x * ${HAIR_SHAPE.rootX.toFixed(3)}, ${HAIR_SHAPE.rootY.toFixed(3)} + o.y * ${HAIR_SHAPE.rootUp.toFixed(3)});
      float len = ${HAIR_SHAPE.length.toFixed(3)} + ${HAIR_SHAPE.lengthMore.toFixed(3)} * fract(fi * 0.618);
      float lift = pow(sin(an), 3.0);
      vec2 bend = vec2(root.x + o.x * len * 0.45, root.y + o.y * len * 0.3 * lift + len * (1.0 - lift) * 0.3);
      vec2 tip = vec2(root.x + o.x * len * (0.35 + 0.4 * lift) + sin(t * 0.0015 + fi) * ${HAIR_SHAPE.sway.toFixed(3)}, root.y + o.y * len * 0.5 * lift + len * (1.0 - lift) * 0.95);
      // The strand is the quadratic curve root, bend (control), tip, followed in 4 straight pieces.
      vec2 a0 = root;
      for (int s = 0; s < 4; s++) {
        float v = float(s + 1) * 0.25;
        vec2 a1 = mix(mix(root, bend, v), mix(bend, tip, v), v);
        vec2 e = a1 - a0;
        float u = clamp(dot(q - a0, e) / dot(e, e), 0.0, 1.0);
        float w = 0.13 * (1.0 - (float(s) + u) * 0.25);
        float d = length(q - a0 - e * u);
        if (d < w) {
          float across = d / w;
          float sh = sqrt(1.0 - across * across);
          vec3 h = ${vec3(REAPER.hair)} * (0.45 + 0.6 * sh * (0.7 + 0.3 * max(0.0, -o.y)));
          float ha = 0.95 * smoothstep(1.0, 0.85, across);
          c = over(vec4(h * ha, ha), c);
        }
        a0 = a1;
      }
    }
  }
  // Face and horns.
  if (abs(q.x) < 0.8 && q.y > -1.2 && q.y < 1.4) {
    float d = sdFace(q);
    if (d < 0.03) {
      vec3 nrm = dome(d, sdFace(q + vec2(0.01, 0.0)), sdFace(q + vec2(0.0, 0.01)));
      vec3 albedo = ${vec3(REAPER.skin)} * (0.8 + 0.4 * skin(q * 6.0));
      // Brow wrinkles.
      for (int k = 0; k < 4; k++) {
        float ry = 0.35 + 0.2 * float(k), rw = 0.42 - 0.08 * float(k);
        float y = ry + 0.04 * (1.0 - (q.x / rw) * (q.x / rw));
        if (abs(q.x) < rw) albedo = mix(${vec3(REAPER.dark)}, albedo, smoothstep(0.008, 0.02, abs(q.y - y)));
      }
      // Mouth and fangs.
      if (abs(q.x) < 0.25) albedo = mix(${vec3(REAPER.dark)}, albedo, smoothstep(0.012, 0.022, abs(q.y - (0.59 + 0.04 * (1.0 - (q.x / 0.25) * (q.x / 0.25))))));
      vec3 col = shade(albedo, nrm, q, sq);
      for (int f = 0; f < 4; f++) {
        float fx = f == 0 ? -0.15 : f == 1 ? -0.06 : f == 2 ? 0.06 : 0.15;
        float down = abs(fx) > 0.1 ? 1.0 : -1.0;
        float u = (q.y - 0.63) / (down * 0.09);
        if (u > 0.0 && u < 1.0 && abs(q.x - fx) < 0.03 * (1.0 - u)) col = vec3(0.93, 0.93, 0.9);
      }
      col = mix(${vec3(REAPER.dark)}, col, smoothstep(0.0, -0.02, d));
      float fa = smoothstep(0.03, 0.0, d);
      c = over(vec4(col * fa, fa), c);
    }
    float hd = sdHorn(q);
    if (hd < 0.02) {
      vec3 nrm = dome(hd * 3.0, sdHorn(q + vec2(0.01, 0.0)) * 3.0, sdHorn(q + vec2(0.0, 0.01)) * 3.0);
      vec3 col = shade(${vec3(REAPER.horn)} * (0.8 + 0.4 * skin(q * 9.0)), nrm, q, sq);
      col = mix(${vec3(REAPER.dark)}, col, smoothstep(0.0, -0.015, hd));
      float ha = smoothstep(0.02, 0.0, hd);
      c = over(vec4(col * ha, ha), c);
    }
  }
  vec3 graded = c.a > 0.0 ? post.x * c.a + c.rgb * (post.y - post.x) + grain(gl_FragCoord.xy) * c.a : vec3(0.0);
  // The eyes: cold slits with a glow, light on top of the grade.
  vec3 glow = vec3(0.0);
  float slit = 0.0;
  for (int s = -1; s <= 1; s += 2) {
    vec2 e = q - vec2(float(s) * 0.24, -0.1);
    glow += ${vec3(REAPER.eye)} * 0.75 * pow(max(0.0, 1.0 - length(e) / 0.28), 2.0);
    float r = float(s) * 0.3;
    vec2 l = mat2(cos(r), -sin(r), sin(r), cos(r)) * e;
    slit = max(slit, smoothstep(1.0, 0.8, length(l / vec2(0.12, 0.03))));
  }
  vec4 eyes = vec4(mix(glow, vec3(0.94, 0.99, 1.0), slit), slit * 0.95);
  color = over(eyes, vec4(graded, c.a)) * pose.w;
}`;

// This frame's clones: the matte inputs for this frame's ring slot (written then read), the clones far
// first with their slot, transform (p = scale s + shift, the pop applied), tone, box and shadow offset;
// the reveal; the aura (live mask bytes, colour, level) or null; the charm (the clones' boxes for the
// clouds, none when nobody is seen, and the hearts) or null.
export type CloneDraw = { slot: number; scale: number; shiftX: number; shiftY: number; tone: CloneTone; rect: { cx: number; cy: number; w: number; h: number }; shadow: { x: number; y: number } };
export type HeartDraw = HeartFrame & { back: boolean; phase: number };
export type ClonesFrame = {
  camera: OffscreenCanvas;
  raw: Float32Array;
  maskWidth: number;
  maskHeight: number;
  guide: OffscreenCanvas;
  slot: number;
  slots: number;
  clones: CloneDraw[];
  reveal: number;
  aura: { bytes: Uint8Array; level: number; rgb: [number, number, number] } | null;
  charm: { rects: CloneDraw["rect"][]; hearts: HeartDraw[] } | null;
  t: number;
};

export type OniPose = { x: number; y: number; hw: number; ghost: number; veil: number; sway: number; bottom: number; t: number; glow: number; held: number; lite: boolean };
export type ReaperFrame = {
  mood: number;
  person: OffscreenCanvas | null;
  body: number;
  front: OffscreenCanvas | null;
  lights: ReaperLights;
  oni: OniPose | null;
  // The oni's held props (the sash blade, the bead chains, the arms at the veil corners), over the oni, under the person.
  props: OffscreenCanvas | null;
  // The soul's cut-out, halo and puffs: light, added.
  glow: OffscreenCanvas | null;
};

export function createCompositor(onLost: () => void) {
  const canvas = new OffscreenCanvas(1, 1);
  // Opaque: the output is a camera frame, and readPixels then returns alpha 255.
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, premultipliedAlpha: true });
  if (!gl) return null;
  canvas.addEventListener("webglcontextlost", onLost);

  const spriteProgram = link(gl, VERTEX, FRAGMENT);
  const spriteViewport = gl.getUniformLocation(spriteProgram, "viewport");
  const spriteFlip = gl.getUniformLocation(spriteProgram, "flip");
  const spriteAtlas = gl.getUniformLocation(spriteProgram, "atlas");
  const baseProgram = link(gl, BASE_VERTEX, BASE_FRAGMENT);
  const baseFlip = gl.getUniformLocation(baseProgram, "flip");
  const baseSampler = gl.getUniformLocation(baseProgram, "base");
  const spritePost = gl.getUniformLocation(spriteProgram, "post");

  const spriteVao = gl.createVertexArray();
  gl.bindVertexArray(spriteVao);
  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const instances = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  const stride = CROW_FLOATS * 4;
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 16);
  gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 24);
  gl.vertexAttribDivisor(3, 1);
  const at = (program: WebGLProgram, names: string[]) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(program, n)]));
  const fireProgram = link(gl, FIRE_VERTEX, FIRE_FRAGMENT);
  const uf = at(fireProgram, ["viewport", "flip", "time", "post"]);
  const lightProgram = link(gl, BASE_VERTEX, LIGHT_FRAGMENT);
  const ul = at(lightProgram, ["light", "viewport", "flip"]);
  const vortexProgram = link(gl, BASE_VERTEX, VORTEX_FRAGMENT);
  const uv = at(vortexProgram, ["room", "person", "over", "viewport", "flip", "pivot", "roomA", "wave", "personA", "flags", "core", "post"]);
  const revealProgram = link(gl, BASE_VERTEX, REVEAL_FRAGMENT);
  const ur = at(revealProgram, ["scene", "plate", "mask", "viewport", "flip", "reveal", "gains", "post"]);
  const holoProgram = link(gl, BASE_VERTEX, HOLO_FRAGMENT);
  const uh = at(holoProgram, ["scene", "over", "mask", "viewport", "flip", "holo", "box", "glitch", "overOn", "post"]);
  const dustProgram = link(gl, BASE_VERTEX, DUST_FRAGMENT);
  const uk = at(dustProgram, ["scene", "plate", "mask", "over", "viewport", "flip", "dust", "glass", "hull", "hullN", "flags"]);
  const dustPlateTex = texture(gl, gl.LINEAR);
  const dustMaskTex = texture(gl, gl.LINEAR);
  const dustOverTex = texture(gl, gl.LINEAR);
  let dustPlate: OffscreenCanvas | null = null;
  let dustPlateKey = NaN;
  let dustMaskSize = "";
  let dustMaskKey = NaN;
  let dustOverSize = "";
  const hullData = new Float32Array(16);
  const logProgram = link(gl, BASE_VERTEX, LOG_FRAGMENT);
  const ug = at(logProgram, ["albedo", "viewport", "flip", "rect", "pose", "shadow", "tint", "key", "post"]);
  const logTex = texture(gl, gl.LINEAR);
  let logAlbedo: OffscreenCanvas | null = null;
  const reaperProgram = link(gl, BASE_VERTEX, REAPER_FRAGMENT);
  const ua = at(reaperProgram, ["tex", "viewport", "flip", "mood", "soul", "flames", "body", "mode"]);
  const cutProgram = link(gl, BASE_VERTEX, CLONE_CUT);
  const ucut = at(cutProgram, ["camera", "coef"]);
  const clonesProgram = link(gl, BASE_VERTEX, CLONES_FRAGMENT);
  const uc = at(clonesProgram, ["tex", "viewport", "flip", "mode", "xf", "shadow", "gain", "contrast", "charm", "rect", "reveal"]);
  const cloudsProgram = link(gl, BASE_VERTEX, CLOUDS_FRAGMENT);
  const ucl = at(cloudsProgram, ["viewport", "flip", "rects", "count", "person", "reveal", "t", "post"]);
  const heartProgram = link(gl, HEART_VERTEX, HEART_FRAGMENT);
  const uhe = at(heartProgram, ["viewport", "flip", "heart", "pose", "level", "post"]);
  const auraProgram = link(gl, BASE_VERTEX, AURA_FRAGMENT);
  const uq = at(auraProgram, ["mask", "viewport", "flip", "aura", "t"]);
  const cloneCamTex = texture(gl, gl.NEAREST);
  const auraTex = texture(gl, gl.LINEAR_MIPMAP_LINEAR);
  // The ring of matted cut-outs, full size and mipmapped (the shadows read a blurred level): made at the
  // first clones frame of a size, freed between casts.
  let cloneRing: { tex: WebGLTexture; fbo: WebGLFramebuffer }[] = [];
  let cloneRingSize = "";
  const freeCloneRing = () => {
    for (const r of cloneRing) {
      gl.deleteTexture(r.tex);
      gl.deleteFramebuffer(r.fbo);
    }
    cloneRing = [];
    cloneRingSize = "";
  };
  const oniProgram = link(gl, BASE_VERTEX, ONI_FRAGMENT);
  const uo = at(oniProgram, ["viewport", "flip", "pose", "veil", "soul", "lite", "post"]);
  const reaperPersonTex = texture(gl, gl.LINEAR);
  const reaperFrontTex = texture(gl, gl.LINEAR);
  const reaperPropsTex = texture(gl, gl.LINEAR);
  const reaperGlowTex = texture(gl, gl.LINEAR);
  const reaperSizes = new Map<WebGLTexture, string>();
  const revealPlateTex = texture(gl, gl.LINEAR);
  const revealMaskTex = texture(gl, gl.LINEAR);
  let revealPlate: OffscreenCanvas | null = null;
  let revealMaskSize = "";
  const holoMaskTex = texture(gl, gl.LINEAR);
  const holoOverTex = texture(gl, gl.LINEAR);
  let holoMaskSize = "";
  let holoOverSize = "";
  const gainData = new Float32Array(GRID_COLUMNS * GRID_ROWS * 3);
  const roomTex = texture(gl, gl.LINEAR);
  const personTex = texture(gl, gl.LINEAR);
  const overTex = texture(gl, gl.LINEAR);
  let roomShown: OffscreenCanvas | null = null;
  let roomKey: unknown = null;
  const vortexSizes = new Map<WebGLTexture, [number, number]>();
  const fireVao = gl.createVertexArray();
  gl.bindVertexArray(fireVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const fireInstances = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, fireInstances);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, FIRE_FLOATS * 4, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, FIRE_FLOATS * 4, 16);
  gl.vertexAttribDivisor(2, 1);
  const boltProgram = link(gl, BOLT_VERTEX, BOLT_FRAGMENT);
  const ub = at(boltProgram, ["viewport", "flip"]);
  const boltVao = gl.createVertexArray();
  gl.bindVertexArray(boltVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const boltInstances = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, boltInstances);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, BOLT_FLOATS * 4, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.FLOAT, false, BOLT_FLOATS * 4, 16);
  gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, BOLT_FLOATS * 4, 32);
  gl.vertexAttribDivisor(3, 1);
  // The base triangle needs no attribute: its corners come from gl_VertexID.
  const baseVao = gl.createVertexArray();
  gl.bindVertexArray(null);

  const atlas = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, atlas);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawAtlas());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, MAX_MIP);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const base = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, base);
  // 1:1 with the output: no filtering, so off-sprite pixels leave exactly as the 2D canvas drew them.
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  let baseWidth = 0;
  let baseHeight = 0;

  // The matte: off without half-float targets or after a failed self-test.
  const floatTargets = gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float");
  const p1 = link(gl, BASE_VERTEX, MATTE_P1);
  const p2 = link(gl, BASE_VERTEX, MATTE_P2);
  const p3 = link(gl, BASE_VERTEX, MATTE_P3);
  const u1 = at(p1, ["mask", "guide"]);
  const u2 = at(p2, ["coef"]);
  const u3 = at(p3, ["camera", "coef", "picture", "flip", "wrapLod", "wrapStrength", "showAlpha", "post"]);
  const maskTex = texture(gl, gl.NEAREST);
  const guideTex = texture(gl, gl.NEAREST);
  const pictureTex = texture(gl, gl.LINEAR_MIPMAP_LINEAR);
  const coefTex = [texture(gl, gl.NEAREST), texture(gl, gl.LINEAR)];
  const coefFbo = [gl.createFramebuffer(), gl.createFramebuffer()];
  let coefWidth = 0;
  let coefHeight = 0;
  let picture: Pixels | null = null;
  let pictureWidth = 1;
  let matteReady = false;

  const sizeCoef = (width: number, height: number) => {
    if (width === coefWidth && height === coefHeight) return true;
    for (let i = 0; i < 2; i++) {
      gl.bindTexture(gl.TEXTURE_2D, coefTex[i]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, width, height, 0, gl.RGBA, gl.HALF_FLOAT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, coefFbo[i]);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, coefTex[i], 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return false;
    }
    coefWidth = width;
    coefHeight = height;
    return true;
  };

  // The camera into the base texture, and the mask and its guide into theirs.
  const inputs = (camera: Pixels, raw: Float32Array, width: number, height: number, guide: Pixels, shown: Pixels) => {
    unpackPlain(gl);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, base);
    const cam = sizeOf(camera);
    if (cam.width === baseWidth && cam.height === baseHeight && !("data" in camera)) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, camera);
    else upload(gl, camera);
    baseWidth = cam.width;
    baseHeight = cam.height;
    gl.bindTexture(gl.TEXTURE_2D, maskTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, width, height, 0, gl.RED, gl.FLOAT, raw);
    gl.bindTexture(gl.TEXTURE_2D, guideTex);
    upload(gl, guide);
    if (shown !== picture) {
      gl.bindTexture(gl.TEXTURE_2D, pictureTex);
      upload(gl, shown);
      gl.generateMipmap(gl.TEXTURE_2D);
      picture = shown;
      pictureWidth = sizeOf(shown).width;
    }
    return sizeCoef(width, height);
  };

  // Declared before the self-test, which draws P3.
  // Grade and grain for synthetic pixels: the camera's levels, a new grain seed each frame.
  let levels: Levels = IDENTITY_LEVELS;
  let seed = 0;
  const amplitude = grainAmplitude(GRAIN_SD);
  const setPost = (location: WebGLUniformLocation | null) => gl.uniform4f(location, levels.black, levels.white, amplitude, seed);
  // P1 and P2 into the coefficient targets, from the mask and guide textures.
  const fitMatte = () => {
    gl.bindVertexArray(baseVao);
    gl.viewport(0, 0, coefWidth, coefHeight);
    gl.bindFramebuffer(gl.FRAMEBUFFER, coefFbo[0]);
    gl.useProgram(p1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, maskTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, guideTex);
    gl.uniform1i(u1.mask, 0);
    gl.uniform1i(u1.guide, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, coefFbo[1]);
    gl.useProgram(p2);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, coefTex[0]);
    gl.uniform1i(u2.coef, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  // Then P3 into the canvas.
  const drawMatte = (flip: number, width: number, height: number, showAlpha: boolean) => {
    fitMatte();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.useProgram(p3);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, base);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, coefTex[1]);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, pictureTex);
    gl.uniform1i(u3.camera, 0);
    gl.uniform1i(u3.coef, 1);
    gl.uniform1i(u3.picture, 2);
    gl.uniform1f(u3.flip, flip);
    // The wrap reach in picture pixels, as a mip level.
    gl.uniform1f(u3.wrapLod, Math.log2(Math.max(1, (wrapWidth(height) * pictureWidth) / width)));
    gl.uniform1f(u3.wrapStrength, showAlpha ? 0 : WRAP_STRENGTH);
    gl.uniform1f(u3.showAlpha, showAlpha ? 1 : 0);
    setPost(u3.post);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
  };

  // Renders the oracle's cases with the matte written as colour and compares. The max delta in
  // 1/255 steps, or Infinity when a target is refused.
  const selfTest = () => {
    const n = TEST_W * TEST_H;
    const m = TEST_MW * TEST_MH;
    const step = (w: number) => (x: number) => (x < w / 2 ? 255 : 0);
    const camera = { data: grey(TEST_W, TEST_H, step(TEST_W)), width: TEST_W, height: TEST_H };
    const guide = { data: grey(TEST_MW, TEST_MH, step(TEST_MW)), width: TEST_MW, height: TEST_MH };
    const fineLuma = Float32Array.from({ length: n }, (_, i) => step(TEST_W)(i % TEST_W) / 255);
    const coarseLuma = Float32Array.from({ length: m }, (_, i) => step(TEST_MW)(i % TEST_MW) / 255);
    const black = { data: new Uint8Array(n * 4), width: TEST_W, height: TEST_H };
    canvas.width = TEST_W;
    canvas.height = TEST_H;
    const ramp = Float32Array.from({ length: m }, (_, i) => testRamp(i % TEST_MW, Math.floor(i / TEST_MW)));
    const cases: [Float32Array, number][] = [[new Float32Array(m), 1], [new Float32Array(m).fill(1), 1], [ramp, 1], [ramp, -1]];
    let delta = 0;
    for (const [mask, flip] of cases) {
      // The shader cuts the raw confidence with (raw - 0.3) / 0.4: feed the value that cuts to the mask.
      const raw = mask.map((v) => 0.3 + 0.4 * v);
      if (!inputs(camera, raw, TEST_MW, TEST_MH, guide, black)) return Infinity;
      drawMatte(flip, TEST_W, TEST_H, true);
      const got = new Uint8Array(n * 4);
      gl.readPixels(0, 0, TEST_W, TEST_H, gl.RGBA, gl.UNSIGNED_BYTE, got);
      const want = guidedUpsample(guidedCoefficients(mask, coarseLuma, TEST_MW, TEST_MH), TEST_MW, TEST_MH, fineLuma, TEST_W, TEST_H);
      for (let y = 0; y < TEST_H; y++) {
        // readPixels rows run bottom-up: unflipped the bottom row is the image's last, flipped its first.
        const row = flip > 0 ? TEST_H - 1 - y : y;
        for (let x = 0; x < TEST_W; x++) delta = Math.max(delta, Math.abs(got[(row * TEST_W + x) * 4] - want[(y * TEST_W + x) * 4 + 3]));
      }
    }
    picture = null;
    baseWidth = baseHeight = 0;
    return gl.getError() === gl.NO_ERROR ? delta : Infinity;
  };
  let matteStatus = "no float targets, coarse mask";
  if (floatTargets && sizeCoef(TEST_MW, TEST_MH)) {
    const delta = selfTest();
    matteReady = delta <= 3;
    matteStatus = matteReady ? "matte ready" : `matte self-test failed: max delta ${delta}`;
  }
  // Bloom: the emissive canvas and the four dual Kawase targets under it, RGBA8 (renderable everywhere).
  const down = link(gl, BASE_VERTEX, KAWASE_DOWN);
  const up = link(gl, BASE_VERTEX, KAWASE_UP);
  const ud = at(down, ["src", "target"]);
  const uu = at(up, ["src", "target", "flip", "strength", "last", "post"]);
  const glowTex = texture(gl, gl.LINEAR);
  const levelTex = [0, 1, 2, 3].map(() => texture(gl, gl.LINEAR));
  const levelFbo = levelTex.map((t) => {
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return fbo;
  });
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  let levelSizes: { width: number; height: number }[] = [];
  let glowWidth = 0;
  let glowHeight = 0;
  let bloomReady = true;
  let bloomChecked = false;
  let bloomStatus = "";
  const sizeLevels = (width: number, height: number) => {
    if (width === glowWidth && height === glowHeight) return true;
    levelSizes = bloomLevels(width, height);
    for (let i = 0; i < 4; i++) {
      gl.bindTexture(gl.TEXTURE_2D, levelTex[i]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, levelSizes[i].width, levelSizes[i].height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, levelFbo[i]);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return false;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    glowWidth = width;
    glowHeight = height;
    return true;
  };
  // 4 down from the emissive canvas, 3 up through the same targets, the last up into the frame.
  const drawBloom = (glow: OffscreenCanvas, flip: number, width: number, height: number) => {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, glowTex);
    unpackPlain(gl);
    upload(gl, glow);
    if (!sizeLevels(glow.width, glow.height)) {
      bloomReady = false;
      bloomStatus = "bloom targets refused, glow off";
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return;
    }
    gl.bindVertexArray(baseVao);
    gl.useProgram(down);
    gl.uniform1i(ud.src, 0);
    for (let i = 0; i < 4; i++) {
      gl.bindTexture(gl.TEXTURE_2D, i ? levelTex[i - 1] : glowTex);
      gl.bindFramebuffer(gl.FRAMEBUFFER, levelFbo[i]);
      gl.viewport(0, 0, levelSizes[i].width, levelSizes[i].height);
      gl.uniform2f(ud.target, levelSizes[i].width, levelSizes[i].height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.useProgram(up);
    gl.uniform1i(uu.src, 0);
    gl.uniform1f(uu.flip, flip);
    gl.uniform1f(uu.strength, BLOOM_STRENGTH);
    setPost(uu.post);
    for (let i = 3; i >= 0; i--) {
      const last = i === 0;
      gl.bindTexture(gl.TEXTURE_2D, levelTex[i]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, last ? null : levelFbo[i - 1]);
      const size = last ? { width, height } : levelSizes[i - 1];
      gl.viewport(0, 0, size.width, size.height);
      gl.uniform2f(uu.target, size.width, size.height);
      gl.uniform1f(uu.last, last ? 1 : 0);
      if (last) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
  };

  // WebGL errors do not throw: the first frame is checked once, so a refused upload falls back to 2D
  // instead of sending black frames.
  let checked = false;
  let matteChecked = false;
  // The clones layer: this frame's person cut into its ring slot through the matte, then the shadows and
  // clones far first, the charm clouds and far hearts, the aura, the live person again from its slot, and
  // the near hearts.
  const drawClones = (cf: ClonesFrame, flip: number, width: number, height: number) => {
    const size = `${width}x${height}x${cf.slots}`;
    if (size !== cloneRingSize) {
      freeCloneRing();
      for (let i = 0; i < cf.slots; i++) {
        const tex = texture(gl, gl.LINEAR_MIPMAP_LINEAR);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.generateMipmap(gl.TEXTURE_2D);
        const fbo = gl.createFramebuffer()!;
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        cloneRing.push({ tex, fbo });
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      cloneRingSize = size;
    }
    // The matte inputs, then P1 and P2, then the cut into this frame's slot.
    unpackPlain(gl);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, cloneCamTex);
    upload(gl, cf.camera);
    gl.bindTexture(gl.TEXTURE_2D, maskTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, cf.maskWidth, cf.maskHeight, 0, gl.RED, gl.FLOAT, cf.raw);
    gl.bindTexture(gl.TEXTURE_2D, guideTex);
    upload(gl, cf.guide);
    if (!sizeCoef(cf.maskWidth, cf.maskHeight)) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return;
    }
    fitMatte();
    const slot = cloneRing[cf.slot];
    gl.bindFramebuffer(gl.FRAMEBUFFER, slot.fbo);
    gl.viewport(0, 0, width, height);
    gl.useProgram(cutProgram);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, cloneCamTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, coefTex[1]);
    gl.uniform1i(ucut.camera, 0);
    gl.uniform1i(ucut.coef, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, slot.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(clonesProgram);
    gl.uniform1i(uc.tex, 0);
    gl.uniform2f(uc.viewport, width, height);
    gl.uniform1f(uc.flip, flip);
    gl.uniform1f(uc.reveal, cf.reveal);
    gl.uniform1f(uc.charm, cf.charm ? 1 : 0);
    const draw = (mode: number) => {
      gl.uniform1i(uc.mode, mode);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    if (cf.reveal > 0) {
      for (const c of cf.clones) {
        gl.bindTexture(gl.TEXTURE_2D, cloneRing[c.slot].tex);
        gl.uniform3f(uc.xf, c.scale, c.shiftX, c.shiftY);
        gl.uniform3f(uc.shadow, c.shadow.x, c.shadow.y, CLONE_SHADOW.alpha);
        gl.uniform3f(uc.gain, ...c.tone.gain);
        gl.uniform1f(uc.contrast, c.tone.contrast);
        gl.uniform4f(uc.rect, c.rect.cx, c.rect.cy, c.rect.w, c.rect.h);
        draw(0);
        draw(1);
      }
    }
    const drawHearts = (back: boolean) => {
      const hearts = cf.charm?.hearts.filter((h) => h.back === back && h.size > 0);
      if (!hearts?.length) return;
      gl.useProgram(heartProgram);
      gl.uniform2f(uhe.viewport, width, height);
      gl.uniform1f(uhe.flip, flip);
      gl.uniform1f(uhe.level, cf.reveal);
      setPost(uhe.post);
      for (const h of hearts) {
        gl.uniform4f(uhe.heart, h.x, h.y, h.size, h.alpha);
        gl.uniform4f(uhe.pose, h.tilt, h.turn, h.burst, h.phase);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.useProgram(clonesProgram);
    };
    if (cf.charm?.rects.length && cf.reveal > 0) {
      const rects = cf.charm.rects.slice(0, 2);
      gl.useProgram(cloudsProgram);
      gl.bindTexture(gl.TEXTURE_2D, slot.tex);
      gl.uniform1i(ucl.person, 0);
      gl.uniform2f(ucl.viewport, width, height);
      gl.uniform1f(ucl.flip, flip);
      gl.uniform4fv(ucl.rects, rects.flatMap((r) => [r.cx, r.cy, r.w, r.h]));
      gl.uniform1i(ucl.count, rects.length);
      gl.uniform1f(ucl.reveal, cf.reveal);
      gl.uniform1f(ucl.t, cf.t);
      setPost(ucl.post);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.useProgram(clonesProgram);
    }
    drawHearts(true);
    if (cf.aura && cf.aura.level > 0) {
      gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
      gl.useProgram(auraProgram);
      gl.bindTexture(gl.TEXTURE_2D, auraTex);
      unpackPlain(gl);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cf.maskWidth, cf.maskHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, cf.aura.bytes);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.uniform1i(uq.mask, 0);
      gl.uniform2f(uq.viewport, width, height);
      gl.uniform1f(uq.flip, flip);
      gl.uniform4f(uq.aura, ...cf.aura.rgb, cf.aura.level);
      gl.uniform1f(uq.t, cf.t);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(clonesProgram);
    }
    gl.bindTexture(gl.TEXTURE_2D, slot.tex);
    gl.uniform3f(uc.xf, 1, 0, 0);
    draw(2);
    drawHearts(false);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(baseVao);
  };

  // Sprites queued during the frame; several effects may queue, `present` draws them all at once.
  let queue = new Float32Array(0);
  let queued = 0;
  let vortexFrame: VortexFrame | null = null;
  let revealFrame: RevealFrame | null = null;
  let holoFrame: HoloFrame | null = null;
  let dustFrame: DustFrame | null = null;
  let logFrame: LogFrame | null = null;
  let reaperFrame: ReaperFrame | null = null;
  let clonesFrame: ClonesFrame | null = null;
  let boltQueue = new Float32Array(0);
  let boltQueued = 0;
  let fireQueue = new Float32Array(32 * FIRE_FLOATS);
  let fireQueued = 0;
  let fireLight: FireLight | null = null;
  let fireTime = 0;

  return {
    canvas,
    get queued() {
      return queued;
    },
    // Logged by the worker at connect, and again if the matte turns off.
    get matteStatus() {
      return matteStatus;
    },
    get matteReady() {
      return matteReady;
    },
    get bloomReady() {
      return bloomReady;
    },
    // Logged by the worker when the bloom turns off.
    get bloomStatus() {
      return bloomStatus;
    },
    // The camera's black and white levels, for the grade of synthetic layers.
    setLevels(next: Levels) {
      levels = next;
    },
    // This frame's matte inputs: the 2D canvas while it holds the raw camera, the raw mask, the
    // segmenter's input as the coarse guide, and the picture (uploaded again only when it changes).
    // False when the context is lost or a target is refused: the frame then stays on the scene base.
    matteInputs(camera: OffscreenCanvas, raw: Float32Array, width: number, height: number, guide: OffscreenCanvas, shown: OffscreenCanvas): boolean {
      // The guide must match the mask pixel for pixel, or P1 reads the wrong texels.
      if (!matteReady || gl.isContextLost() || guide.width !== width || guide.height !== height) return false;
      return inputs(camera, raw, width, height, guide, shown);
    },
    // This frame's vortex: the room (re-uploaded when it or its key changes), the person and the
    // overlay canvases (each null when absent), the warp parameters, the dot and the ms since the cast began.
    vortex(next: VortexFrame) {
      vortexFrame = next;
    },
    holo(next: HoloFrame) {
      holoFrame = next;
    },
    dust(next: DustFrame) {
      dustFrame = next;
    },
    log(next: LogFrame) {
      logFrame = next;
    },
    // Between casts the reaper's full-size textures shrink back to a pixel.
    releaseReaper() {
      if (gl.isContextLost()) return;
      gl.activeTexture(gl.TEXTURE1);
      for (const tex of [reaperPersonTex, reaperFrontTex, reaperPropsTex, reaperGlowTex]) {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        reaperSizes.delete(tex);
      }
      gl.activeTexture(gl.TEXTURE0);
    },
    // Between casts the clones' ring and textures go.
    releaseClones() {
      if (gl.isContextLost()) return;
      freeCloneRing();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, cloneCamTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.activeTexture(gl.TEXTURE0);
    },
    clones(next: ClonesFrame) {
      clonesFrame = next;
    },
    reaper(next: ReaperFrame) {
      reaperFrame = next;
    },
    reveal(next: RevealFrame) {
      revealFrame = next;
    },
    get boltQueued() {
      return boltQueued;
    },
    // This frame's bolt segments (BOLT_FLOATS each).
    bolt(data: Float32Array, count: number) {
      if (boltQueue.length < count * BOLT_FLOATS) boltQueue = new Float32Array(count * BOLT_FLOATS);
      boltQueue.set(data.subarray(0, count * BOLT_FLOATS));
      boltQueued = count;
    },
    get fireQueued() {
      return fireQueued;
    },
    // Fire instances for this frame (FIRE_FLOATS each), its light, and the ms since the cast began.
    fire(data: Float32Array, count: number, light: FireLight | null, tMs: number) {
      const need = (fireQueued + count) * FIRE_FLOATS;
      if (fireQueue.length < need) {
        const grown = new Float32Array(need);
        grown.set(fireQueue.subarray(0, fireQueued * FIRE_FLOATS));
        fireQueue = grown;
      }
      fireQueue.set(data.subarray(0, count * FIRE_FLOATS), fireQueued * FIRE_FLOATS);
      fireQueued += count;
      fireLight = light;
      // Time since the cast began; wrapped at 60 s so the noise coordinates stay in float precision.
      fireTime = (tMs / 1000) % 60;
    },
    sprites(data: Float32Array, count: number) {
      const need = (queued + count) * CROW_FLOATS;
      if (queue.length < need) {
        const grown = new Float32Array(need);
        grown.set(queue.subarray(0, queued * CROW_FLOATS));
        queue = grown;
      }
      queue.set(data.subarray(0, count * CROW_FLOATS), queued * CROW_FLOATS);
      queued += count;
    },
    // Draws the frame into `canvas` per the plan. False when the context is lost: the caller then
    // sends the 2D canvas, which always holds a full frame. The queue is emptied either way.
    present(scene: OffscreenCanvas, plan: CompositePlan, glow: OffscreenCanvas | null): boolean {
      const count = queued;
      queued = 0;
      const vf = vortexFrame;
      vortexFrame = null;
      const rf = revealFrame;
      revealFrame = null;
      const hf = holoFrame;
      holoFrame = null;
      const df = dustFrame;
      dustFrame = null;
      const lf = logFrame;
      logFrame = null;
      const af = reaperFrame;
      reaperFrame = null;
      const cf = clonesFrame;
      clonesFrame = null;
      const bolts = boltQueued;
      boltQueued = 0;
      const fires = fireQueued;
      const light = fireLight;
      fireQueued = 0;
      fireLight = null;
      if (gl.isContextLost()) return false;
      seed = (seed + 1) % 65536;
      const { width, height } = scene;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const flip = plan.flipY ? -1 : 1;
      // Everything is rebound every frame: from stage 2 another user (the segmenter) shares the context.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.disable(gl.BLEND);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.STENCIL_TEST);
      gl.disable(gl.CULL_FACE);
      gl.colorMask(true, true, true, true);
      const drawScene = () => {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, base);
        unpackPlain(gl);
        if (width !== baseWidth || height !== baseHeight) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene);
          baseWidth = width;
          baseHeight = height;
        } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, scene);
        gl.useProgram(baseProgram);
        gl.uniform1i(baseSampler, 0);
        gl.uniform1f(baseFlip, flip);
        gl.bindVertexArray(baseVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };
      // The person base reuses the camera matteInputs put in the base texture this frame. The first
      // person frame is checked on its own: an error there turns the matte off and this frame goes
      // out from the 2D scene, which holds the coarse composite.
      if (plan.base === "person") {
        if (!matteChecked) gl.getError();
        drawMatte(flip, width, height, false);
        if (!matteChecked) {
          matteChecked = true;
          if (gl.getError() !== gl.NO_ERROR) {
            matteReady = false;
            matteStatus = "matte failed on the first frame, coarse mask";
            drawScene();
          }
        }
      } else drawScene();
      if (plan.layers.includes("clones") && cf) drawClones(cf, flip, width, height);
      // The scene is still bound on unit 0: the reveal reads it and covers the whole frame.
      if (plan.layers.includes("reveal") && rf && plan.base === "scene") {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        if (rf.plate) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, revealPlateTex);
          if (rf.plate !== revealPlate) {
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
            upload(gl, rf.plate);
            revealPlate = rf.plate;
          }
        }
        if (rf.mask) {
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, revealMaskTex);
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
          const size = `${rf.maskWidth}x${rf.maskHeight}`;
          if (size === revealMaskSize) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, rf.maskWidth, rf.maskHeight, gl.RGBA, gl.UNSIGNED_BYTE, rf.mask);
          else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, rf.maskWidth, rf.maskHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, rf.mask);
          revealMaskSize = size;
        }
        gl.useProgram(revealProgram);
        gl.uniform1i(ur.scene, 0);
        gl.uniform1i(ur.plate, 1);
        gl.uniform1i(ur.mask, 2);
        gl.uniform2f(ur.viewport, width, height);
        gl.uniform1f(ur.flip, flip);
        gl.uniform4f(ur.reveal, rf.front, rf.mask ? rf.whole : 1, rf.atmosphere, rf.plate ? (rf.graded ? 1 : 2) : 0);
        rf.gains.forEach((g, k) => gainData.set(g, k * 3));
        gl.uniform3fv(ur.gains, gainData);
        // Grain only: the plate is a camera image, already at the camera's levels.
        gl.uniform4f(ur.post, 0, 1, amplitude, seed);
        gl.bindVertexArray(baseVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(null);
        gl.activeTexture(gl.TEXTURE0);
      }
      // The scene is still bound on unit 0: the hologram reads it and covers the whole frame.
      if (plan.layers.includes("holo") && hf && plan.base === "scene") {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, holoMaskTex);
        const size = `${hf.maskWidth}x${hf.maskHeight}`;
        if (size === holoMaskSize) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, hf.maskWidth, hf.maskHeight, gl.RGBA, gl.UNSIGNED_BYTE, hf.mask);
        else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, hf.maskWidth, hf.maskHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, hf.mask);
        holoMaskSize = size;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, holoOverTex);
        if (hf.over) {
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
          const overSize = `${hf.over.width}x${hf.over.height}`;
          if (overSize === holoOverSize) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, hf.over);
          else upload(gl, hf.over);
          holoOverSize = overSize;
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        }
        gl.useProgram(holoProgram);
        gl.uniform1i(uh.scene, 0);
        gl.uniform1i(uh.over, 1);
        gl.uniform1i(uh.mask, 2);
        gl.uniform2f(uh.viewport, width, height);
        gl.uniform1f(uh.flip, flip);
        gl.uniform4f(uh.holo, hf.level, hf.shift, hf.morph, hf.sweep);
        const bx = hf.box;
        gl.uniform4f(uh.box, bx?.x0 ?? 0, bx?.y0 ?? 0, bx?.x1 ?? 0, bx?.y1 ?? 0);
        const gx = hf.glitch;
        gl.uniform4f(uh.glitch, gx?.y ?? 0, gx?.h ?? 0, gx?.dx ?? 0, gx ? 1 : 0);
        gl.uniform1f(uh.overOn, hf.over ? 1 : 0);
        // Grain only: the hologram is lit by its own colours, not the camera's levels.
        gl.uniform4f(uh.post, 0, 1, amplitude, seed);
        gl.bindVertexArray(baseVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(null);
        gl.activeTexture(gl.TEXTURE0);
      }
      // The scene is still bound on unit 0: the dust cube reads it and covers the whole frame.
      if (plan.layers.includes("dust") && df && plan.base === "scene") {
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        if (df.plate) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, dustPlateTex);
          if (df.plate !== dustPlate || df.plateKey !== dustPlateKey) {
            upload(gl, df.plate);
            dustPlate = df.plate;
            dustPlateKey = df.plateKey;
          }
        }
        if (df.mask) {
          gl.activeTexture(gl.TEXTURE2);
          gl.bindTexture(gl.TEXTURE_2D, dustMaskTex);
          const size = `${df.maskWidth}x${df.maskHeight}`;
          // The mask holds from landing to the recast: uploaded once per cast.
          if (df.maskKey !== dustMaskKey || size !== dustMaskSize) {
            if (size === dustMaskSize) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, df.maskWidth, df.maskHeight, gl.RGBA, gl.UNSIGNED_BYTE, df.mask);
            else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, df.maskWidth, df.maskHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, df.mask);
            dustMaskSize = size;
            dustMaskKey = df.maskKey;
          }
        }
        if (df.over) {
          gl.activeTexture(gl.TEXTURE3);
          gl.bindTexture(gl.TEXTURE_2D, dustOverTex);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
          const overSize = `${df.over.width}x${df.over.height}`;
          if (overSize === dustOverSize) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, df.over);
          else upload(gl, df.over);
          dustOverSize = overSize;
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        }
        gl.useProgram(dustProgram);
        gl.uniform1i(uk.scene, 0);
        gl.uniform1i(uk.plate, 1);
        gl.uniform1i(uk.mask, 2);
        gl.uniform1i(uk.over, 3);
        gl.uniform2f(uk.viewport, width, height);
        gl.uniform1f(uk.flip, flip);
        gl.uniform4f(uk.dust, df.dust, df.void, df.room, df.flash);
        const gs = df.glass;
        const hull = gs ? gs.hull.slice(0, 8) : [];
        hullData.fill(0);
        hull.forEach((v, k) => hullData.set([v.x, v.y], k * 2));
        gl.uniform2fv(uk.hull, hullData);
        gl.uniform1i(uk.hullN, hull.length);
        gl.uniform4f(uk.glass, gs?.x ?? 0, gs?.y ?? 0, gs?.r ?? 1, gs?.alpha ?? 0);
        gl.uniform3f(uk.flags, df.mask ? 1 : 0, df.plate ? 1 : 0, df.over ? 1 : 0);
        gl.bindVertexArray(baseVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(null);
        gl.activeTexture(gl.TEXTURE0);
      }
      if (plan.layers.includes("log") && lf) {
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, logTex);
        if (lf.albedo !== logAlbedo) {
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
          upload(gl, lf.albedo);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          logAlbedo = lf.albedo;
        }
        gl.useProgram(logProgram);
        gl.uniform1i(ug.albedo, 1);
        gl.uniform2f(ug.viewport, width, height);
        gl.uniform1f(ug.flip, flip);
        const r = lf.rect;
        gl.uniform4f(ug.rect, r.x, r.y, r.w, r.h);
        gl.uniform4f(ug.pose, lf.dy, (lf.angle * Math.PI) / 180, lf.sx, lf.sy);
        gl.uniform3f(ug.shadow, lf.shadow.alpha, lf.shadow.scale, 0);
        const tl = lf.light.tint.map((v) => v * lf.light.level);
        gl.uniform4f(ug.tint, tl[0], tl[1], tl[2], lf.alpha);
        gl.uniform1f(ug.key, lf.light.key);
        setPost(ug.post);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(baseVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(null);
        gl.disable(gl.BLEND);
        gl.activeTexture(gl.TEXTURE0);
      }
      if (plan.layers.includes("reaper") && af) {
        gl.useProgram(reaperProgram);
        gl.uniform1i(ua.tex, 1);
        gl.uniform2f(ua.viewport, width, height);
        gl.uniform1f(ua.flip, flip);
        gl.uniform1f(ua.mood, af.mood);
        const { soul, flames } = af.lights;
        gl.uniform4f(ua.soul, soul.x, soul.y, soul.r, soul.strength);
        gl.uniform2f(ua.flames, flames.strength, flames.reach);
        gl.uniform1f(ua.body, af.body);
        gl.bindVertexArray(baseVao);
        gl.enable(gl.BLEND);
        const draw = (mode: number) => {
          gl.uniform1i(ua.mode, mode);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        };
        if (af.mood > 0) {
          gl.blendFunc(gl.DST_COLOR, gl.ZERO);
          draw(0);
          gl.blendFunc(gl.ONE, gl.ONE);
          draw(1);
        }
        if (soul.strength > 0 || flames.strength > 0) {
          gl.blendFunc(gl.DST_COLOR, gl.ONE);
          draw(2);
        }
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        // Same-size uploads go through texSubImage2D, so the full-size layers are not re-allocated each frame.
        const layer = (tex: WebGLTexture, src: OffscreenCanvas | null, mode: number) => {
          if (!src) return;
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          unpackPlain(gl);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
          const size = `${src.width}x${src.height}`;
          if (reaperSizes.get(tex) === size) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
          else {
            upload(gl, src);
            reaperSizes.set(tex, size);
          }
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          draw(mode);
        };
        if (af.oni && af.oni.ghost > 0) {
          const o = af.oni;
          // Only the oni's box runs the shader: out to the veil's spread corners, down to the bottom.
          // The side hair reaches about 2.5 head widths with the veil shut; the top strands 3.5 up.
          const reach = Math.max(2.9, VEIL_SHAPE.out + (VEIL_SHAPE.spread + 1) * o.veil + 0.6) * o.hw;
          const x0 = Math.max(0, Math.floor(o.x - reach));
          const x1 = Math.min(width, Math.ceil(o.x + reach));
          const y0 = Math.max(0, Math.floor(o.y - 3.7 * o.hw));
          const y1 = height;
          if (x1 > x0 && y1 > y0) {
            gl.useProgram(oniProgram);
            gl.uniform2f(uo.viewport, width, height);
            gl.uniform1f(uo.flip, flip);
            gl.uniform4f(uo.pose, o.x, o.y, o.hw, o.ghost);
            gl.uniform4f(uo.veil, o.veil, o.sway, (o.bottom - o.y) / o.hw, o.t);
            gl.uniform4f(uo.soul, soul.x, soul.y, o.held, o.glow);
            gl.uniform1f(uo.lite, o.lite ? 1 : 0);
            setPost(uo.post);
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(x0, flip > 0 ? height - y1 : y0, x1 - x0, y1 - y0);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.disable(gl.SCISSOR_TEST);
            gl.useProgram(reaperProgram);
          }
        }
        layer(reaperPropsTex, af.props, 4);
        if (af.body > 0) layer(reaperPersonTex, af.person, 3);
        layer(reaperFrontTex, af.front, 4);
        if (af.glow) {
          // Added as light; the frame's alpha stays.
          gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
          layer(reaperGlowTex, af.glow, 4);
        }
        gl.disable(gl.BLEND);
        gl.bindVertexArray(null);
        gl.activeTexture(gl.TEXTURE0);
      }
      if (plan.layers.includes("vortex") && vf) {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
        // Same-size uploads go through texSubImage2D, so the full-size layers are not re-allocated each frame.
        const bindAt = (unit: number, tex: WebGLTexture, src: OffscreenCanvas | null, fresh: boolean) => {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          if (!src || !fresh) return;
          const size = vortexSizes.get(tex);
          if (size && size[0] === src.width && size[1] === src.height) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
          else {
            upload(gl, src);
            vortexSizes.set(tex, [src.width, src.height]);
          }
        };
        const roomFresh = vf.room !== roomShown || vf.roomKey !== roomKey;
        bindAt(0, roomTex, vf.room, roomFresh);
        if (roomFresh) {
          roomShown = vf.room;
          roomKey = vf.roomKey;
        }
        bindAt(1, personTex, vf.person, true);
        bindAt(2, overTex, vf.over, true);
        gl.useProgram(vortexProgram);
        gl.uniform1i(uv.room, 0);
        gl.uniform1i(uv.person, 1);
        gl.uniform1i(uv.over, 2);
        gl.uniform2f(uv.viewport, width, height);
        gl.uniform1f(uv.flip, flip);
        gl.uniform2f(uv.pivot, vf.pivot.x, vf.pivot.y);
        const k = vf.params;
        gl.uniform4f(uv.roomA, k.roomR, k.roomTurn, k.roomAlpha, vf.plate);
        gl.uniform4f(uv.wave, k.waveK, k.wavePhase % (2 * Math.PI), k.waveTurn, k.waveLight);
        gl.uniform4f(uv.personA, k.personR, k.personTurn, k.pinch, k.shade);
        gl.uniform4f(uv.flags, k.ribbons, vf.room ? 1 : 0, vf.person ? 1 : 0, vf.over ? 1 : 0);
        gl.uniform3f(uv.core, k.core, vf.dotRadius, vf.tMs / 1000);
        setPost(uv.post);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.bindVertexArray(baseVao);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.bindVertexArray(null);
        gl.disable(gl.BLEND);
        gl.activeTexture(gl.TEXTURE0);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      }
      if (plan.layers.includes("fire") && fires) {
        gl.enable(gl.BLEND);
        if (light && light.intensity > 0) {
          gl.useProgram(lightProgram);
          gl.uniform4f(ul.light, light.x, light.y, light.radius, light.intensity);
          gl.uniform2f(ul.viewport, width, height);
          gl.uniform1f(ul.flip, flip);
          gl.blendFunc(gl.DST_COLOR, gl.ONE);
          gl.bindVertexArray(baseVao);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        gl.useProgram(fireProgram);
        gl.uniform2f(uf.viewport, width, height);
        gl.uniform1f(uf.flip, flip);
        gl.uniform1f(uf.time, fireTime);
        setPost(uf.post);
        gl.bindVertexArray(fireVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, fireInstances);
        gl.bufferData(gl.ARRAY_BUFFER, fireQueue.subarray(0, fires * FIRE_FLOATS), gl.STREAM_DRAW);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, fires);
        gl.bindVertexArray(null);
        gl.disable(gl.BLEND);
      }
      if (plan.layers.includes("bolt") && bolts) {
        gl.useProgram(boltProgram);
        gl.uniform2f(ub.viewport, width, height);
        gl.uniform1f(ub.flip, flip);
        gl.bindVertexArray(boltVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, boltInstances);
        gl.bufferData(gl.ARRAY_BUFFER, boltQueue.subarray(0, bolts * BOLT_FLOATS), gl.STREAM_DRAW);
        gl.enable(gl.BLEND);
        // Premultiplied over: the blade's alpha 0 makes it purely additive.
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, bolts);
        gl.bindVertexArray(null);
        gl.disable(gl.BLEND);
      }
      // The glow adds light only: an error turns the bloom off, the frame keeps its base and sprites.
      if (plan.layers.includes("bloom") && glow && bloomReady) {
        // A first-frame error from the base must still reach the check below, not be cleared here.
        if (!checked && gl.getError() !== gl.NO_ERROR) throw new Error("WebGL error on the first frame");
        if (!bloomChecked) gl.getError();
        drawBloom(glow, flip, width, height);
        if (!bloomChecked) {
          bloomChecked = true;
          if (gl.getError() !== gl.NO_ERROR) {
            bloomReady = false;
            bloomStatus = "bloom failed on the first frame, glow off";
          }
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, width, height);
        gl.activeTexture(gl.TEXTURE0);
      }
      if (plan.layers.includes("sprites") && count) {
        gl.bindTexture(gl.TEXTURE_2D, atlas);
        gl.useProgram(spriteProgram);
        gl.uniform1i(spriteAtlas, 0);
        gl.uniform2f(spriteViewport, width, height);
        gl.uniform1f(spriteFlip, flip);
        setPost(spritePost);
        gl.bindVertexArray(spriteVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, instances);
        gl.bufferData(gl.ARRAY_BUFFER, queue.subarray(0, count * CROW_FLOATS), gl.DYNAMIC_DRAW);
        gl.enable(gl.BLEND);
        // Sprites are premultiplied: plain alpha blending over the base.
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      }
      gl.bindVertexArray(null);
      if (!checked) {
        checked = true;
        const error = gl.getError();
        if (error !== gl.NO_ERROR) throw new Error(`WebGL error ${error} on the first frame`);
      }
      return true;
    },
    // RGBA rows of the last presented frame, top-down when it was presented with flipY.
    read(): Uint8Array<ArrayBuffer> {
      const pixels = new Uint8Array(canvas.width * canvas.height * 4);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
      gl.pixelStorei(gl.PACK_ROW_LENGTH, 0);
      gl.pixelStorei(gl.PACK_SKIP_ROWS, 0);
      gl.pixelStorei(gl.PACK_SKIP_PIXELS, 0);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    },
  };
}
