export type Plate = { width: number; height: number; data: Uint8ClampedArray };
export type PlateBackend = {
  get(key: string): Promise<Plate | undefined>;
  put(key: string, value: Plate): Promise<void>;
};

const KEY = "plate";

export function createPlateStore(backend: PlateBackend) {
  return {
    save: (plate: Plate) => backend.put(KEY, plate),
    load: async () => (await backend.get(KEY)) ?? null,
    has: async () => (await backend.get(KEY)) !== undefined,
  };
}
