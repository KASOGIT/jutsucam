import { describe, expect, it } from "vitest";
import { createFrameRelay } from "../src/core/frameRelay";

// Distinct timeouts so a relay that swaps them fails.
const relay = () => createFrameRelay({ engineTimeoutMs: 500, inFlightTimeoutMs: 300 });

describe("frameRelay", () => {
  it("sends the first raw frame and shows it raw while waiting", () => {
    expect(relay().onRaw(0)).toEqual({ send: true, output: "raw" });
  });

  it("does not send while a frame is in flight", () => {
    const r = relay();
    r.onRaw(0);
    expect(r.onRaw(33)).toEqual({ send: false, output: "raw" });
  });

  it("shows a fresh processed frame once and sends the next raw frame", () => {
    const r = relay();
    r.onRaw(0);
    expect(r.onProcessed(0, 50)).toBe(true);
    expect(r.onRaw(66)).toEqual({ send: true, output: "processed" });
    expect(r.onRaw(100)).toEqual({ send: false, output: "repeat" });
  });

  it("repeats the last processed frame until 500 ms without a new one, then shows raw", () => {
    const r = relay();
    r.onRaw(0);
    r.onProcessed(0, 50);
    r.onRaw(66);
    expect(r.onRaw(100).output).toBe("repeat");
    expect(r.onRaw(549).output).toBe("repeat");
    expect(r.onRaw(550).output).toBe("raw");
  });

  it("resends when the in-flight frame got no answer for 300 ms", () => {
    const r = relay();
    r.onRaw(0);
    expect(r.onRaw(299).send).toBe(false);
    expect(r.onRaw(300).send).toBe(true);
    expect(r.onRaw(333).send).toBe(false);
  });

  it("drops a late reply to a superseded frame and keeps waiting for the latest one", () => {
    const r = relay();
    r.onRaw(0);
    r.onRaw(300);
    expect(r.onProcessed(0, 320)).toBe(false);
    expect(r.onRaw(333)).toEqual({ send: false, output: "raw" });
    expect(r.onProcessed(300, 340)).toBe(true);
    expect(r.onRaw(366)).toEqual({ send: true, output: "processed" });
  });

  it("drops a reply to a frame it never sent", () => {
    const r = relay();
    r.onRaw(0);
    expect(r.onProcessed(42, 50)).toBe(false);
    expect(r.onRaw(66).output).toBe("raw");
  });

  it("returns to processed frames when the engine resumes after a raw fallback", () => {
    const r = relay();
    r.onRaw(0);
    r.onProcessed(0, 50);
    r.onRaw(66);
    expect(r.onRaw(600).output).toBe("raw");
    r.onProcessed(600, 650);
    expect(r.onRaw(660).output).toBe("processed");
  });

  it("stops sending and shows raw for good after a failure", () => {
    const r = relay();
    r.onRaw(0);
    r.onProcessed(0, 10);
    r.fail();
    expect(r.onRaw(20)).toEqual({ send: false, output: "raw" });
    expect(r.onProcessed(20, 30)).toBe(false);
    expect(r.onRaw(40)).toEqual({ send: false, output: "raw" });
  });
});
