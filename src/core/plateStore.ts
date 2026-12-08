export type Plate = { width: number; height: number; data: Uint8ClampedArray };
export type PlateBackend = {
  get(key: string): Promise<Plate | undefined>;
  put(key: string, value: Plate): Promise<void>;
};

export function createPlateStore(_backend: PlateBackend) {
  return {
    async save(_plate: Plate): Promise<void> {},
    async load(): Promise<Plate | null> {
      return null;
    },
    async has(): Promise<boolean> {
      return false;
    },
  };
}
