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
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useSelectionResult } from "@/components/ui/selection-result";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  fetchTranslationMemory,
  translationMemoryQueryKey,
} from "@/lib/memory/translation-memory-query";
import { DeleteMemoryEntriesDialog } from "@/packages/memories/deleting-entries/delete-memory-entries-dialog";
import { exportSelectedEntriesDialogMessages as exportMessages } from "@/packages/memories/exporting-entries/export-selected-entries-dialog.messages";
import {
  countOrphans,
  shownOrphanReason,
  type OrphanReason,
} from "@/packages/memories/finding-orphans/orphans";
import { OrphansPage } from "@/packages/memories/finding-orphans/orphans-page";
import { orphansPageMessages as messages } from "@/packages/memories/finding-orphans/orphans-page.messages";

import {
  bulkDeleteTmEntries,
  tmEntryReviewSummaryQueryKey,
  type TmEntryBulkTarget,
} from "../../_components/tm-entry-review";
import { TM_ENTRY_SEARCH_QUERY_KEY } from "../../_components/tm-entry-search";
import {
  WorkspaceExportSelectedEntriesDialog,
  type MemoryExportSelection,
} from "../../_components/workspace-export-selected-entries-dialog";
import { workspaceMemoryEntriesMessages as entriesMessages } from "../../_components/workspace-memory-entries.messages";

const PAGE_SIZE = 50;
const NONE: ReadonlySet<string> = new Set();

