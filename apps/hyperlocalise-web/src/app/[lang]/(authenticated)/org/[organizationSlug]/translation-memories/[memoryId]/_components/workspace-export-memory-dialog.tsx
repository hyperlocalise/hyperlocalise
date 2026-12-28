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
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { memoryExportMetadataParam } from "@/lib/memory/interchange-formats";
import { ExportMemoryDialog } from "@/packages/memories/exporting-entries/export-memory-dialog";
import { exportMemoryDialogMessages as messages } from "@/packages/memories/exporting-entries/export-memory-dialog.messages";
import {
  exportedLocalePair,
  initialMemoryExportOptions,
  type MemoryExportOptions,
} from "@/packages/memories/exporting-entries/memory-export";

import { memoryImportAttemptsQueryKey, memoryImportReportHref } from "./memory-import-attempts";
import { TM_ENTRY_SEARCH_QUERY_KEY } from "./tm-entry-search";

/** Exports a memory and opens the report, which has the file once it is ready. */
export function WorkspaceExportMemoryDialog({
  organizationSlug,
  memoryId,
  localeCoverage,
  open,
  onClose,
}: {
  organizationSlug: string;
  memoryId: string;
  localeCoverage: string[];
  open: boolean;
  onClose: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { client, loading } = useGoSvcClient();
  const [options, setOptions] = useState(() => initialMemoryExportOptions(localeCoverage));
  const { reviewStatus } = options;
  const pair = exportedLocalePair(options);

  /** How many entries the export would hold now, for the whole memory or one locale pair. */
  const estimate = useQuery({
    // Under the entries key, so an entry change refreshes the estimate too.
    queryKey: [
      TM_ENTRY_SEARCH_QUERY_KEY,
      organizationSlug,
      memoryId,
      "export-estimate",
      reviewStatus,
      pair?.sourceLocale ?? null,
      pair?.targetLocale ?? null,
    ],
    enabled: open && !loading,
    queryFn: async ({ signal }) => {
      const page = await client.memory.entries.list(
        organizationSlug,
        memoryId,
        { limit: 1, ...pair, ...(reviewStatus === "all" ? {} : { reviewStatus }) },
        { signal },
      );
      return page.total;
    },
  });

  const exportMemory = async ({ format, metadata }: MemoryExportOptions) => {
    try {
      const { attemptId } = await client.memory.entries.createExport(organizationSlug, memoryId, {
        format,
        reviewStatus,
        metadata: memoryExportMetadataParam(metadata),
        ...pair,
      });
      void queryClient.invalidateQueries({
        queryKey: memoryImportAttemptsQueryKey(organizationSlug, memoryId),
      });
      router.push(memoryImportReportHref(organizationSlug, memoryId, attemptId));
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.exportFailed)), {
        cause: error,
      });
    }
  };

  return (
    <ExportMemoryDialog
      open={open}
      options={options}
      onOptionsChange={setOptions}
      localeCoverage={localeCoverage}
      estimate={estimate.data ?? (estimate.isError ? "failed" : "loading")}
      onExport={exportMemory}
      onClose={onClose}
    />
  );
}
