import type { BackdropPlan } from "./background";

export type CompositePlan = { output: "gl" | "2d"; base: "scene" | "person"; layers: ("base" | "sprites")[]; flipY: boolean };

// Without GL the frame leaves from the 2D canvas as drawn, and sprites are off. With GL the 2D canvas
// is the base texture and sprites go on top; the buffer exit reads pixels bottom-up, so the scene is
// drawn upside down to make the rows arrive top-down.
// The person base: GL draws the camera over the picture through its matte instead of the 2D scene.
// Only when nothing was drawn after the backdrop (no overlay) and this frame's matte inputs are in.
export function compositePlan(input: { gl: boolean; matte: boolean; backdrop: BackdropPlan; overlay: boolean; sprites: number; transport: "frame" | "buffer" }): CompositePlan {
  const { gl, matte, backdrop, overlay, sprites, transport } = input;
  if (!gl) return { output: "2d", base: "scene", layers: ["base"], flipY: false };
  const base = matte && backdrop === "person" && !overlay ? "person" : "scene";
  return { output: "gl", base, layers: sprites > 0 ? ["base", "sprites"] : ["base"], flipY: transport === "buffer" };
}
