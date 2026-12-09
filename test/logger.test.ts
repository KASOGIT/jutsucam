import { describe, expect, it } from "vitest";
import { createLogger } from "../src/core/logger";

function sink() {
  const lines: string[] = [];
  const at = (level: string) => (...args: unknown[]) => void lines.push(`${level} ${args.map(String).join(" ")}`);
  return { lines, console: { info: at("info"), warn: at("warn"), error: at("error") } };
}

describe("createLogger", () => {
  it("prints nothing but errors while console logs are off, which is the start state", () => {
    const s = sink();
    const log = createLogger("[jutsucam]", s.console);
    log.info("processed 30 fps");
    log.warn("audio context suspended");
    log.error("engine failed", "boom");
    expect(s.lines).toEqual(["error [jutsucam] engine failed boom"]);
  });

  it("prints info and warnings with the prefix once turned on, and stops again when turned off", () => {
    const s = sink();
    const log = createLogger("[jutsucam]", s.console);
    log.setEnabled(true);
    log.info("mic mix on");
    log.warn("insertable streams unavailable", 1);
    log.setEnabled(false);
    log.info("dropped");
    expect(s.lines).toEqual(["info [jutsucam] mic mix on", "warn [jutsucam] insertable streams unavailable 1"]);
  });
});
