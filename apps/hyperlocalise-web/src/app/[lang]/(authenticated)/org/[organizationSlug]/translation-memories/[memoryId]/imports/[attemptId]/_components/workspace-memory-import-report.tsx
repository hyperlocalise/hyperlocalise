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
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { useFileProgress } from "@/hooks/use-file-progress";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  fetchTranslationMemory,
  translationMemoryQueryKey,
} from "@/lib/memory/translation-memory-query";
import { useOrgRouter } from "@/lib/navigation/use-org-router";
import type { MemoryImportChoices } from "@/packages/memories/reviewing-imports/memory-import";
import { MemoryImportReport } from "@/packages/memories/reviewing-imports/memory-import-report";
import { MemoryImportReportPlaceholder } from "@/packages/memories/reviewing-imports/memory-import-report-placeholder";
import { memoryImportReportMessages as messages } from "@/packages/memories/reviewing-imports/memory-import-report.messages";
import { memoryImportReviewMessages as reviewMessages } from "@/packages/memories/reviewing-imports/memory-import-review.messages";
import { isMemoryImportActive } from "@/packages/memories/tracking-imports/memory-import-status";

import {
  memoryImportAttemptsQueryKey,
  memoryImportHistoryHref,
} from "../../../_components/memory-import-attempts";
import { useStartMemoryImport } from "../../../_components/use-start-memory-import";

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

class ImportReportRequestError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ImportReportRequestError";
    this.status = status;
  }
}

