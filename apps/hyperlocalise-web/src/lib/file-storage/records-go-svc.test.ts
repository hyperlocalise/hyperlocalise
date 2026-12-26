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

const mocks = vi.hoisted(() => ({ create: vi.fn(), rows: vi.fn() }));

// The running app has no local adapter, so go-svc stores the file.
vi.mock("./stored-file-store", () => ({
  localFileStorageAdapter: () => null,
  getStoredFileStore: vi.fn(),
}));
vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ storedFile: { create: mocks.create } }),
}));
vi.mock("@/lib/database/client", async () => ({
  schema: await import("@/lib/database/schema"),
  db: { select: () => ({ from: () => ({ where: () => ({ limit: mocks.rows }) }) }) },
}));

import { createStoredFile } from "./records";

const input = {
  organizationId: "org_1",
  role: "output" as const,
  sourceKind: "job_output" as const,
  filename: "fr.json",
  contentType: "application/json",
  content: Buffer.from("{}"),
};

beforeEach(() => {
  mocks.create.mockReset().mockResolvedValue({ id: "file_1" });
  mocks.rows.mockReset();
});

describe("createStoredFile through go-svc", () => {
  it("asks for S3 and returns the row go-svc wrote", async () => {
    const row = { id: "file_1", storageProvider: "primary" };
    mocks.rows.mockResolvedValue([row]);

    await expect(createStoredFile(input)).resolves.toBe(row);
    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: "org_1",
        projectId: null,
        storageProvider: "s3",
        filename: "fr.json",
        metadata: {},
      }),
    );
  });

  it("fails when the row is missing", async () => {
    mocks.rows.mockResolvedValue([]);
    await expect(createStoredFile(input)).rejects.toThrow("no row returned");
  });
});
