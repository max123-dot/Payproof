import type { ApiErrorBody, ApiSuccess, CsrfResponse, PaginationMeta } from "@payproof/shared";

const API_BASE = "/api/v1";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

export interface ApiOptions {
  method?: HttpMethod;
  body?: unknown;
  signal?: AbortSignal;
}

export interface ApiResult<T> {
  data: T;
  meta?: PaginationMeta;
}

/**
 * Typed API failure. `correlationId` is safe to show to the user and lets
 * support match a report to a server log line.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: ApiErrorBody["error"]["details"];
  readonly correlationId?: string;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: ApiErrorBody["error"]["details"],
    correlationId?: string,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.correlationId = correlationId;
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

/**
 * The CSRF token lives in memory only — never localStorage/sessionStorage
 * (SECURITY.md §2.3). It is refetched after a reload; the matching cookie is
 * HttpOnly and set by the same endpoint.
 */
let csrfToken: string | null = null;
let csrfRequest: Promise<string> | null = null;

async function fetchCsrfToken(): Promise<string> {
  const response = await fetch(`${API_BASE}/auth/csrf`, {
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new ApiError(
      response.status,
      "CSRF_UNAVAILABLE",
      "Could not establish a secure session. Reload the page and try again.",
    );
  }
  const payload = (await response.json()) as ApiSuccess<CsrfResponse>;
  csrfToken = payload.data.csrfToken;
  return csrfToken;
}

export function ensureCsrfToken(force = false): Promise<string> {
  if (force) {
    csrfToken = null;
    csrfRequest = null;
  }
  if (csrfToken) return Promise.resolve(csrfToken);
  csrfRequest ??= fetchCsrfToken().finally(() => {
    csrfRequest = null;
  });
  return csrfRequest;
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(
      response.status,
      "INVALID_RESPONSE",
      "The server returned an unexpected response. Please try again.",
    );
  }
}

async function performRequest<T>(
  path: string,
  options: ApiOptions,
  retriedAfterCsrfFailure: boolean,
): Promise<ApiResult<T>> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };

  if (!SAFE_METHODS.has(method)) {
    headers["X-CSRF-Token"] = await ensureCsrfToken();
  }
  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: "same-origin",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(
      0,
      "NETWORK_ERROR",
      "Unable to reach the PayProof API. Check your connection and try again.",
    );
  }

  const payload = await readJson(response);

  if (!response.ok) {
    const body = payload as ApiErrorBody | null;
    const apiError = new ApiError(
      response.status,
      body?.error?.code ?? "REQUEST_FAILED",
      body?.error?.message ?? "The request could not be completed.",
      body?.error?.details,
      body?.error?.correlationId,
    );

    // A stale CSRF token is recoverable once: refresh it and replay the call.
    if (apiError.status === 403 && apiError.code === "CSRF_INVALID" && !retriedAfterCsrfFailure) {
      await ensureCsrfToken(true);
      return performRequest<T>(path, options, true);
    }

    throw apiError;
  }

  return payload as ApiResult<T>;
}

export function apiRequest<T>(path: string, options: ApiOptions = {}): Promise<ApiResult<T>> {
  return performRequest<T>(path, options, false);
}

export function isUnauthorized(error: unknown): boolean {
  return error instanceof ApiError && error.status === 401;
}
