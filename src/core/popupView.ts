import type { RecordedJutsu } from "./gesture";

export function nextTab(_index: number, _key: string, _count: number): number | null {
  return null;
}

export function jutsuStatus(_jutsu: RecordedJutsu, _recorded: Partial<Record<RecordedJutsu, { hands: number }>> | null, _hasPlate: boolean): string {
  return "x";
}
