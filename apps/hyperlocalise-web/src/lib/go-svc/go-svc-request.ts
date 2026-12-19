/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import type { GoSvcDownload, GoSvcErrorBody, GoSvcRequestOptions } from "./go-svc-client.types";

export const DEFAULT_GO_SVC_BASE_URL = "https://api.hyperlocalise.com";

export type GoSvcClientOptions = {
  getAccessToken?: () => string | null | undefined | Promise<string | null | undefined>;
  /** Server-only authentication for internal background-workflow endpoints. */
  getServiceToken?: () => string | Promise<string>;
  baseUrl?: string;
  fetch?: typeof fetch;
};

export type GoSvcJsonRequest = Omit<GoSvcRequestOptions, "query"> & {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: object;
  body?: unknown;
  /** Extra request headers, such as `Idempotency-Key`. Authentication headers are set here. */
  headers?: Record<string, string>;
};

export class GoSvcClientError extends Error {
  readonly code: string;
  readonly status: number | null;
  readonly details: unknown;

  constructor(input: {
    code: string;
    message: string;
    status?: number | null;
    details?: unknown;
    cause?: unknown;
  }) {
    super(input.message, { cause: input.cause });
    this.name = "GoSvcClientError";
    this.code = input.code;
    this.status = input.status ?? null;
    this.details = input.details;
  }
}

export class GoSvcRequest {
  readonly baseUrl: string;

  private readonly getAccessToken: GoSvcClientOptions["getAccessToken"];
  private readonly fetch: typeof fetch;
  private readonly getServiceToken: GoSvcClientOptions["getServiceToken"];

  constructor(options: GoSvcClientOptions) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl ?? DEFAULT_GO_SVC_BASE_URL);
    if (options.getAccessToken && options.getServiceToken)
      throw new TypeError("Choose session or service authentication");
    this.getAccessToken = options.getAccessToken;
    this.getServiceToken = options.getServiceToken;
    // Called as a method below, and the browser's own fetch refuses to run on anything but window.
    this.fetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  }

  async response(path: string, request: GoSvcJsonRequest = {}): Promise<Response> {
    const headers = new Headers({ Accept: "application/json", ...request.headers });
    if (this.getServiceToken) {
      if (!path.startsWith("/internal/"))
        throw new TypeError("Service authentication is restricted to internal go-svc routes");
      const token = String(await this.getServiceToken()).trim();
      if (!token)
        throw new GoSvcClientError({
          code: "missing_service_token",
          message: "A service token is required",
        });
      headers.set("X-Go-Svc-Research-Token", token);
    } else {
      const token = String((await this.getAccessToken?.()) ?? "").trim();
      if (!token)
        throw new GoSvcClientError({
          code: "missing_access_token",
          message: "A WorkOS access token is required",
        });
      headers.set("Authorization", `Bearer ${token}`);
    }
    let body: BodyInit | undefined;
    if (request.body instanceof FormData) {
      body = request.body;
    } else if (request.body !== undefined) {
      headers.set("Content-Type", "application/json");
      body = JSON.stringify(request.body);
    }

    const requestUrl = this.url(path, request.query);
    try {
      return await this.fetch(requestUrl, {
        method: request.method ?? "GET",
        headers,
        body,
        credentials: "omit",
        signal: request.signal,
      });
    } catch (cause) {
      if (isAbortError(cause)) {
        throw cause;
      }
      throw new GoSvcClientError({
        code: "network_error",
        message: "Unable to reach go-svc",
        cause,
      });
    }
  }

  async json<T>(path: string, request: GoSvcJsonRequest = {}): Promise<T> {
    const response = await this.send(path, request);
    if (response.status === 204) {
      return undefined as T;
    }

    try {
      return (await response.json()) as T;
    } catch (cause) {
      throw new GoSvcClientError({
        code: "invalid_response",
        message: "go-svc returned an invalid JSON response",
        status: response.status,
        cause,
      });
    }
  }

  async empty(path: string, request: GoSvcJsonRequest = {}): Promise<void> {
    await this.send(path, request);
  }

  async download(path: string, request: GoSvcJsonRequest = {}): Promise<GoSvcDownload> {
    const response = await this.send(path, request);
    return {
      blob: await response.blob(),
      contentType: response.headers.get("content-type"),
      filename: responseFilename(response.headers.get("content-disposition")),
      extension: response.headers.get("x-export-extension"),
      warningCount: Number(response.headers.get("x-hyperlocalise-export-warning-count") ?? 0),
    };
  }

  private async send(path: string, request: GoSvcJsonRequest): Promise<Response> {
    const response = await this.response(path, request);
    // 207 Multi-Status is in the 2xx window, but Crowdin job create uses it for a
    // partial failure. Treat it like an error so callers see createdCount/jobs.
    if (!response.ok || response.status === 207) {
      throw await goSvcResponseError(response);
    }
    return response;
  }

  private url(path: string, query?: object): string {
    if (!path.startsWith("/") || path.startsWith("//")) {
      throw new TypeError("go-svc paths must start with one slash");
    }
    const url = new URL(`${this.baseUrl}${path}`);
    if (query) {
      for (const [key, rawValue] of Object.entries(query)) {
        const values = Array.isArray(rawValue) ? rawValue : [rawValue];
        for (const value of values) {
          if (value !== null && value !== undefined) {
            url.searchParams.append(key, String(value));
          }
        }
      }
    }
    return url.toString();
  }
}

