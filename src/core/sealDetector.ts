export type Point = { x: number; y: number };
export type Hand = { score: number; landmarks: Point[] };
export type HandFrame = { width: number; height: number; hands: Hand[] };

const WRIST = 0;
const MIDDLE_MCP = 9;
const TIPS = [8, 12, 16, 20];
const PIPS = [6, 10, 14, 18];
const MIN_SCORE = 0.3;
const MAX_WRIST_RATIO = 0.9;
const ENTER_TIP_RATIO = 0.35;
const EXIT_TIP_RATIO = 0.55;
const DROPOUT_GRACE_MS = 250;

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

const toPixels = (hand: Hand, width: number, height: number) =>
  hand.landmarks.map((p) => ({ x: p.x * width, y: p.y * height }));

const fingersExtended = (px: Point[]) =>
  TIPS.every((tip, i) => dist(px[tip], px[WRIST]) > dist(px[PIPS[i]], px[WRIST]));

const hasTwoHands = (frame: HandFrame) =>
  frame.hands.length === 2 && frame.hands.every((h) => h.score > MIN_SCORE);

export type SealMeasure = { wristRatio: number; tipRatio: number; extended: [boolean, boolean]; minScore: number };

export function measureSeal(frame: HandFrame): SealMeasure | null {
  if (frame.hands.length !== 2) return null;
  const [a, b] = frame.hands.map((h) => toPixels(h, frame.width, frame.height));
  const s = (dist(a[WRIST], a[MIDDLE_MCP]) + dist(b[WRIST], b[MIDDLE_MCP])) / 2;
  return {
    wristRatio: dist(a[WRIST], b[WRIST]) / s,
    tipRatio: TIPS.reduce((sum, tip) => sum + dist(a[tip], b[tip]), 0) / TIPS.length / s,
    extended: [fingersExtended(a), fingersExtended(b)],
    minScore: Math.min(frame.hands[0].score, frame.hands[1].score),
  };
}

export function evaluateSeal(frame: HandFrame, previous: boolean): boolean {
  if (!hasTwoHands(frame)) return false;
  const m = measureSeal(frame)!;
  if (m.wristRatio >= MAX_WRIST_RATIO) return false;
  if (!m.extended[0] || !m.extended[1]) return false;
  if (m.tipRatio < ENTER_TIP_RATIO) return true;
  if (m.tipRatio > EXIT_TIP_RATIO) return false;
  return previous;
}

export function createSealDetector() {
  let seal = false;
  let lastTwoHandsMs = -Infinity;
  return {
    update(frame: HandFrame, tMs: number): boolean {
      if (hasTwoHands(frame)) {
        lastTwoHandsMs = tMs;
        seal = evaluateSeal(frame, seal);
      } else if (tMs - lastTwoHandsMs > DROPOUT_GRACE_MS) {
        seal = false;
      }
      return seal;
    },
  };
}
