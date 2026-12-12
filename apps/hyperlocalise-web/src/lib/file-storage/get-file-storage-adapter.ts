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
import { createMemoryFileStorageAdapter } from "./memory";

import type { FileStorageAdapter } from "./types";

const isTestEnv = process.env.VITEST === "true" || process.env.NODE_ENV === "test";

let adapter: FileStorageAdapter | null = null;

/**
 * The in-memory store tests read and write stored files through. Outside tests every
 * stored file's bytes go through go-svc (`getStoredFileStore`, `createStoredFile`), which
 * reads and writes the store each row's `storageProvider` names.
 */
export function getFileStorageAdapter(): FileStorageAdapter {
  if (!isTestEnv) {
    throw new Error("Stored file bytes go through go-svc outside tests.");
  }
  adapter ??= createMemoryFileStorageAdapter();
  return adapter;
}
