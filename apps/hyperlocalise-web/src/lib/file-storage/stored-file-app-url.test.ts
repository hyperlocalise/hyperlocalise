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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { downloadUrlMock, limitMock } = vi.hoisted(() => ({
  downloadUrlMock: vi.fn(),
  limitMock: vi.fn(),
}));

vi.mock("./stored-file-store", () => ({
  getStoredFileStore: () => ({ downloadUrl: downloadUrlMock }),
}));

vi.mock("@/lib/database/client", () => ({
  db: { select: () => ({ from: () => ({ where: () => ({ limit: limitMock }) }) }) },
  schema: { organizations: { id: "id", slug: "slug" } },
}));

import { storedFileAppUrlFor } from "./stored-file-app-url";

const file = {
  id: "file_1",
  organizationId: "org_1",
  storageKey: "organizations/org_1/workspace/files/file_1/a.json",
};

describe("storedFileAppUrlFor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("links to the app route", async () => {
    await expect(storedFileAppUrlFor(file, "acme")).resolves.toBe("/api/orgs/acme/files/file_1");

    limitMock.mockResolvedValueOnce([{ slug: "acme" }]);
    await expect(storedFileAppUrlFor(file)).resolves.toBe("/api/orgs/acme/files/file_1");
    expect(downloadUrlMock).not.toHaveBeenCalled();
  });

  it("signs a link for an organization without a slug", async () => {
    limitMock.mockResolvedValueOnce([{ slug: null }]);
    downloadUrlMock.mockResolvedValueOnce({ url: "https://s3.example/signed", expiresAt: null });
    await expect(storedFileAppUrlFor(file)).resolves.toBe("https://s3.example/signed");
    expect(downloadUrlMock).toHaveBeenCalledWith(file, { expiresInSeconds: 3600 });
  });

  it("fails when the file is gone", async () => {
    limitMock.mockResolvedValueOnce([{ slug: null }]);
    downloadUrlMock.mockResolvedValueOnce(null);
    await expect(storedFileAppUrlFor(file)).rejects.toThrow("no retrievable URL");
  });
});