export function orgPath(organizationSlug: string, ...segments: string[]): string {
  return `/v1/orgs/${encodeURIComponent(organizationSlug)}/${segments
    .map((segment) => encodeURIComponent(segment))
    .join("/")}`;
}

export function issueSheetPath(
  organizationSlug: string,
  projectId: string,
  ...segments: string[]
): string {
  return orgPath(organizationSlug, "projects", projectId, "issue-sheet", ...segments);
}

export function orgIssueSheetPath(organizationSlug: string, ...segments: string[]): string {
  return orgPath(organizationSlug, "issue-sheet", ...segments);
}

export function catPath(
  organizationSlug: string,
  projectId: string,
  ...segments: string[]
): string {
  return orgPath(organizationSlug, "projects", projectId, "files", "detail", "cat", ...segments);
}

function normalizeBaseUrl(value: string): string {
  const url = new URL(value);
  if (
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new TypeError("Invalid go-svc base URL");
  }
  return url.toString().replace(/\/+$/, "");
}

/** Reads a failed go-svc response into the client error callers handle. */
export async function goSvcResponseError(response: Response): Promise<GoSvcClientError> {
  let body: GoSvcErrorBody = {};
  try {
    const parsed: unknown = await response.json();
    if (isErrorEnvelope(parsed)) {
      body = parsed;
    }
  } catch {
    // A non-JSON upstream error still carries useful HTTP status context.
  }
  return new GoSvcClientError({
    code: typeof body.error === "string" && body.error ? body.error : "http_error",
    message:
      typeof body.message === "string" && body.message
        ? body.message
        : `go-svc request failed with status ${response.status}`,
    status: response.status,
    details: errorDetails(body),
  });
}

function errorDetails(body: GoSvcErrorBody): unknown {
  if (body.details !== undefined) {
    return body.details;
  }
  if (body.createdCount === undefined && body.jobs === undefined) {
    return undefined;
  }
  return {
    ...(body.createdCount !== undefined ? { createdCount: body.createdCount } : {}),
    ...(body.jobs !== undefined ? { jobs: body.jobs } : {}),
  };
}

function isErrorEnvelope(value: unknown): value is GoSvcErrorBody {
  return typeof value === "object" && value !== null;
}

function responseFilename(contentDisposition: string | null): string | null {
  if (!contentDisposition) {
    return null;
  }
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(contentDisposition)?.[1];
  if (utf8) {
    try {
      return decodeURIComponent(utf8);
    } catch {
      return utf8;
    }
  }
  return /filename="?([^";]+)"?/i.exec(contentDisposition)?.[1] ?? null;
}

function isAbortError(value: unknown): boolean {
  return (
    (value instanceof DOMException && value.name === "AbortError") ||
    (typeof value === "object" && value !== null && "name" in value && value.name === "AbortError")
  );
}
