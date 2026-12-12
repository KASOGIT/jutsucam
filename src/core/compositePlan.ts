import type { BackdropPlan } from "./background";

export type CompositePlan = { output: "gl" | "2d"; base: "scene" | "person"; layers: ("base" | "clones" | "reveal" | "holo" | "dust" | "log" | "reaper" | "vortex" | "fire" | "bolt" | "bloom" | "sprites")[]; flipY: boolean };

// Without GL the frame leaves from the 2D canvas as drawn, and sprites are off. With GL the 2D canvas
// is the base texture and sprites go on top; the buffer exit reads pixels bottom-up, so the scene is
// drawn upside down to make the rows arrive top-down.
// The person base: GL draws the camera over the picture through its matte instead of the 2D scene.
// Only when nothing was drawn after the backdrop (no overlay) and this frame's matte inputs are in.
// The clones go right on either base (they redraw the live person over themselves). The crow reveal, the hologram, the dust cube, the substitution log and the vortex warp sit right on the base; the first three read the scene, the log blends over either base, so does the reaper night until its oni shows. GL fire sits on the base, under the glow and the sprites.
// The bloom of this frame's glow sources sits under the sprites, which hide it as they hide 2D glows.
export function compositePlan(input: { gl: boolean; matte: boolean; backdrop: BackdropPlan; overlay: boolean; sprites: number; transport: "frame" | "buffer"; emissive: boolean; fire: number; vortex: boolean; bolt: number; reveal: boolean; holo: boolean; dust: boolean; log: boolean; reaper: "off" | "night" | "oni"; clones: boolean }): CompositePlan {
  const { gl, matte, backdrop, overlay, sprites, transport, emissive, fire, vortex, bolt, reveal, holo, dust, log, reaper, clones } = input;
  if (!gl) return { output: "2d", base: "scene", layers: ["base"], flipY: false };
  const base = matte && backdrop === "person" && !overlay && !reveal && !holo && !dust && reaper !== "oni" ? "person" : "scene";
  const layers: CompositePlan["layers"] = ["base"];
  if (clones) layers.push("clones");
  if (reveal) layers.push("reveal");
  if (holo) layers.push("holo");
  if (dust) layers.push("dust");
  if (log) layers.push("log");
  if (reaper !== "off") layers.push("reaper");
  if (vortex) layers.push("vortex");
  if (fire > 0) layers.push("fire");
  if (bolt > 0) layers.push("bolt");
  if (emissive) layers.push("bloom");
  if (sprites > 0) layers.push("sprites");
  return { output: "gl", base, layers, flipY: transport === "buffer" };
}
