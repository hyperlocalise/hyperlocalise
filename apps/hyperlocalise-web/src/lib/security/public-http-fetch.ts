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
import { Agent, fetch as undiciFetch, type RequestInit as UndiciRequestInit } from "undici";

import { isErr, type Result } from "@/lib/primitives/result/results";
import {
  formatSsrfGuardError,
  validatePublicHttpUrl,
  type SsrfGuardError,
} from "@/lib/security/ssrf-guard";
import { publicHostLookup, resolvePublicHostAddress } from "@/lib/security/ssrf-guard-dns";

export const MAX_PUBLIC_HTTP_RESPONSE_BYTES = 5 * 1024 * 1024;
export const MAX_PUBLIC_VIDEO_HTTP_RESPONSE_BYTES = 25 * 1024 * 1024;

export async function assertResolvablePublicHttpUrl(
  url: string,
): Promise<Result<URL, SsrfGuardError>> {
  const urlResult = validatePublicHttpUrl(url);
  if (isErr(urlResult)) {
    return urlResult;
  }

  const hostResult = await resolvePublicHostAddress(urlResult.value.hostname);
  if (isErr(hostResult)) {
    return hostResult;
  }

  return urlResult;
}

/**
 * Fetch a public HTTP(S) URL with the DNS-vetted address pinned into the socket.
 * Keeps the original hostname for Host/SNI; only the TCP connect target is pinned.
 */
export async function withPublicHttpFetch<T>(
  url: string,
  init: RequestInit | undefined,
  handler: (response: Response) => Promise<T>,
  options?: { maxResponseSize?: number },
): Promise<T> {
  const maxResponseSize = options?.maxResponseSize ?? MAX_PUBLIC_HTTP_RESPONSE_BYTES;
  const urlResult = validatePublicHttpUrl(url);
  if (isErr(urlResult)) {
    throw new Error(formatSsrfGuardError(urlResult.error));
  }

  const hostResult = await resolvePublicHostAddress(urlResult.value.hostname);
  if (isErr(hostResult)) {
    throw new Error(formatSsrfGuardError(hostResult.error));
  }

  const { address, family } = hostResult.value;
  const dispatcher = new Agent({
    connect: {
      // Node 20+/undici often call custom lookup with `{ all: true }`. In that
      // mode the callback must receive `[{ address, family }]`; the legacy
      // `(address, family)` shape yields ERR_INVALID_IP_ADDRESS and every
      // public crawl fails.
      lookup(_hostname, lookupOptions, callback) {
        if (lookupOptions?.all) {
          callback(null, [{ address, family }]);
          return;
        }
        callback(null, address, family);
      },
    },
    maxResponseSize,
  });

  // redirect:"follow" is unsafe with DNS pinning: undici/Node can connect to
  // IP-literal Location targets without calling the pinned lookup, enabling SSRF.
  const requestedRedirect = init?.redirect ?? "error";
  if (requestedRedirect === "follow") {
    throw new Error(
      'withPublicHttpFetch does not allow redirect: "follow"; use "manual" and re-validate each hop',
    );
  }

  try {
    const requestInit = {
      ...init,
      dispatcher,
      redirect: requestedRedirect,
    } as UndiciRequestInit;

    const response = (await undiciFetch(url, requestInit)) as unknown as Response;
    return await handler(response);
  } finally {
    await dispatcher.close();
  }
}

/**
 * A `fetch` that reaches only public addresses, for clients that make their own requests to an
 * address a customer gave. It checks every request, looks each host up itself, and never follows a
 * redirect. Call `close` when done: it also ends streams that are still open.
 */
export function createPublicHttpFetch(options?: { maxResponseSize?: number }): {
  fetch: (url: string | URL, init?: RequestInit) => Promise<Response>;
  close: () => Promise<void>;
} {
  const dispatcher = new Agent({
    connect: { lookup: publicHostLookup },
    maxResponseSize: options?.maxResponseSize ?? MAX_PUBLIC_HTTP_RESPONSE_BYTES,
  });

  return {
    fetch: async (url, init) => {
      const urlResult = validatePublicHttpUrl(url.toString());
      if (isErr(urlResult)) {
        throw new Error(formatSsrfGuardError(urlResult.error));
      }
      const requestInit = { ...init, dispatcher, redirect: "error" } as UndiciRequestInit;
      return (await undiciFetch(url, requestInit)) as unknown as Response;
    },
    close: () => dispatcher.destroy(),
  };
}

/**
 * Read at most `maxBytes` of the body and drop the rest, instead of failing.
 * For formats where a prefix is still useful, such as large XML sitemaps.
 */
export async function readResponseBodyPrefix(
  response: Response,
  maxBytes = MAX_PUBLIC_HTTP_RESPONSE_BYTES,
): Promise<{ body: Uint8Array; truncated: boolean }> {
  if (!response.body) {
    return { body: new Uint8Array(), truncated: false };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;

  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value) {
        continue;
      }
      const remaining = maxBytes - total;
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        truncated = true;
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
    if (!truncated && total >= maxBytes) {
      truncated = !(await reader.read()).done;
    }
    if (truncated) {
      await reader.cancel().catch(() => undefined);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { body, truncated };
}

export async function readBoundedResponseBody(
  response: Response,
  maxBytes = MAX_PUBLIC_HTTP_RESPONSE_BYTES,
): Promise<Uint8Array> {
  if (!response.body) {
    return new Uint8Array();
  }

  const contentLength = response.headers.get("content-length");
  if (contentLength) {
    const length = Number(contentLength);
    if (Number.isFinite(length) && length > maxBytes) {
      throw new Error(`Response too large (exceeds ${maxBytes} byte limit)`);
    }
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      if (!value) {
        continue;
      }

      total += value.byteLength;
      if (total > maxBytes) {
        throw new Error(`Response too large (exceeds ${maxBytes} byte limit)`);
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return body;
}
