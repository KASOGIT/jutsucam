// A procedural upright log, drawn once and scaled: bark with vertical grain, end grain with rings on top.
// Lit from the left for the 2D path; flat (the albedo) for the GL pass, which lights it by the room.
const BARK = "#5b3d22";
const BARK_LIGHT = "#7a5532";
const BARK_DARK = "#3a2614";
const GRAIN = "#d2ab72";
const RING = "#a27a47";
const EDGE = "#2e1e10";

// Fixed seed, so a rebuilt sprite looks the same.
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function drawLog(g: OffscreenCanvasRenderingContext2D, w: number, h: number, lit: boolean) {
  const rand = seeded(7);
  const cx = w / 2;
  const rx = w / 2 - 1;
  const ry = Math.max(2, w * 0.18);
  const top = ry + 1;
  const bottom = h - ry - 1;
  g.clearRect(0, 0, w, h);
  // Body: a cylinder.
  if (lit) {
    const shade = g.createLinearGradient(0, 0, w, 0);
    shade.addColorStop(0, BARK_DARK);
    shade.addColorStop(0.3, BARK_LIGHT);
    shade.addColorStop(0.7, BARK);
    shade.addColorStop(1, BARK_DARK);
    g.fillStyle = shade;
  } else g.fillStyle = BARK_LIGHT;
  g.beginPath();
  g.moveTo(cx - rx, top);
  g.lineTo(cx - rx, bottom);
  g.ellipse(cx, bottom, rx, ry, 0, Math.PI, 0, true);
  g.lineTo(cx + rx, top);
  g.closePath();
  g.fill();
  // Bark grain: wavy vertical cracks.
  g.strokeStyle = BARK_DARK;
  g.lineCap = "round";
  for (let i = 0; i < 9; i++) {
    const x = cx - rx * 0.85 + rand() * rx * 1.7;
    g.lineWidth = Math.max(1, w * (0.01 + 0.02 * rand()));
    g.beginPath();
    const y0 = top + rand() * (bottom - top) * 0.3;
    const y1 = bottom - rand() * (bottom - top) * 0.3;
    g.moveTo(x, y0);
    for (let y = y0; y < y1; y += h * 0.08) g.lineTo(x + (rand() - 0.5) * w * 0.04, y);
    g.lineTo(x, y1);
    g.stroke();
  }
  // A knot.
  g.fillStyle = BARK_DARK;
  g.beginPath();
  g.ellipse(cx + rx * 0.3, top + (bottom - top) * 0.55, w * 0.06, w * 0.09, 0, 0, Math.PI * 2);
  g.fill();
  // End grain with rings.
  g.fillStyle = GRAIN;
  g.beginPath();
  g.ellipse(cx, top, rx, ry, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = RING;
  g.lineWidth = Math.max(1, w * 0.012);
  for (const f of [0.2, 0.45, 0.7]) {
    g.beginPath();
    g.ellipse(cx, top, rx * f, ry * f, 0, 0, Math.PI * 2);
    g.stroke();
  }
  g.strokeStyle = EDGE;
  g.lineWidth = Math.max(1, w * 0.02);
  g.beginPath();
  g.ellipse(cx, top, rx, ry, 0, 0, Math.PI * 2);
  g.stroke();
}
