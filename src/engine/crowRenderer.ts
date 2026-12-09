// Instanced crow sprites on a WebGL2 OffscreenCanvas, composited by the caller onto the 2D canvas.
// Per instance: x, y (px, y down), size (px), heading (rad, 0 = facing right), alpha, atlas cell
// (0-3 crow flap frames, 4-5 feathers, 6 smoke).
export const CROW_FLOATS = 6;
const CROW_FRAMES = 4;
const FRAMES = CROW_FRAMES + 3;
const CELL = 64;

const VERTEX = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 posSizeHeading;
layout(location = 2) in vec2 alphaFrame;
uniform vec2 viewport;
out vec2 uv;
out float alpha;
void main() {
  float c = cos(posSizeHeading.w), s = sin(posSizeHeading.w);
  // A crow heading left is mirrored, not turned upside down: its back stays up. A tumbling feather
  // is not, or it would flip each half turn.
  vec2 k = c < 0.0 && alphaFrame.y < ${CROW_FRAMES}.0 - 0.5 ? vec2(corner.x, -corner.y) : corner;
  vec2 p = posSizeHeading.xy + mat2(c, s, -s, c) * (k * posSizeHeading.z);
  gl_Position = vec4(p.x / viewport.x * 2.0 - 1.0, 1.0 - p.y / viewport.y * 2.0, 0.0, 1.0);
  uv = vec2((corner.x + 0.5 + floor(alphaFrame.y)) / ${FRAMES}.0, corner.y + 0.5);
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

// Four wing positions of a black crow facing right, seen from slightly above, drawn once:
// wings up, level, down, then level again on the way back up.
function drawAtlas(): OffscreenCanvas {
  const atlas = new OffscreenCanvas(CELL * FRAMES, CELL);
  const g = atlas.getContext("2d")!;
  g.fillStyle = "#050505";
  // Per frame: how far the near wing (drawn above the body) and the far wing reach, and their sweep back.
  const wings = [
    { near: 1, far: 0.55, sweep: 4 },
    { near: 0.7, far: 0.7, sweep: 0 },
    { near: 0.35, far: 1, sweep: -4 },
    { near: 0.6, far: 0.6, sweep: 2 },
  ];
  wings.forEach(({ near, far, sweep }, f) => {
    g.save();
    g.translate(f * CELL + CELL / 2, CELL / 2);
    g.beginPath();
    g.ellipse(0, 0, 15, 6, 0, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.arc(14, -3, 5, 0, Math.PI * 2);
    g.fill();
    g.beginPath();
    g.moveTo(18, -4);
    g.lineTo(26, -1);
    g.lineTo(18, 0);
    g.fill();
    g.beginPath();
    g.moveTo(-14, -2);
    g.lineTo(-26, -7);
    g.lineTo(-26, 5);
    g.lineTo(-14, 2);
    g.fill();
    for (const [side, reach] of [[-1, near], [1, far]] as const) {
      g.beginPath();
      g.moveTo(-6, 0);
      g.quadraticCurveTo(-4 - sweep, side * 26 * reach, 2 - sweep * 2, side * 28 * reach);
      g.quadraticCurveTo(6, side * 10 * reach, 6, 0);
      g.fill();
    }
    g.restore();
  });
  // Two black feathers lying along x: a straight one and a curled one, quill to the left.
  [0, 0.25].forEach((curl, i) => {
    g.save();
    g.translate((CROW_FRAMES + i) * CELL + CELL / 2, CELL / 2);
    g.beginPath();
    g.moveTo(-26, 0);
    g.quadraticCurveTo(-4, -11 - curl * 20, 26, -curl * 24);
    g.quadraticCurveTo(-2, 9 - curl * 10, -26, 0);
    g.fill();
    g.strokeStyle = "#1a1a1a";
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(-30, 1);
    g.quadraticCurveTo(0, -2 - curl * 12, 26, -curl * 24);
    g.stroke();
    g.restore();
  });
  // A soft grey-white smoke ball, denser in the middle.
  const cx = (CROW_FRAMES + 2) * CELL + CELL / 2;
  const smoke = g.createRadialGradient(cx, CELL / 2, 0, cx, CELL / 2, CELL / 2);
  smoke.addColorStop(0, "rgba(235, 235, 235, 0.9)");
  smoke.addColorStop(0.5, "rgba(210, 210, 210, 0.5)");
  smoke.addColorStop(1, "rgba(200, 200, 200, 0)");
  g.fillStyle = smoke;
  g.fillRect(cx - CELL / 2, 0, CELL, CELL);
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

  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, drawAtlas());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.enable(gl.BLEND);
  // Sprites are premultiplied black: plain alpha blending over a transparent canvas.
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