/** The entries of a memory whose source text no project has any more, to delete or to keep. */
export function WorkspaceOrphansPage({
  organizationSlug,
  memoryId,
}: {
  organizationSlug: string;
  memoryId: string;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const [chosenReason, setChosenReason] = useState<OrphanReason | null>(null);
  const [language, setLanguage] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState(NONE);
  const [isEverySelected, setEverySelected] = useState(false);
  const [isAsking, setAsking] = useState(false);
  const [exportSelection, setExportSelection] = useState<MemoryExportSelection | null>(null);
  const [deleted, setDeleted] = useState(0);
  const [isStopping, setStopping] = useState(false);
  const deleting = useRef<{ abort: AbortController; deleted: number } | null>(null);
  const listFailure = useFailureNotice();
  const deleteFailure = useFailureNotice();
  const result = useSelectionResult();

  const memoryQuery = useQuery({
    queryKey: translationMemoryQueryKey(organizationSlug, memoryId),
    enabled: !loading,
    queryFn: ({ signal }) =>
      fetchTranslationMemory({
        client,
        organizationSlug,
        memoryId,
        signal,
        fallbackMessage: intl.formatMessage(messages.loadFailed),
      }),
  });
  const memory = memoryQuery.data;
  const canDelete = memory?.capabilities?.bulk_mutation.allowed ?? false;
  const canExport = memory?.capabilities?.export.allowed ?? false;
  const orphansKey = ["translation-memory-orphans", organizationSlug, memoryId];
  // Looking for the entries reads the whole memory, so the lists stay until something is deleted.
  const fresh = { staleTime: Infinity, gcTime: 0 };
  const countsQuery = useQuery({
    queryKey: [...orphansKey, "counts"],
    enabled: !loading && canDelete,
    queryFn: ({ signal }) =>
      withGoSvcErrorReason(
        client.memory.entries.orphanCounts(organizationSlug, memoryId, { signal }),
      ),
    ...fresh,
  });
  const counts = countsQuery.data?.counts ?? null;
  const reason = counts ? shownOrphanReason(counts, chosenReason) : null;
  const listQuery = useInfiniteQuery({
    queryKey: [...orphansKey, "list", reason, language],
    enabled: reason !== null,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      withGoSvcErrorReason(
        client.memory.entries.orphans(
          organizationSlug,
          memoryId,
          {
            reason: reason!,
            targetLocale: language ?? undefined,
            cursor: pageParam,
            limit: PAGE_SIZE,
          },
          { signal },
        ),
      ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    ...fresh,
  });
  const { data } = listQuery;
  const orphans = useMemo(() => data?.pages.flatMap((page) => page.orphans) ?? null, [data]);

  const total = counts && reason ? countOrphans(counts, reason, language) : 0;
  const chosen = (orphans ?? []).filter(
    ({ entry }) => isEverySelected || selectedIds.has(entry.id),
  );
  const count = isEverySelected ? total : selectedIds.size;
  const chosenEntries = chosen.map(({ entry }) => entry);
  const filters = { targetLocale: language ?? undefined };
  const target: TmEntryBulkTarget =
    isEverySelected && reason
      ? { kind: "matching", filters: { ...filters, orphan: reason } }
      : { kind: "entries", entries: chosenEntries };

  const clearSelection = () => {
    setSelectedIds(NONE);
    setEverySelected(false);
    listFailure.clear();
  };
  const showList = (change: () => void) => {
    clearSelection();
    result.clear();
    change();
  };
  const openExport = () =>
    setExportSelection({
      target,
      count,
      onePair:
        !isEverySelected &&
        new Set(chosenEntries.map((entry) => `${entry.sourceLocale} ${entry.targetLocale}`))
          .size === 1,
    });
  /** The memory's own page counts and lists its entries again when people go back to it. */
  const reload = async () => {
    for (const queryKey of [
      [TM_ENTRY_SEARCH_QUERY_KEY, organizationSlug, memoryId],
      tmEntryReviewSummaryQueryKey(organizationSlug, memoryId),
      translationMemoryQueryKey(organizationSlug, memoryId),
    ]) {
      void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
    }
    // The first page only: the others may start at an entry that is gone.
    queryClient.removeQueries({ queryKey: [...orphansKey, "list"], type: "inactive" });
    await queryClient.resetQueries({ queryKey: orphansKey });
  };

  const deletion = useMutation({
    mutationFn: () => {
      const run = { abort: new AbortController(), deleted: 0 };
      deleting.current = run;
      setDeleted(0);
      setStopping(false);
      deleteFailure.clear();
      listFailure.clear();
      result.clear();
      return bulkDeleteTmEntries({
        client,
        organizationSlug,
        memoryId,
        target,
        fallbackMessage: intl.formatMessage(entriesMessages.bulkDeleteFailed),
        onProgress: (done) => {
          run.deleted = done;
          setDeleted(done);
        },
        signal: run.abort.signal,
      });
    },
    onSuccess: ({ deleted: done, stopped }) => {
      setAsking(false);
      clearSelection();
      result.show(
        stopped
          ? {
              reasons: [intl.formatMessage(entriesMessages.bulkDeleteStopped, { count: done })],
            }
          : { title: intl.formatMessage(entriesMessages.bulkDeleted, { count: done }) },
      );
      return reload();
    },
    onError: (error) => {
      const title = intl.formatMessage(entriesMessages.bulkDeleteFailed);
      const done = deleting.current?.deleted ?? 0;
      if (done === 0) {
        deleteFailure.show(title, error);
        return;
      }
      // What went before the error is gone, so the list starts again.
      setAsking(false);
      clearSelection();
      listFailure.show(
        title,
        intl.formatMessage(entriesMessages.bulkDeleteInterrupted, {
          count: done,
          reason: error.message,
        }),
      );
      return reload();
    },
  });

  const error = memoryQuery.error ?? (counts ? null : countsQuery.error);
  return (
    <>
      <OrphansPage
        memory={memory ? { name: memory.name, canDelete } : null}
        counts={counts}
        reason={reason}
        onReasonChange={(next) =>
          showList(() => {
            setChosenReason(next);
            setLanguage(null);
          })
        }
        language={language}
        onLanguageChange={(next) => showList(() => setLanguage(next))}
        loadError={error?.message}
        isRetrying={memoryQuery.isFetching || countsQuery.isFetching}
        onRetry={() => void (memoryQuery.error ? memoryQuery.refetch() : countsQuery.refetch())}
        memoryLink={
          <OrgNavLink href={`/org/${organizationSlug}/translation-memories/${memoryId}`} />
        }
        orphans={orphans}
        listError={orphans ? null : listQuery.error}
        onRetryList={() => void listQuery.refetch()}
        onShowMore={
          listQuery.hasNextPage
            ? async () => {
                const next = await listQuery.fetchNextPage();
                if (next.isFetchNextPageError) {
                  listFailure.show(intl.formatMessage(entriesMessages.moreFailed), next.error);
                }
              }
            : undefined
        }
        isLoadingMore={listQuery.isFetchingNextPage}
        selectedIds={isEverySelected ? new Set(chosenEntries.map(({ id }) => id)) : selectedIds}
        onSelect={(ids, selected) => {
          // Taking one off "every entry" leaves the ones on show.
          const next = new Set(
            isEverySelected ? (orphans ?? []).map(({ entry }) => entry.id) : selectedIds,
          );
          for (const id of ids) {
            if (selected) next.add(id);
            else next.delete(id);
          }
          setEverySelected(false);
          setSelectedIds(next);
        }}
        isEverySelected={isEverySelected}
        onSelectEvery={() => setEverySelected(true)}
        onClearSelection={clearSelection}
        onExport={canExport ? openExport : undefined}
        onDelete={() => setAsking(true)}
        busy={deletion.isPending}
        failure={listFailure.notice}
        result={result}
      />
      <DeleteMemoryEntriesDialog
        // The export opens over this dialog, which comes back when it closes.
        open={isAsking && exportSelection === null}
        reason={isEverySelected ? "matching" : "selected"}
        count={count}
        total={total}
        entries={chosenEntries}
        filters={isEverySelected ? filters : null}
        pending={deletion.isPending}
        progress={
          deletion.isPending && isEverySelected
            ? {
                completed: deleted,
                isStopping,
                onStop: () => {
                  setStopping(true);
                  deleting.current?.abort.abort();
                },
              }
            : null
        }
        failure={deleteFailure.notice}
        onExport={canExport ? openExport : undefined}
        onDelete={() => deletion.mutate()}
        onClose={() => {
          setAsking(false);
          deleteFailure.clear();
        }}
      />
      {exportSelection ? (
        <WorkspaceExportSelectedEntriesDialog
          organizationSlug={organizationSlug}
          memoryId={memoryId}
          selection={exportSelection}
          onExported={(exported) =>
            result.show({ title: intl.formatMessage(exportMessages.done, { count: exported }) })
          }
          onClose={() => setExportSelection(null)}
        />
      ) : null}
    </>
  );
}
