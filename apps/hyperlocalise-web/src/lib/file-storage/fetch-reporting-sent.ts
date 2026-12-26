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

/** How many bytes have left the browser, out of all of them. */
export type SentBytes = (sent: number, total: number) => void;

/**
 * A `fetch` for sending a file that reports the bytes sent. `fetch` itself can't: it only says when
 * it is done. The response has its status and nothing else, which is all that a signed upload needs.
 */
export function fetchReportingSent(onSent: SentBytes): typeof fetch {
  return (url, init) =>
    new Promise<Response>((resolve, reject) => {
      const signal = init?.signal;
      if (signal?.aborted) {
        reject(signal.reason);
        return;
      }
      const request = new XMLHttpRequest();
      const abort = () => request.abort();
      const settle = (finish: () => void) => () => {
        signal?.removeEventListener("abort", abort);
        finish();
      };
      request.upload.addEventListener("progress", (event) => {
        if (event.lengthComputable) onSent(event.loaded, event.total);
      });
      request.addEventListener(
        "load",
        settle(() => resolve(new Response(null, { status: request.status }))),
      );
      request.addEventListener(
        "error",
        settle(() => reject(new TypeError("The upload didn't reach the server"))),
      );
      request.addEventListener(
        "abort",
        settle(() => reject(signal?.reason ?? new DOMException("Aborted", "AbortError"))),
      );
      signal?.addEventListener("abort", abort);
      request.open(init?.method ?? "GET", url instanceof Request ? url.url : url);
      new Headers(init?.headers).forEach((value, name) => request.setRequestHeader(name, value));
      request.send(init?.body as XMLHttpRequestBodyInit | null | undefined);
    });
}
