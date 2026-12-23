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

import { organizationImages } from "./organization-images";

const file = new File(["image"], "banner.png", { type: "image/png" });

function respondWith(body: unknown, status: number) {
  const request = vi.fn<typeof fetch>(async () => Response.json(body, { status }));
  vi.stubGlobal("fetch", request);
  return request;
}

afterEach(() => vi.unstubAllGlobals());

describe("organizationImages", () => {
  it("stores the image in the organization and project, and returns its address", async () => {
    const url = "/api/orgs/acme/files/file_1";
    const request = respondWith({ file: { id: "file_1", url, filename: "banner.png" } }, 201);
    const images = organizationImages({ organizationSlug: "acme", projectId: "project_1" });

    await expect(images.upload(file)).resolves.toEqual({ url });

    const [address, init] = request.mock.calls[0]!;
    expect(address).toBe("/api/orgs/acme/files");
    const form = init?.body as FormData;
    expect(form.get("projectId")).toBe("project_1");
    expect((form.get("file") as File).name).toBe("banner.png");
  });

  it("tells the editor when the server finds the image too large", async () => {
    respondWith({ error: "file_upload_too_large" }, 413);
    const images = organizationImages({ organizationSlug: "acme" });

    await expect(images.upload(file)).rejects.toThrow("image_too_large");
  });

  it("fails with a general code when the server gives no reason", async () => {
    vi.stubGlobal("fetch", async () => new Response("Bad gateway", { status: 502 }));
    const images = organizationImages({ organizationSlug: "acme" });

    await expect(images.upload(file)).rejects.toThrow("image_upload_failed");
  });
});
