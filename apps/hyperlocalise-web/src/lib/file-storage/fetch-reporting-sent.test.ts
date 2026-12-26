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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { stubUploadRequests } from "@/test/mocks/stub-upload-requests";

import { fetchReportingSent } from "./fetch-reporting-sent";

const body = new Blob(["12345678"]);
const init = { method: "PUT", headers: { "Content-Type": "text/plain" }, body };

describe("fetchReportingSent", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends what fetch would and reports the bytes on the way", async () => {
    const sent = stubUploadRequests();
    const onSent = vi.fn();
    const response = await fetchReportingSent(onSent)("https://s3.example/put", init);

    expect(response.ok).toBe(true);
    expect(sent).toEqual([
      {
        method: "PUT",
        url: "https://s3.example/put",
        headers: { "content-type": "text/plain" },
        body,
      },
    ]);
    expect(onSent.mock.calls).toEqual([
      [4, 8],
      [8, 8],
    ]);
  });

  it("answers with the status when storage refuses the file", async () => {
    stubUploadRequests({ status: 403 });
    await expect(
      fetchReportingSent(vi.fn())("https://s3.example/put", init),
    ).resolves.toMatchObject({ ok: false, status: 403 });
  });

  it("fails like fetch when the network does", async () => {
    stubUploadRequests("offline");
    await expect(fetchReportingSent(vi.fn())("https://s3.example/put", init)).rejects.toThrow(
      TypeError,
    );
  });

  it("stops when it is aborted, before or while it sends", async () => {
    const sent = stubUploadRequests();
    const reason = new Error("left the page");
    await expect(
      fetchReportingSent(vi.fn())("https://s3.example/put", {
        ...init,
        signal: AbortSignal.abort(reason),
      }),
    ).rejects.toBe(reason);
    expect(sent).toEqual([]);

    const controller = new AbortController();
    const sending = fetchReportingSent(vi.fn())("https://s3.example/put", {
      ...init,
      signal: controller.signal,
    });
    controller.abort(reason);
    await expect(sending).rejects.toBe(reason);
  });
});
