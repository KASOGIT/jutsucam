import { describe, expect, it } from "vitest";
import { createPlateStore, type Plate, type PlateBackend } from "../src/core/plateStore";

function memoryBackend(): PlateBackend {
  const m = new Map<string, Plate>();
  return { get: async (k) => m.get(k), put: async (k, v) => void m.set(k, v) };
}

const plateA: Plate = { width: 1, height: 1, data: new Uint8ClampedArray([1, 2, 3, 255]) };
const plateB: Plate = { width: 1, height: 1, data: new Uint8ClampedArray([9, 8, 7, 255]) };

describe("plateStore", () => {
  it("has no plate before one is saved", async () => {
    const store = createPlateStore(memoryBackend());
    expect(await store.has()).toBe(false);
    expect(await store.load()).toBeNull();
  });

  it("loads the saved plate", async () => {
    const store = createPlateStore(memoryBackend());
    await store.save(plateA);
    expect(await store.has()).toBe(true);
    expect(await store.load()).toEqual(plateA);
  });

  it("keeps the last saved plate", async () => {
    const store = createPlateStore(memoryBackend());
    await store.save(plateA);
    await store.save(plateB);
    expect(await store.load()).toEqual(plateB);
  });

  it("persists through the backend across store instances", async () => {
    const backend = memoryBackend();
    await createPlateStore(backend).save(plateA);
    expect(await createPlateStore(backend).load()).toEqual(plateA);
  });

  it("treats a backend null as no plate", async () => {
    const store = createPlateStore({ get: async () => null as unknown as undefined, put: async () => {} });
    expect(await store.has()).toBe(false);
    expect(await store.load()).toBeNull();
  });
});
