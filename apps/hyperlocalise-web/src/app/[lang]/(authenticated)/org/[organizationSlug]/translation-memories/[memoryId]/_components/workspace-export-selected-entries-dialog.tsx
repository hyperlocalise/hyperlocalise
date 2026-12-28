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
import { useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { saveGoSvcDownload } from "@/lib/go-svc/save-go-svc-download";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { memoryExportMetadataParam } from "@/lib/memory/interchange-formats";
import { ExportSelectedEntriesDialog } from "@/packages/memories/exporting-entries/export-selected-entries-dialog";
import { exportSelectedEntriesDialogMessages as messages } from "@/packages/memories/exporting-entries/export-selected-entries-dialog.messages";
import type { MemoryExportFile } from "@/packages/memories/exporting-entries/memory-export";

import { exportMemoryEntries } from "./export-memory-entries";
import { memoryImportAttemptsQueryKey } from "./memory-import-attempts";
import type { TmEntryBulkTarget } from "./tm-entry-review";

export type MemoryExportSelection = {
  target: TmEntryBulkTarget;
  count: number;
  /** All entries have one source and one target locale, which an XLIFF file needs. */
  onePair: boolean;
};

/** Exports the selected entries, waits for the file and downloads it. */
export function WorkspaceExportSelectedEntriesDialog({
  organizationSlug,
  memoryId,
  selection,
  onExported,
  onClose,
}: {
  organizationSlug: string;
  memoryId: string;
  selection: MemoryExportSelection;
  onExported: (count: number) => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();

  const exportSelection = async ({ format, metadata }: MemoryExportFile, signal: AbortSignal) => {
    try {
      const { count, ...file } = await exportMemoryEntries({
        client,
        organizationSlug,
        memoryId,
        target: selection.target,
        format,
        metadata: memoryExportMetadataParam(metadata),
        fallbackMessage: intl.formatMessage(messages.failed),
        signal,
      });
      if (signal.aborted) return;
      saveGoSvcDownload(file, file.filename);
      onExported(count);
    } finally {
      void queryClient.invalidateQueries({
        queryKey: memoryImportAttemptsQueryKey(organizationSlug, memoryId),
      });
    }
  };

  return (
    <ExportSelectedEntriesDialog
      count={selection.count}
      onePair={selection.onePair}
      onExport={exportSelection}
      onClose={onClose}
    />
  );
}
