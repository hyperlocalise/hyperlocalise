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
import type { MemoryInterchangeAttempt } from "@/lib/go-svc/go-svc-client.types";
import type { MemoryImport } from "@/packages/memories/reviewing-imports/memory-import";

/** The import as go-svc sends it, for the person `user-1`. */
export function goSvcImportAttempt(memoryImport: MemoryImport): MemoryInterchangeAttempt {
  return {
    ...memoryImport,
    organizationId: "org-1",
    createdByUserId: "user-1",
    importBatchId: memoryImport.id,
    diagnosticsExpiresAt: null,
    retentionPolicy: "indefinite",
  };
}
