import type { Point } from "./blade";
import type { JutsuId } from "./settings";
import type { VanishState } from "./vanishStateMachine";

export type RecordedJutsu = JutsuId;
export type Sample = { hands: Point[][]; aspect: number };
// A gesture is a combination of up to MAX_STEPS poses made in order; each step keeps the frames recorded for it.
export type Recordings = Partial<Record<RecordedJutsu, Sample[][]>>;
export const MAX_STEPS = 3;
export type RecordStep = { done: false } | { done: true; samples: Sample[] } | { done: true; error: string };

const POINTS = 21;
const PALM = [0, 5, 9, 13, 17];
const RECORDED: RecordedJutsu[] = ["crowVanish", "shadowClones", "lightningBlade", "substitution", "fireball", "hologram", "dustCube", "vortexVanish", "reaperSeal"];

// A pose as 42 values per hand: x scaled by the frame aspect (so the shape is the one in pixels),
// centred on the mean palm centre of the hands and scaled by the mean wrist to landmark 9 distance.
// No handedness invariance; rotation is aligned in poseDistance, up to 30 degrees.
export function normalizePose(hands: Point[][], aspect: number): Float32Array | null {
  if (hands.length === 0) return null;
  const px = hands.map((hand) => hand.map((p) => ({ x: p.x * aspect, y: p.y })));
  let cx = 0;
  let cy = 0;
  let scale = 0;
  for (const hand of px) {
    for (const i of PALM) {
      cx += hand[i].x / (PALM.length * px.length);
      cy += hand[i].y / (PALM.length * px.length);
    }
    scale += Math.hypot(hand[9].x - hand[0].x, hand[9].y - hand[0].y) / px.length;
  }
  const out = new Float32Array(px.length * POINTS * 2);
  px.forEach((hand, h) =>
    hand.forEach((p, i) => {
      out[(h * POINTS + i) * 2] = (p.x - cx) / scale;
      out[(h * POINTS + i) * 2 + 1] = (p.y - cy) / scale;
    }),
  );
  return out;
}

const MAX_TILT = Math.PI / 6;

// RMS distance after turning b by the rotation that best fits it onto a (least squares, both poses are
// centred), clamped to 30 degrees either way: a leaning body still matches, a pose turned further does not.
function rms(a: Float32Array, b: Float32Array, bOffset: (i: number) => number): number {
  let dot = 0;
  let cross = 0;
  for (let i = 0; i < a.length; i += 2) {
    const j = bOffset(i);
    dot += b[j] * a[i] + b[j + 1] * a[i + 1];
    cross += b[j] * a[i + 1] - b[j + 1] * a[i];
  }
  const angle = Math.max(-MAX_TILT, Math.min(MAX_TILT, Math.atan2(cross, dot)));
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  let sum = 0;
  for (let i = 0; i < a.length; i += 2) {
    const j = bOffset(i);
    const x = b[j] * cos - b[j + 1] * sin;
    const y = b[j] * sin + b[j + 1] * cos;
    sum += (a[i] - x) ** 2 + (a[i + 1] - y) ** 2;
  }
  return Math.sqrt(sum / (a.length / 2));
}

// RMS point distance between two normalised poses, tilt aligned; for two hands, the smaller over both hand orders.
export function poseDistance(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return Infinity;
  const same = rms(a, b, (i) => i);
  if (a.length === POINTS * 2) return same;
  const half = POINTS * 2;
  return Math.min(same, rms(a, b, (i) => (i + half) % a.length));
}

// Collects the frames with hands for durationMs from the first push, then keeps the majority hand
// count (two hands on a tie): fewer than minSamples kept is "no hands seen".
export function createRecorder(durationMs: number, minSamples: number) {
  let startMs: number | null = null;
  const seen: Sample[] = [];
  return {
    push(sample: Sample, tMs: number): RecordStep {
      startMs ??= tMs;
      if (tMs - startMs < durationMs) {
        if (sample.hands.length > 0) seen.push(sample);
        return { done: false };
      }
      const ones = seen.filter((x) => x.hands.length === 1);
      const twos = seen.filter((x) => x.hands.length === 2);
      const kept = ones.length > twos.length ? ones : twos;
      return kept.length >= minSamples ? { done: true, samples: kept } : { done: true, error: "no hands seen" };
    },
  };
}

