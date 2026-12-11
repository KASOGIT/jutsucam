export type CompositePlan = { output: "gl" | "2d"; layers: ("base" | "sprites")[]; flipY: boolean };

export function compositePlan(_: { gl: boolean; sprites: number; transport: "frame" | "buffer" }): CompositePlan {
  return { output: "2d", layers: [], flipY: false };
}
