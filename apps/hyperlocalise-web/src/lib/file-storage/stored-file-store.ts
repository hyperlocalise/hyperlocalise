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
import type { GoSvcStoredFileApi } from "@/lib/go-svc/go-svc-stored-file-api";

import { getFileStorageAdapter } from "./get-file-storage-adapter";
import type { FileStorageAdapter, GetStoredObjectResult } from "./types";

/**
 * The columns that find a stored file's bytes. go-svc reads the row itself and picks the
 * store from `storage_provider`; the key is only used by the in-memory store in tests.
 */
export type StoredFileLocator = {
  id: string;
  organizationId: string;
  storageKey: string;
};

/** A stored file's object, for removing bytes after the row is gone. */
export type StoredFileObjectLocator = StoredFileLocator & { storageProvider: string };

export type StoredFileDownloadLink = {
  url: string;
  /** Null for an older Vercel Blob file, whose link does not expire. */
  expiresAt: string | null;
};

/** Reads, removes and links stored file bytes. Rows stay with the caller. */
export type StoredFileStore = {
  read(
    file: StoredFileLocator,
    options?: { signal?: AbortSignal },
  ): Promise<GetStoredObjectResult | null>;
  delete(file: StoredFileObjectLocator): Promise<void>;
  downloadUrl(
    file: StoredFileLocator,
    options?: { expiresInSeconds?: number },
  ): Promise<StoredFileDownloadLink | null>;
};

const isTestEnv = process.env.VITEST === "true" || process.env.NODE_ENV === "test";

export function createGoSvcStoredFileStore(
  api: Pick<GoSvcStoredFileApi, "read" | "delete" | "downloadUrl">,
): StoredFileStore {
  const ref = (file: StoredFileLocator) => ({
    organizationId: file.organizationId,
    storedFileId: file.id,
  });
  return {
    async read(file, options) {
      const object = await api.read(ref(file), options);
      if (!object) return null;
      return { body: object.body, contentType: object.contentType, etag: object.etag };
    },
    delete: (file) =>
      api.delete({
        organizationId: file.organizationId,
        storageProvider: file.storageProvider,
        storageKey: file.storageKey,
      }),
    downloadUrl: (file, options) =>
      api.downloadUrl({ ...ref(file), expiresInSeconds: options?.expiresInSeconds }),
  };
}

/** A store over an object adapter, keyed by storage key. Tests use it with the memory adapter. */
export function createAdapterStoredFileStore(adapter: FileStorageAdapter): StoredFileStore {
  return {
    read: (file) => adapter.get({ keyOrUrl: file.storageKey }),
    delete: (file) => adapter.delete({ keyOrUrl: file.storageKey }),
    async downloadUrl(file) {
      const url = await adapter.getSignedUrl({ keyOrUrl: file.storageKey });
      return url ? { url, expiresAt: null } : null;
    },
  };
}

/**
 * The object adapter to write through instead of go-svc: the one a test passed, or the
 * in-memory adapter under test. Null in the running app, where go-svc stores every file.
 */
export function localFileStorageAdapter(adapter?: FileStorageAdapter): FileStorageAdapter | null {
  if (adapter) return adapter;
  return isTestEnv ? getFileStorageAdapter() : null;
}

let goSvcStore: StoredFileStore | null = null;

/**
 * The go-svc store, loading the server client on first use: importing it reads the
 * server env, which modules that only import this file should not need.
 */
function lazyGoSvcStoredFileStore(): StoredFileStore {
  let store: Promise<StoredFileStore> | null = null;
  const load = () =>
    (store ??= import("@/lib/go-svc/go-svc-server-client").then(({ createGoSvcServerClient }) =>
      createGoSvcStoredFileStore(createGoSvcServerClient().storedFile),
    ));
  return {
    read: async (file, options) => (await load()).read(file, options),
    delete: async (file) => (await load()).delete(file),
    downloadUrl: async (file, options) => (await load()).downloadUrl(file, options),
  };
}

/**
 * The stored file store. Pass a test adapter to read from it instead of go-svc.
 */
export function getStoredFileStore(adapter?: FileStorageAdapter): StoredFileStore {
  if (adapter) return createAdapterStoredFileStore(adapter);
  if (isTestEnv) return createAdapterStoredFileStore(getFileStorageAdapter());
  goSvcStore ??= lazyGoSvcStoredFileStore();
  return goSvcStore;
}

/** Reads a stored file's bytes, or null when they are gone. */
export async function readStoredFileBytes(
  file: StoredFileLocator,
  options: { adapter?: FileStorageAdapter; signal?: AbortSignal } = {},
): Promise<Buffer | null> {
  const object = await getStoredFileStore(options.adapter).read(file, { signal: options.signal });
  if (!object) return null;
  return Buffer.from(await new Response(object.body).arrayBuffer());
}
