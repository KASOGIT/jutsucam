import { describe, expect, it } from "vitest";
import { createFrameRelay } from "../src/core/frameRelay";

const relay = () => createFrameRelay({ engineTimeoutMs: 500, inFlightTimeoutMs: 500 });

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
    r.onProcessed(50);
    expect(r.onRaw(66)).toEqual({ send: true, output: "processed" });
  });

  it("repeats the last processed frame until 500 ms without a new one, then shows raw", () => {
    const r = relay();
    r.onRaw(0);
    r.onProcessed(50);
    r.onRaw(66);
    expect(r.onRaw(100).output).toBe("repeat");
    expect(r.onRaw(549).output).toBe("repeat");
    expect(r.onRaw(550).output).toBe("raw");
  });

  it("shows two processed frames that arrived between raw frames once, then repeats", () => {
    const r = relay();
    r.onRaw(0);
    r.onProcessed(10);
    r.onProcessed(20);
    expect(r.onRaw(33).output).toBe("processed");
    expect(r.onRaw(66).output).toBe("repeat");
  });

  it("resends when the in-flight frame got no answer for 500 ms", () => {
    const r = relay();
    r.onRaw(0);
    expect(r.onRaw(499).send).toBe(false);
    expect(r.onRaw(500).send).toBe(true);
    expect(r.onRaw(533).send).toBe(false);
  });

  it("returns to processed frames when the engine resumes after a raw fallback", () => {
    const r = relay();
    r.onRaw(0);
    r.onProcessed(50);
    r.onRaw(600);
    r.onProcessed(650);
    expect(r.onRaw(660).output).toBe("processed");
  });

  it("stops sending and shows raw for good after a failure", () => {
    const r = relay();
    r.onRaw(0);
    r.onProcessed(10);
    r.fail();
    expect(r.onRaw(20)).toEqual({ send: false, output: "raw" });
    r.onProcessed(30);
    expect(r.onRaw(40)).toEqual({ send: false, output: "raw" });
  });
});
