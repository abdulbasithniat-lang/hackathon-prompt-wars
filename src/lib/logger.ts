export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

const LEVEL_ORDER: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100
};

export type LogMeta = Record<string, unknown>;

export interface Logger {
  level: LogLevel;
  debug(message: string, meta?: LogMeta): void;
  info(message: string, meta?: LogMeta): void;
  warn(message: string, meta?: LogMeta): void;
  error(message: string, meta?: LogMeta): void;
  child(bindings: LogMeta): Logger;
}

export interface LoggerOptions {
  level: LogLevel;
  bindings?: LogMeta;
  sink?: (line: string) => void;
}

function serialiseValue(value: unknown): unknown {
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack
    };
  }
  if (Array.isArray(value)) return value.map(serialiseValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value)) {
      out[key] = serialiseValue(nested);
    }
    return out;
  }
  return value;
}

/**
 * Minimal structured JSON logger. It never receives request bodies, notes,
 * answers or pickup codes — call sites are responsible for logging only ids.
 */
export function createLogger(options: LoggerOptions): Logger {
  const threshold = LEVEL_ORDER[options.level];
  const bindings = options.bindings ?? {};
  const sink =
    options.sink ?? ((line: string) => process.stdout.write(`${line}\n`));

  const write = (level: LogLevel, message: string, meta?: LogMeta): void => {
    if (LEVEL_ORDER[level] < threshold) return;
    const line = JSON.stringify({
      time: new Date().toISOString(),
      level,
      msg: message,
      ...bindings,
      ...(meta ? (serialiseValue(meta) as Record<string, unknown>) : {})
    });
    sink(line);
  };

  return {
    level: options.level,
    debug: (message, meta) => write("debug", message, meta),
    info: (message, meta) => write("info", message, meta),
    warn: (message, meta) => write("warn", message, meta),
    error: (message, meta) => write("error", message, meta),
    child: (extra) =>
      createLogger({
        level: options.level,
        bindings: { ...bindings, ...extra },
        sink
      })
  };
}

export function silentLogger(): Logger {
  return createLogger({ level: "silent" });
}
