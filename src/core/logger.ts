type Sink = Pick<Console, "info" | "warn" | "error">;

// Info and warnings print only while the console logs setting is on (off until the engine says so);
// errors always print.
export function createLogger(prefix: string, sink: Sink) {
  let enabled = false;
  return {
    setEnabled(on: boolean) {
      enabled = on;
    },
    info(...args: unknown[]) {
      if (enabled) sink.info(prefix, ...args);
    },
    warn(...args: unknown[]) {
      if (enabled) sink.warn(prefix, ...args);
    },
    error(...args: unknown[]) {
      sink.error(prefix, ...args);
    },
  };
}
