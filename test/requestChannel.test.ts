import { describe, expect, it } from "vitest";
import { readRequest, replyFor } from "../src/engine/requestChannel";

describe("readRequest", () => {
  it.each([
    [{ id: "a1", type: "jutsucam-plate-status" }],
    [{ id: "a1", type: "jutsucam-plate-capture" }],
    [{ id: "a1", type: "jutsucam-gesture-status" }],
  ])("accepts %j", (raw) => {
    expect(readRequest(raw)).toEqual(raw);
  });

  it("keeps the jutsu and delay of a record request", () => {
    expect(readRequest({ id: "r7", type: "jutsucam-gesture-record", jutsu: "fireball", delayMs: 3000 })).toEqual({
      id: "r7",
      type: "jutsucam-gesture-record",
      jutsu: "fireball",
      delayMs: 3000,
    });
  });

  it("keeps the jutsu of a delete request", () => {
    expect(readRequest({ id: "d3", type: "jutsucam-gesture-delete", jutsu: "fireball" })).toEqual({
      id: "d3",
      type: "jutsucam-gesture-delete",
      jutsu: "fireball",
    });
  });

  it("keeps the jutsu and delay of an add-step request", () => {
    expect(readRequest({ id: "s4", type: "jutsucam-gesture-add-step", jutsu: "fireball", delayMs: 3000 })).toEqual({
      id: "s4",
      type: "jutsucam-gesture-add-step",
      jutsu: "fireball",
      delayMs: 3000,
    });
  });

  it("accepts a zero delay", () => {
    expect(readRequest({ id: "r7", type: "jutsucam-gesture-record", jutsu: "hologram", delayMs: 0 })?.delayMs).toBe(0);
  });

  it("drops fields that are not part of a request", () => {
    expect(readRequest({ id: "a1", type: "jutsucam-plate-status", extra: 1 })).toEqual({ id: "a1", type: "jutsucam-plate-status" });
  });

  it.each([
    [undefined],
    [null],
    ["jutsucam-plate-status"],
    [{}],
    [{ id: "a1" }],
    [{ type: "jutsucam-plate-status" }],
    [{ id: "", type: "jutsucam-plate-status" }],
    [{ id: 1, type: "jutsucam-plate-status" }],
    [{ id: "a1", type: "jutsucam-connect" }],
    [{ id: "a1", type: "jutsucam-gesture-record", jutsu: 3 }],
    [{ id: "a1", type: "jutsucam-gesture-record", jutsu: "fireball", delayMs: -1 }],
    [{ id: "a1", type: "jutsucam-gesture-record", jutsu: "fireball", delayMs: "3000" }],
    [{ id: "a1", type: "jutsucam-gesture-record", jutsu: "fireball", delayMs: Number.NaN }],
  ])("rejects %j", (raw) => {
    expect(readRequest(raw)).toBeNull();
  });
});

describe("replyFor", () => {
  it("returns the reply stored for this request", () => {
    expect(replyFor({ id: "r7", reply: { has: true } }, "r7")).toEqual({ has: true });
  });

  it.each([
    ["another request's reply", { id: "r6", reply: { has: true } }],
    ["no stored reply", undefined],
    ["a stored null", null],
    ["a reply without an id", { reply: { has: true } }],
    ["a null reply", { id: "r7", reply: null }],
    ["a missing reply", { id: "r7" }],
  ])("returns null for %s", (_, raw) => {
    expect(replyFor(raw, "r7")).toBeNull();
  });
});
