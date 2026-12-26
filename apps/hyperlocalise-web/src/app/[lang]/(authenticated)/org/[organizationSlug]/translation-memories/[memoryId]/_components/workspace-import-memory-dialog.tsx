"use client";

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
import { useFileProgress } from "@/hooks/use-file-progress";
import { ImportMemoryDialog } from "@/packages/memories/importing-entries/import-memory-dialog";

import { useStartMemoryImport } from "./use-start-memory-import";

/** Uploads a file for a memory and opens the report, where people review the import. */
export function WorkspaceImportMemoryDialog({
  organizationSlug,
  memoryId,
  open,
  onImported,
  onClose,
}: {
  organizationSlug: string;
  memoryId: string;
  open: boolean;
  onImported: () => Promise<unknown>;
  onClose: () => void;
}) {
  const startImport = useStartMemoryImport({ organizationSlug, memoryId });
  const { progress, track } = useFileProgress<"file">();
  return (
    <ImportMemoryDialog
      progress={progress.get("file")}
      open={open}
      onImport={async (file) => {
        await track("file", (onSent) => startImport({ file, onSent }));
        // The dialog closes now, while the entries load again.
        void onImported();
      }}
      onClose={onClose}
    />
  );
}
