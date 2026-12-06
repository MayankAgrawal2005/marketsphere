import { getEnv } from "../config/env.js";

export async function callPythonEngine<TResponse>(
  path: string,
  body: unknown,
  timeoutMs = 3500
): Promise<TResponse> {
  const env = getEnv();
  const url = `${env.PYTHON_SERVICE_URL.replace(/\/$/, "")}${path}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-internal-secret": env.INTERNAL_SERVICE_SECRET,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });

  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const detail =
      json && typeof json === "object" && "detail" in json
        ? String((json as { detail: unknown }).detail)
        : `Python engine HTTP ${res.status}`;
    throw new Error(detail);
  }
  return json as TResponse;
}
