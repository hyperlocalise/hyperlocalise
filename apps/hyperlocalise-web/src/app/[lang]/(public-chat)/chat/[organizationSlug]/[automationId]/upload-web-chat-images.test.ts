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
import { describe, expect, it, vi } from "vite-plus/test";

import { uploadWebChatImages } from "./upload-web-chat-images";

const target = { organizationSlug: "acme", automationId: "auto_1" };

function started(id: string) {
  return {
    uploadId: id,
    upload: { url: `https://s3.example/${id}`, method: "PUT", headers: null, expiresAt: "" },
  };
}

describe("uploadWebChatImages", () => {
  it("asks for nothing when there are no images", async () => {
    const fetchMock = vi.fn();
    await expect(uploadWebChatImages({ ...target, files: [] }, fetchMock)).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("puts each image to its own signed URL", async () => {
    const files = [
      new File(["one"], "one.png", { type: "image/png" }),
      new File(["three"], "two.webp", { type: "image/webp" }),
    ];
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ uploads: [started("a"), started("b")] }))
      .mockImplementation(async () => new Response(null, { status: 200 }));

    await expect(uploadWebChatImages({ ...target, files }, fetchMock)).resolves.toEqual(["a", "b"]);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/public/web-chat/acme/auto_1/uploads");
    expect(JSON.parse(init.body as string)).toEqual({
      files: [
        { filename: "one.png", contentType: "image/png", byteSize: 3 },
        { filename: "two.webp", contentType: "image/webp", byteSize: 5 },
      ],
    });
    expect(fetchMock.mock.calls.slice(1).map(([put, request]) => [put, request.body])).toEqual([
      ["https://s3.example/a", files[0]],
      ["https://s3.example/b", files[1]],
    ]);
  });

  it("fails when storage refuses an image", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ uploads: [started("a")] }))
      .mockResolvedValueOnce(new Response(null, { status: 403 }));
    await expect(
      uploadWebChatImages(
        { ...target, files: [new File(["x"], "x.png", { type: "image/png" })] },
        fetchMock,
      ),
    ).rejects.toThrow("Upload failed with status 403");
  });
});
