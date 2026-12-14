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

import { createMemoryFileStorageAdapter } from "./memory";
import {
  createAdapterStoredFileStore,
  createGoSvcStoredFileStore,
  localFileStorageAdapter,
  readStoredFileBytes,
} from "./stored-file-store";

const file = {
  id: "file_1",
  organizationId: "org_1",
  storageProvider: "primary",
  storageKey: "organizations/org_1/workspace/files/file_1/a.json",
};

describe("createGoSvcStoredFileStore", () => {
  it("names the row to read and link, and the object to delete", async () => {
    const api = {
      read: vi.fn().mockResolvedValue(null),
      delete: vi.fn().mockResolvedValue(undefined),
      downloadUrl: vi.fn().mockResolvedValue({ url: "https://s3.example/a", expiresAt: null }),
    };
    const store = createGoSvcStoredFileStore(api);

    await expect(store.read(file)).resolves.toBeNull();
    expect(api.read).toHaveBeenCalledWith(
      { organizationId: "org_1", storedFileId: "file_1" },
      undefined,
    );

    await store.downloadUrl(file, { expiresInSeconds: 60 });
    expect(api.downloadUrl).toHaveBeenCalledWith({
      organizationId: "org_1",
      storedFileId: "file_1",
      expiresInSeconds: 60,
    });

    await store.delete(file);
    expect(api.delete).toHaveBeenCalledWith({
      organizationId: "org_1",
      storageProvider: "primary",
      storageKey: file.storageKey,
    });
  });
});

describe("createAdapterStoredFileStore", () => {
  it("reads and deletes by storage key", async () => {
    const adapter = createMemoryFileStorageAdapter();
    await adapter.put({ key: file.storageKey, body: Buffer.from("hi"), contentType: "text/plain" });
    const store = createAdapterStoredFileStore(adapter);

    const object = await store.read(file);
    await expect(new Response(object?.body).text()).resolves.toBe("hi");
    await store.delete(file);
    await expect(store.read(file)).resolves.toBeNull();
  });
});

describe("localFileStorageAdapter", () => {
  it("prefers the adapter a test passes and uses memory under test", () => {
    const adapter = createMemoryFileStorageAdapter();
    expect(localFileStorageAdapter(adapter)).toBe(adapter);
    expect(localFileStorageAdapter()).not.toBeNull();
  });
});

describe("readStoredFileBytes", () => {
  it("returns the bytes, or null when they are gone", async () => {
    const adapter = createMemoryFileStorageAdapter();
    await expect(readStoredFileBytes(file, { adapter })).resolves.toBeNull();
    await adapter.put({ key: file.storageKey, body: Buffer.from("hi"), contentType: "text/plain" });
    await expect(readStoredFileBytes(file, { adapter })).resolves.toEqual(Buffer.from("hi"));
  });
});
