import { describe, expect, it } from "vitest";
import { createLogger } from "../src/core/logger";

function sink() {
  const lines: string[] = [];
  const at = (level: string) => (...args: unknown[]) => void lines.push(`${level} ${args.map(String).join(" ")}`);
  return { lines, console: { info: at("info"), warn: at("warn"), error: at("error") } };
}

describe("createLogger", () => {
  it("prints only errors until the setting is known", () => {
    const s = sink();
    const log = createLogger("[jutsucam]", s.console);
    log.info("processed 30 fps");
    log.warn("audio context suspended");
    log.error("engine failed", "boom");
    expect(s.lines).toEqual(["error [jutsucam] engine failed boom"]);
  });

  it("holds the lines logged before the setting is known, prints them in order if it is on, drops them if off", () => {
    const on = sink();
    const a = createLogger("[jutsucam]", on.console);
    a.info("wasm in page: allowed");
    a.warn("mic mix failed");
    a.setEnabled(true);
    expect(on.lines).toEqual(["info [jutsucam] wasm in page: allowed", "warn [jutsucam] mic mix failed"]);
    a.setEnabled(false);
    a.setEnabled(true);
    expect(on.lines).toHaveLength(2);

    const off = sink();
    const b = createLogger("[jutsucam]", off.console);
    b.info("wasm in page: allowed");
    b.setEnabled(false);
    b.setEnabled(true);
    expect(off.lines).toEqual([]);
  });

  it("holds at most the first 50 early lines", () => {
    const s = sink();
    const log = createLogger("[jutsucam]", s.console);
    for (let i = 0; i < 60; i++) log.info(`line ${i}`);
    log.setEnabled(true);
    expect(s.lines).toHaveLength(50);
    expect(s.lines[49]).toBe("info [jutsucam] line 49");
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
