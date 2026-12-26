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
import { vi } from "vite-plus/test";

/** Stands in for `XMLHttpRequest`. It reports half of the bytes and then all of them, and answers. `body` is JSON. */
export function stubUploadRequests(
  answer: { status: number; body?: unknown } | "offline" = { status: 200 },
) {
  const sent: { method: string; url: string; headers: Record<string, string>; body: unknown }[] =
    [];
  class FakeRequest extends EventTarget {
    upload = new EventTarget();
    status = 0;
    responseType = "";
    response: ArrayBuffer | null = null;
    #request = {
      method: "",
      url: "",
      headers: {} as Record<string, string>,
      body: null as unknown,
    };
    #aborted = false;
    open(method: string, url: string) {
      Object.assign(this.#request, { method, url });
    }
    setRequestHeader(name: string, value: string) {
      this.#request.headers[name.toLowerCase()] = value;
    }
    getResponseHeader() {
      return answer !== "offline" && answer.body !== undefined ? "application/json" : null;
    }
    abort() {
      this.#aborted = true;
      this.dispatchEvent(new Event("abort"));
    }
    send(body: Blob | ArrayBuffer | string) {
      const size = body instanceof ArrayBuffer ? body.byteLength : new Blob([body]).size;
      this.#request.body = body;
      sent.push(this.#request);
      const report = (loaded: number) =>
        this.upload.dispatchEvent(
          Object.assign(new Event("progress"), {
            lengthComputable: true,
            loaded,
            total: size,
          }),
        );
      queueMicrotask(() => {
        if (this.#aborted) return;
        report(size / 2);
        if (answer === "offline") {
          this.dispatchEvent(new Event("error"));
          return;
        }
        report(size);
        this.status = answer.status;
        if (answer.body !== undefined) {
          this.response = new TextEncoder().encode(JSON.stringify(answer.body)).buffer;
        }
        this.dispatchEvent(new Event("load"));
      });
    }
  }
  vi.stubGlobal("XMLHttpRequest", FakeRequest);
  return sent;
}