/** Loads the report of an import or export, and runs what people do there. */
export function WorkspaceMemoryImportReport({
  organizationSlug,
  memoryId,
  attemptId,
  currentUserId,
  canWriteMemories,
}: {
  organizationSlug: string;
  memoryId: string;
  attemptId: string;
  currentUserId: string;
  canWriteMemories: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const router = useOrgRouter();
  const { client, loading } = useGoSvcClient();
  const startImport = useStartMemoryImport({ organizationSlug, memoryId });
  const correctedFile = useFileProgress<"file">();
  const attemptQuery = useQuery({
    queryKey: ["translation-memory-import-attempt", organizationSlug, memoryId, attemptId],
    enabled: !loading,
    queryFn: async ({ signal }) => {
      try {
        return await client.memory.importAttempts.get(organizationSlug, memoryId, attemptId, {
          signal,
        });
      } catch (error) {
        throw new ImportReportRequestError(
          typeof error === "object" &&
            error !== null &&
            "status" in error &&
            typeof error.status === "number"
            ? error.status
            : 500,
          error instanceof Error ? error.message : intl.formatMessage(messages.errorTitle),
        );
      }
    },
    refetchInterval: (query) => {
      const attempt = query.state.data?.memoryImportAttempt;
      if (!attempt || !isMemoryImportActive(attempt.status)) return false;
      // Someone is waiting for the preview to go on; an import can finish on its own.
      return attempt.mode === "preview" ? 1_500 : 3_000;
    },
  });
  const memoryQuery = useQuery({
    queryKey: translationMemoryQueryKey(organizationSlug, memoryId),
    queryFn: ({ signal }) =>
      fetchTranslationMemory({
        client,
        organizationSlug,
        memoryId,
        signal,
        fallbackMessage: intl.formatMessage(messages.errorDescription),
      }),
  });

  if (attemptQuery.isPending || attemptQuery.isError) {
    const { error } = attemptQuery;
    const unavailable =
      error instanceof ImportReportRequestError && [401, 403, 404].includes(error.status);
    return (
      <MemoryImportReportPlaceholder
        state={attemptQuery.isPending ? "loading" : unavailable ? "unavailable" : "failed"}
        onRetry={() => void attemptQuery.refetch()}
      />
    );
  }

  const { memoryImportAttempt: attempt, diagnostics } = attemptQuery.data;
  const memory = memoryQuery.data;
  const libraryHref = `/org/${organizationSlug}/translation-memories`;
  const memoryHref = `${libraryHref}/${memoryId}`;
  const canImport =
    canWriteMemories && memoryQuery.isSuccess && memory != null && memory.status !== "archived";

  const queueImport = async (
    input: { mode: "preview" | "apply"; previewedAt?: string } & Partial<MemoryImportChoices>,
    fallbackMessage: string,
  ) => {
    try {
      await client.memory.entries.queueImport(organizationSlug, memoryId, { attemptId, ...input });
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, fallbackMessage), { cause: error });
    }
  };
  const preview = async (choices: MemoryImportChoices) => {
    await queueImport(
      { mode: "preview", ...choices },
      intl.formatMessage(reviewMessages.previewFailed),
    );
    await attemptQuery.refetch();
  };
  const confirm = async (input: { previewedAt?: string }) => {
    try {
      await queueImport(
        { mode: "apply", ...input },
        intl.formatMessage(messages.importEntriesFailed),
      );
    } finally {
      void queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] });
      await attemptQuery.refetch();
    }
  };
  // Ends an import before anything is saved. The server also deletes a memory that was made for the
  // import, while nothing else uses it.
  const cancel = async () => {
    let memoryDeleted: boolean | undefined;
    try {
      ({ memoryDeleted } = await client.memory.entries.cancelImport(organizationSlug, memoryId, {
        attemptId,
      }));
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, intl.formatMessage(reviewMessages.cancelFailed)), {
        cause: error,
      });
    }
    void queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] });
    if (!memoryDeleted) {
      void queryClient.invalidateQueries({
        queryKey: memoryImportAttemptsQueryKey(organizationSlug, memoryId),
      });
    }
    // oxlint-disable-next-line hyperlocalise/no-success-toast -- People go on to another page.
    toast.success(intl.formatMessage(reviewMessages.cancelled));
    router.push(memoryDeleted ? libraryHref : memoryHref);
  };
  // A completed export's file, or the list of every change an import makes.
  const downloadFile = async (query: { report?: "skipped" } = {}) => {
    const failed = intl.formatMessage(messages.downloadFailed);
    try {
      const signed = await client.memory.importAttempts.downloadUrl(
        organizationSlug,
        memoryId,
        attemptId,
        {},
        query,
      );
      const response = await fetch(signed.url);
      if (!response.ok) throw new Error(failed);
      saveBlob(await response.blob(), signed.filename ?? `translation-memory.${attempt.format}`);
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, failed), { cause: error });
    }
  };
  const downloadJson = async () => {
    try {
      const report = await client.memory.importAttempts.report(
        organizationSlug,
        memoryId,
        attemptId,
      );
      saveBlob(report.blob, report.filename ?? `translation-memory-import-${attemptId}.json`);
    } catch (error) {
      throw new Error(intl.formatMessage(messages.downloadFailed), { cause: error });
    }
  };

  return (
    <MemoryImportReport
      memoryImport={attempt}
      diagnostics={diagnostics}
      memory={memory ?? null}
      canImport={canImport}
      canConfirm={canImport && attempt.createdByUserId === currentUserId}
      links={{
        memory: <OrgNavLink href={memoryHref} />,
        entries: (
          <OrgNavLink
            href={`${memoryHref}?origin=import&importBatchId=${encodeURIComponent(attempt.importBatchId)}`}
          />
        ),
        history: <OrgNavLink href={memoryImportHistoryHref(organizationSlug, memoryId)} />,
      }}
      onPreview={preview}
      onConfirm={confirm}
      onCancel={cancel}
      correctedProgress={correctedFile.progress.get("file")}
      onImportCorrected={(input) =>
        correctedFile.track("file", (onSent) => startImport({ ...input, onSent }))
      }
      onDownloadJson={downloadJson}
      onDownloadFile={() => downloadFile()}
      onDownloadSkipped={() => downloadFile({ report: "skipped" })}
    />
  );
}