const isPoint = (p: unknown): p is Point => typeof p === "object" && p !== null && Number.isFinite((p as Point).x) && Number.isFinite((p as Point).y);
const isHand = (h: unknown): h is Point[] => Array.isArray(h) && h.length === POINTS && h.every(isPoint);
const isSample = (s: unknown): s is Sample => {
  if (typeof s !== "object" || s === null) return false;
  const { hands, aspect } = s as Sample;
  return Array.isArray(hands) && (hands.length === 1 || hands.length === 2) && hands.every(isHand) && Number.isFinite(aspect) && aspect > 0;
};

// Recordings read back from storage: unknown jutsus, malformed samples and empty steps are dropped, and
// steps past MAX_STEPS. A gesture stored before combinations (a flat list of samples) is one step.
export function readRecordings(raw: unknown): Recordings {
  const out: Recordings = {};
  if (typeof raw !== "object" || raw === null) return out;
  for (const jutsu of RECORDED) {
    const list = (raw as Record<string, unknown>)[jutsu];
    if (!Array.isArray(list)) continue;
    const stored = list.some(Array.isArray) ? list : [list];
    const steps = stored
      .filter(Array.isArray)
      .map((step) => step.filter(isSample))
      .filter((step) => step.length > 0)
      .slice(0, MAX_STEPS);
    if (steps.length > 0) out[jutsu] = steps;
  }
  return out;
}

export function isRecordedJutsu(jutsu: unknown): jutsu is RecordedJutsu {
  return RECORDED.includes(jutsu as RecordedJutsu);
}

// The recordings once the step at `index` is recorded: the first one starts the combination over, an added
// one goes at its end (first if the gesture was deleted meanwhile). The index is set when the recording
// starts, so two call tabs recording the same step store it once.
export function withStep(recordings: Recordings, jutsu: RecordedJutsu, samples: Sample[], index: number): Recordings {
  return { ...recordings, [jutsu]: [...(recordings[jutsu] ?? []).slice(0, index), samples] };
}

// Whether most of the frames of a step match the step before it at `enter` or closer: holding that one pose
// would make both steps.
export function samePose(step: Sample[], previous: Sample[], enter: number): boolean {
  const poses = previous.map((x) => normalizePose(x.hands, x.aspect)!);
  const matching = step.filter((x) => {
    const pose = normalizePose(x.hands, x.aspect)!;
    return poses.some((p) => poseDistance(pose, p) <= enter);
  });
  return matching.length > step.length / 2;
}

// Why a step cannot be added to that jutsu's gesture now, or null when it can.
export function addStepError(recordings: Recordings, jutsu: RecordedJutsu): string | null {
  const steps = recordings[jutsu]?.length ?? 0;
  if (steps === 0) return "record the first gesture first";
  return steps >= MAX_STEPS ? `a combination has at most ${MAX_STEPS} steps` : null;
}

// The recordings without that jutsu's gesture; the ones given are left as they are.
export function withoutGesture(recordings: Recordings, jutsu: RecordedJutsu): Recordings {
  const { [jutsu]: _deleted, ...rest } = recordings;
  return rest;
}

// The live hand count over the last windowMs: longestOff gives the longest stretch (ms) where it was not
// `count`, so the gesture grace can be set above the tracker's dropouts on a held pose.
export function createCountHistory(windowMs: number) {
  let samples: { count: number; t: number }[] = [];
  return {
    push(count: number, tMs: number) {
      samples.push({ count, t: tMs });
      samples = samples.filter((s) => s.t >= tMs - windowMs);
    },
    longestOff(count: number, tMs: number): number {
      const from = tMs - windowMs;
      let best = 0;
      let start: number | null = null;
      for (const s of samples) {
        if (s.t < from) continue;
        if (s.count !== count) start ??= s.t;
        else if (start !== null) {
          best = Math.max(best, s.t - start);
          start = null;
        }
      }
      return start === null ? best : Math.max(best, tMs - start);
    },
  };
}

