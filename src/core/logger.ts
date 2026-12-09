type Sink = Pick<Console, "info" | "warn" | "error">;

export function createLogger(_prefix: string, _sink: Sink) {
  return { setEnabled(_on: boolean) {}, info(..._args: unknown[]) {}, warn(..._args: unknown[]) {}, error(..._args: unknown[]) {} };
}
