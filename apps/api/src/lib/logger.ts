type LogLevel = "debug" | "info" | "warn" | "error";

function writeLog(level: LogLevel, payload: Record<string, unknown>, message: string): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...payload,
  };
  const line = JSON.stringify(entry);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else if (process.env.NODE_ENV !== "test" || level === "info") {
    console.log(line);
  }
}

export const logger = {
  debug: (payload: Record<string, unknown>, message: string) => writeLog("debug", payload, message),
  info: (payload: Record<string, unknown>, message: string) => writeLog("info", payload, message),
  warn: (payload: Record<string, unknown>, message: string) => writeLog("warn", payload, message),
  error: (payload: Record<string, unknown>, message: string) => writeLog("error", payload, message),
};
