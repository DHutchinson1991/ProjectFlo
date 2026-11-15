/**
 * What went wrong with an API call, so the UI never shows "session ended"
 * when the real problem is a stopped API or a restarting database.
 */
export type ApiErrorKind =
  | "unauthorized"
  | "network"
  | "database"
  | "server"
  | "client";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;
  readonly code: string | null;

  constructor(kind: ApiErrorKind, message: string, status: number | null = null, code: string | null = null) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
    this.code = code;
  }
}

export const API_UNREACHABLE_MESSAGE =
  "Cannot reach the Project Flo API. Check that the backend is running.";
export const DATABASE_UNAVAILABLE_MESSAGE =
  "The database is unavailable. Try again in a moment.";

/** True for failures that say nothing about whether the session is still valid. */
export function isTransientApiError(error: unknown): boolean {
  return error instanceof ApiError && (error.kind === "network" || error.kind === "database" || error.kind === "server");
}

export function isUnauthorizedApiError(error: unknown): boolean {
  return error instanceof ApiError && error.kind === "unauthorized";
}

export function networkError(): ApiError {
  return new ApiError("network", API_UNREACHABLE_MESSAGE);
}

/** Message stays the raw body text: existing callers JSON.parse `error.message`. */
export function errorFromResponse(status: number, text: string): ApiError {
  let code: string | null = null;
  try {
    const parsed = JSON.parse(text) as { code?: unknown };
    if (typeof parsed.code === "string") code = parsed.code;
  } catch {
    // body was not JSON
  }
  if (status === 401) return new ApiError("unauthorized", "Authentication failed. Please log in again.", status, code);
  if (code === "DATABASE_UNAVAILABLE") return new ApiError("database", text || DATABASE_UNAVAILABLE_MESSAGE, status, code);
  if (status >= 500) return new ApiError("server", text || `HTTP ${status}`, status, code);
  return new ApiError("client", text || `HTTP ${status}`, status, code);
}
