import type { BackdropPlan } from "./background";

export type CompositePlan = { output: "gl" | "2d"; base: "scene" | "person"; layers: ("base" | "sprites")[]; flipY: boolean };

export function compositePlan({ gl, sprites, transport }: { gl: boolean; matte: boolean; backdrop: BackdropPlan; overlay: boolean; sprites: number; transport: "frame" | "buffer" }): CompositePlan {
  if (!gl) return { output: "2d", base: "scene", layers: ["base"], flipY: false };
  return { output: "gl", base: "scene", layers: sprites > 0 ? ["base", "sprites"] : ["base"], flipY: transport === "buffer" };
}
