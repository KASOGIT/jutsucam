import { atlasCell, ATLAS_COLUMNS, crowFrontOutline, crowOutline, wingPose, type Point } from "../core/crowShape";
import type { CompositePlan } from "../core/compositePlan";
import { SMOKE_FRAME } from "../core/smoke";

// The GL compositor owns the final frame: the 2D canvas, which holds the whole scene, is uploaded as
// the base texture and the sprites are drawn over it on one WebGL2 OffscreenCanvas.
// Sprites are instanced quads. Per instance: x, y (px, y down), size (px), heading (rad, 0 = facing right), alpha, atlas cell
// (0-7 crow top-view flap frames, 8-11 crow front view, 12-13 feathers, 14 smoke), roll (rad, bank).
export const CROW_FLOATS = 7;
const CROW_FRAMES = 12;
const TOP_FRAMES = 8;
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
  k = vec2(k.x + 0.3 * sin(roll) * k.y, k.y * cos(roll));
  vec2 p = posSizeHeading.xy + mat2(c, s, -s, c) * (k * posSizeHeading.z);
  gl_Position = vec4(p.x / viewport.x * 2.0 - 1.0, (1.0 - p.y / viewport.y * 2.0) * flip, 0.0, 1.0);
  float cell = floor(alphaFrame.y + 0.5);
  vec2 colRow = vec2(mod(cell, ${ATLAS_COLUMNS}.0), floor(cell / ${ATLAS_COLUMNS}.0));
  uv = (colRow + corner + 0.5) / ${ATLAS_COLUMNS}.0;
  alpha = alphaFrame.x;
}`;

const FRAGMENT = `#version 300 es
precision mediump float;
uniform sampler2D atlas;
in vec2 uv;
in float alpha;
out vec4 color;
void main() {
  color = texture(atlas, uv) * alpha;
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

  const spriteVao = gl.createVertexArray();
  gl.bindVertexArray(spriteVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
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
  // WebGL errors do not throw: the first frame is checked once, so a refused upload falls back to 2D
  // instead of sending black frames.
  let checked = false;

  // Sprites queued during the frame; several effects may queue, `present` draws them all at once.
  let queue = new Float32Array(0);
  let queued = 0;

  return {
    canvas,
    get queued() {
      return queued;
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
    present(scene: OffscreenCanvas, plan: CompositePlan): boolean {
      const count = queued;
      queued = 0;
      if (gl.isContextLost()) return false;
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
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, base);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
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
      if (plan.layers.includes("sprites") && count) {
        gl.bindTexture(gl.TEXTURE_2D, atlas);
        gl.useProgram(spriteProgram);
        gl.uniform1i(spriteAtlas, 0);
        gl.uniform2f(spriteViewport, width, height);
        gl.uniform1f(spriteFlip, flip);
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
