const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

export const API_ORIGIN = API_BASE.replace(/\/api\/v1$/, "");

export function resolveImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  return `${API_ORIGIN}${url}`;
}

export function getGuestCartToken(): string {
  if (typeof window === "undefined") return "";
  let token = window.localStorage.getItem("ms_guest_cart_token");
  if (!token) {
    token = crypto.randomUUID();
    window.localStorage.setItem("ms_guest_cart_token", token);
  }
  return token;
}

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

let refreshPromise: Promise<boolean> | null = null;
let refreshBlockedUntil = 0;

export function resetAuthRefreshGuard(): void {
  refreshBlockedUntil = 0;
}

async function tryRefreshSession(): Promise<boolean> {
  if (Date.now() < refreshBlockedUntil) return false;
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      if (res.status === 429) {
        const retrySec = Number(res.headers.get("Retry-After")) || 60;
        refreshBlockedUntil = Date.now() + retrySec * 1000;
        return false;
      }
      if (!res.ok) {
        // Avoid repeated /auth/refresh calls when no valid session cookie exists
        refreshBlockedUntil = Date.now() + 60_000;
        return false;
      }
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

function shouldAttemptRefresh(path: string): boolean {
  return (
    !path.startsWith("/auth/login") &&
    !path.startsWith("/auth/refresh") &&
    !path.startsWith("/auth/register") &&
    !path.startsWith("/auth/password-reset") &&
    !path.startsWith("/auth/activate-account")
  );
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {}
): Promise<T> {
  const { skipAuthRefresh, headers, ...rest } = options;
  const isFormData = typeof FormData !== "undefined" && rest.body instanceof FormData;
  const guestToken = typeof window !== "undefined" ? getGuestCartToken() : "";

  const reqHeaders: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(guestToken ? { "x-guest-cart-token": guestToken } : {}),
    ...(headers as Record<string, string> | undefined),
  };

  let res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    credentials: "include",
    headers: reqHeaders,
  });

  if (res.status === 401 && !skipAuthRefresh && shouldAttemptRefresh(path)) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      res = await fetch(`${API_BASE}${path}`, {
        ...rest,
        credentials: "include",
        headers: reqHeaders,
      });
    }
  }

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    if (res.status === 429) {
      const retrySec = Number(res.headers.get("Retry-After")) || json?.error?.retryAfterSeconds;
      const fallbackMsg = retrySec
        ? `Too many attempts. Please wait ${retrySec} seconds and try again.`
        : "Too many attempts. Please wait a moment and try again.";
      throw new ApiClientError(
        429,
        json?.error?.code ?? "RATE_LIMITED",
        json?.error?.message ?? fallbackMsg
      );
    }
    throw new ApiClientError(
      res.status,
      json?.error?.code ?? "REQUEST_FAILED",
      json?.error?.message ?? "We couldn't complete your request. Please try again."
    );
  }

  return json.data as T;
}

export async function apiPaginated<T>(
  path: string
): Promise<{ items: T[]; page: number; limit: number; total: number; totalPages: number }> {
  const guestToken = typeof window !== "undefined" ? getGuestCartToken() : "";
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(guestToken ? { "x-guest-cart-token": guestToken } : {}),
    },
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new ApiClientError(
      res.status,
      json?.error?.code ?? "REQUEST_FAILED",
      json?.error?.message ?? "We couldn't complete your request. Please try again."
    );
  }
  return {
    items: json.data as T[],
    page: json.meta?.page ?? 1,
    limit: json.meta?.limit ?? 12,
    total: json.meta?.total ?? 0,
    totalPages: json.meta?.totalPages ?? 1,
  };
}
