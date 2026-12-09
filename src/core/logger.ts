type Sink = Pick<Console, "info" | "warn" | "error">;
type Level = "info" | "warn";

const EARLY_MAX = 50;

// Info and warnings print only while the console logs setting is on; errors always print. Lines
// logged before the setting is known (the engine reports it on connect) are held, then printed in
// order if it is on, or dropped.
export function createLogger(prefix: string, sink: Sink) {
  let enabled: boolean | null = null;
  let early: [Level, unknown[]][] = [];
  const write = (level: Level, args: unknown[]) => {
    if (enabled) sink[level](prefix, ...args);
    else if (enabled === null && early.length < EARLY_MAX) early.push([level, args]);
  };
  return {
    setEnabled(on: boolean) {
      enabled = on;
      if (on) for (const [level, args] of early) sink[level](prefix, ...args);
      early = [];
    },
    info: (...args: unknown[]) => write("info", args),
    warn: (...args: unknown[]) => write("warn", args),
    error(...args: unknown[]) {
      sink.error(prefix, ...args);
    },
  };
}
