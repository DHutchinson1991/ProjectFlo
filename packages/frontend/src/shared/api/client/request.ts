import {
  clearAuthTokens,
  getAuthToken,
  getRefreshToken,
  notifyUnauthorized,
  refreshAuthStateFromStorage,
  setAuthToken,
  setRefreshToken,
} from "./token-provider";
import { ApiError, API_UNREACHABLE_MESSAGE, errorFromResponse, networkError } from "./api-error";
import type { ApiClientOptions } from "./types";

const BRAND_STORAGE_KEY = "projectflo_current_brand";
const REFRESH_LOCK = "projectflo-auth-refresh";

export const getApiBaseUrl = (): string =>
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:3002";

export const getBrandId = (): string | null => {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(BRAND_STORAGE_KEY);
};

export const setBrandId = (brandId: number | null): void => {
  if (typeof window === "undefined") return;
  if (brandId == null) {
    localStorage.removeItem(BRAND_STORAGE_KEY);
    return;
  }
  localStorage.setItem(BRAND_STORAGE_KEY, String(brandId));
};

export const buildAuthHeaders = (
  includeContentType = true,
  options?: ApiClientOptions,
): Headers => {
  const headers = new Headers();
  if (includeContentType) {
    headers.append("Content-Type", "application/json");
  }

  const token = getAuthToken();
  if (token && !options?.skipAuth) {
    headers.append("Authorization", `Bearer ${token}`);
  }

  const brandId = getBrandId();
  if (brandId && !options?.skipBrandContext) {
    headers.append("X-Brand-Context", brandId);
  }

  return headers;
};

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch {
    throw networkError();
  }
}

const parseResponse = async <T>(response: Response): Promise<T> => {
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw errorFromResponse(response.status, text);
  }

  const contentType = response.headers.get("content-type");
  if (!contentType || contentType.includes("application/json")) {
    const text = await response.text();
    if (!text) return {} as T;
    return JSON.parse(text) as T;
  }

  return {} as T;
};

/**
 * `rejected` means the server refused the refresh token: the session is over.
 * `unavailable` means the API or database could not answer: keep the session and retry later.
 */
export type RefreshOutcome = "refreshed" | "rejected" | "unavailable";

let refreshInFlight: Promise<RefreshOutcome> | null = null;

async function refreshOnce(staleRefreshToken: string | null): Promise<RefreshOutcome> {
  // Another tab or request may already have rotated the token while this one waited.
  refreshAuthStateFromStorage();
  const refreshToken = getRefreshToken();
  if (!refreshToken) return "rejected";
  if (staleRefreshToken && refreshToken !== staleRefreshToken) return "refreshed";

  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}/api/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
  } catch {
    return "unavailable";
  }
  if (response.status === 401 || response.status === 400) return "rejected";
  if (!response.ok) return "unavailable";

  const data = await response.json() as { access_token: string; refresh_token: string };
  setAuthToken(data.access_token);
  setRefreshToken(data.refresh_token);
  return "refreshed";
}

/**
 * One refresh at a time, across requests and tabs. Sending the same refresh token twice
 * makes the API treat the second as reuse and revoke the whole session.
 */
export function refreshSession(staleRefreshToken: string | null = getRefreshToken()): Promise<RefreshOutcome> {
  if (refreshInFlight) return refreshInFlight;
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  const run = locks
    ? locks.request(REFRESH_LOCK, () => refreshOnce(staleRefreshToken))
    : refreshOnce(staleRefreshToken);
  refreshInFlight = run.finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

export const request = async <T>(
  endpoint: string,
  init: RequestInit = {},
  options?: ApiClientOptions,
  hasRetried = false,
): Promise<T> => {
  const baseUrl = getApiBaseUrl();

  const method = (init.method || "GET").toUpperCase();
  const includeContentType = method !== "GET" && method !== "HEAD";
  const headers = buildAuthHeaders(includeContentType, options);

  if (init.headers) {
    const extra = new Headers(init.headers as HeadersInit);
    extra.forEach((value, key) => headers.set(key, value));
  }

  const refreshTokenAtRequest = getRefreshToken();
  const response = await send(`${baseUrl}${endpoint}`, {
    ...init,
    headers,
  });

  if (response.status === 401 && !options?.skipAuth && !hasRetried) {
    const outcome = await refreshSession(refreshTokenAtRequest);
    if (outcome === "refreshed") {
      return request<T>(endpoint, init, options, true);
    }
    if (outcome === "unavailable") {
      throw new ApiError("network", API_UNREACHABLE_MESSAGE);
    }

    clearAuthTokens();
    notifyUnauthorized();
  }

  return parseResponse<T>(response);
};

export const requestExternal = async <T>(
  url: string,
  init: RequestInit = {},
): Promise<T> => {
  const response = await send(url, init);
  return parseResponse<T>(response);
};

export const uploadFile = async <T = { url: string; filename: string }>(
  file: File,
  endpoint = "/upload",
  options?: ApiClientOptions,
): Promise<T> => {
  const baseUrl = getApiBaseUrl();
  const headers = buildAuthHeaders(false, options);
  const formData = new FormData();

  formData.append("file", file);

  const response = await send(`${baseUrl}${endpoint}`, {
    method: "POST",
    headers,
    body: formData,
  });

  return parseResponse<T>(response);
};
