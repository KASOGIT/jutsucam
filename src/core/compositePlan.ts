export type CompositePlan = { output: "gl" | "2d"; layers: ("base" | "sprites")[]; flipY: boolean };

// Without GL the frame leaves from the 2D canvas as drawn, and sprites are off. With GL the 2D canvas
// is the base texture and sprites go on top; the buffer exit reads pixels bottom-up, so the scene is
// drawn upside down to make the rows arrive top-down.
export function compositePlan({ gl, sprites, transport }: { gl: boolean; sprites: number; transport: "frame" | "buffer" }): CompositePlan {
  if (!gl) return { output: "2d", layers: ["base"], flipY: false };
  return { output: "gl", layers: sprites > 0 ? ["base", "sprites"] : ["base"], flipY: transport === "buffer" };
}
