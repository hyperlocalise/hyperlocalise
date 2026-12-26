import { OtaError } from "./errors";

export interface OtaRequestOptions {
  fetch: typeof fetch;
  timeoutMs: number;
}

export function trimSlash(url: string): string {
  // A loop, not /\/+$/, which backtracks quadratically on many inner slashes.
  let end = url.length;
  while (end > 0 && url.charCodeAt(end - 1) === 47 /* "/" */) {
    end -= 1;
  }
  return url.slice(0, end);
}

export function toOtaError(error: unknown, url: string): OtaError {
  if (error instanceof OtaError) {
    return error;
  }
  return new OtaError("network_error", `Could not reach ${url}`, { url, cause: error });
}

function isRetryable(error: OtaError): boolean {
  return (
    error.code === "network_error" ||
    error.code === "timeout" ||
    (error.code === "http_error" && (error.status ?? 0) >= 500)
  );
}

/** Tries each URL in order, moving on when one is unreachable or returns a 5xx. */
export async function requestFirst(
  urls: readonly string[],
  init: RequestInit,
  options: OtaRequestOptions,
): Promise<string> {
  let lastError: OtaError | undefined;
  for (const url of urls) {
    try {
      return await requestOnce(url, init, options);
    } catch (error) {
      lastError = toOtaError(error, url);
      if (!isRetryable(lastError)) {
        throw lastError;
      }
    }
  }
  throw lastError ?? new OtaError("network_error", "No OTA base URL configured");
}

async function requestOnce(
  url: string,
  init: RequestInit,
  { fetch: fetchImpl, timeoutMs }: OtaRequestOptions,
): Promise<string> {
  const controller = typeof AbortController === "undefined" ? undefined : new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller?.abort();
  }, timeoutMs);
  try {
    const response = await fetchImpl(url, { ...init, signal: controller?.signal });
    if (!response.ok) {
      throw new OtaError("http_error", `OTA request failed with ${response.status}`, {
        status: response.status,
        url,
      });
    }
    return await response.text();
  } catch (error) {
    if (timedOut) {
      throw new OtaError("timeout", `OTA request timed out after ${timeoutMs}ms`, {
        url,
        cause: error,
      });
    }
    throw toOtaError(error, url);
  } finally {
    clearTimeout(timer);
  }
}