// The recorded gesture being made. `distances` gives, per jutsu, the live distance to each of its steps.
// A combination's steps are made in order: a step counts at `enter` or closer, and the next one must
// come within stepGapMs of the last frame the previous one held (`hold`). Its last step then enters it like a
// one-step gesture: at `enter` or closer the one with the most steps wins, then the closest. It holds up to
// `hold`, and survives misses or frames where the model did not run (null) for graceMs after its last hold.
// Once entered, the whole combination is needed again.
export function createGestureDetector(cfg: { enter: number; hold: number; graceMs: number; stepGapMs: number }) {
  let held: RecordedJutsu | null = null;
  let lastMs = -Infinity;
  const progress = new Map<RecordedJutsu, { done: number; lastMs: number }>();

  // Moves a combination forward; true once only its last step is left.
  function advance(jutsu: RecordedJutsu, d: number[], tMs: number): boolean {
    const last = d.length - 1;
    if (last === 0) return true;
    const p = progress.get(jutsu) ?? { done: 0, lastMs: -Infinity };
    if (p.done > 0 && d[p.done - 1] <= cfg.hold) p.lastMs = tMs;
    if (p.done > 0 && tMs - p.lastMs > cfg.stepGapMs) p.done = 0;
    if (p.done < last && d[p.done] <= cfg.enter) {
      p.done += 1;
      p.lastMs = tMs;
    } else if (p.done > 0 && p.done < last && d[0] <= cfg.enter) {
      p.done = 1;
      p.lastMs = tMs;
    }
    progress.set(jutsu, p);
    return p.done === last;
  }

  return {
    update(distances: Partial<Record<RecordedJutsu, number[]>> | null, tMs: number): RecordedJutsu | null {
      if (held && distances && (distances[held]?.at(-1) ?? Infinity) <= cfg.hold) lastMs = tMs;
      if (held && tMs - lastMs > cfg.graceMs) held = null;
      if (!distances) return held;
      const ready: { jutsu: RecordedJutsu; steps: number; distance: number }[] = [];
      for (const [jutsu, d] of Object.entries(distances) as [RecordedJutsu, number[]][]) {
        // Checked before advancing: the frame that completes a step is not also the last step.
        const wasReady = d.length === 1 || progress.get(jutsu)?.done === d.length - 1;
        const isReady = advance(jutsu, d, tMs);
        const distance = d[d.length - 1];
        if (wasReady && isReady && distance <= cfg.enter) ready.push({ jutsu, steps: d.length, distance });
      }
      if (!held && ready.length > 0) {
        // The steps made before tell a combination from a one-step gesture that is its last pose.
        held = ready.reduce((a, b) => (b.steps > a.steps || (b.steps === a.steps && b.distance < a.distance) ? b : a)).jutsu;
        lastMs = tMs;
        progress.delete(held);
      }
      return held;
    },
  };
}

// In IDLE the gesture picks the jutsu (a recorded gesture beats the seal, which starts crow vanish). While it
// charges only what started it counts: the next step of a combination must not complete the charge its first
// step began for another jutsu. Once the effect runs any gesture or the seal counts, so any of them ends it.
// Once crow vanish has its own recorded gesture the seal is replaced and ignored.
export function pickSeal(state: VanishState, latched: JutsuId, seal: boolean, gesture: RecordedJutsu | null, sealReplaced: boolean): { candidate: JutsuId | null; sealed: boolean } {
  const tiger = seal && !sealReplaced;
  if (state === "CHARGING") return { candidate: null, sealed: gesture === latched || (tiger && latched === "crowVanish") };
  if (state !== "IDLE") return { candidate: null, sealed: tiger || gesture !== null };
  const candidate = gesture ?? (tiger ? "crowVanish" : null);
  return { candidate, sealed: candidate !== null };
}
