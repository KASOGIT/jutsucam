import { atlasCell, ATLAS_COLUMNS, crowFrontOutline, crowOutline, wingPose, type Point } from "../core/crowShape";
import { SMOKE_FRAME } from "../core/smoke";

// Instanced crow sprites on a WebGL2 OffscreenCanvas, composited by the caller onto the 2D canvas.
// Per instance: x, y (px, y down), size (px), heading (rad, 0 = facing right), alpha, atlas cell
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
  gl_Position = vec4(p.x / viewport.x * 2.0 - 1.0, 1.0 - p.y / viewport.y * 2.0, 0.0, 1.0);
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

export function createCrowRenderer(onLost: () => void) {
  const canvas = new OffscreenCanvas(1, 1);
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, alpha: true, antialias: false });
  if (!gl) return null;
  canvas.addEventListener("webglcontextlost", onLost);

  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "link");
  gl.useProgram(program);
  const viewport = gl.getUniformLocation(program, "viewport");

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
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

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawAtlas());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, MAX_MIP);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.enable(gl.BLEND);
  // Sprites are premultiplied: plain alpha blending over a transparent canvas.
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  return {
    // Draws `count` crows from `data` (CROW_FLOATS each) and returns the canvas to composite.
    render(data: Float32Array, count: number, width: number, height: number): OffscreenCanvas {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(viewport, width, height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * CROW_FLOATS), gl.DYNAMIC_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      return canvas;
    },
  };
}
