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
"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import type {
  MemoryEntryDetailResponse,
  MemoryProjectRecord,
} from "@/api/routes/memory/memory.schema";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type {
  MemoryEntryChanges,
  MemoryEntrySaveResult,
} from "@/packages/memories/editing-entries/memory-entry-details";
import { MemoryEntrySheet } from "@/packages/memories/editing-entries/memory-entry-sheet";
import { memoryEntrySheetMessages as messages } from "@/packages/memories/editing-entries/memory-entry-sheet.messages";

import {
  fetchTmEntryDetail,
  isStaleMemoryEntryError,
  tmEntryDetailQueryKey,
} from "./tm-entry-detail";
import { tmEntryReviewSummaryQueryKey } from "./tm-entry-review";
import { TM_ENTRY_SEARCH_QUERY_KEY } from "./tm-entry-search";

/** Loads one entry for its panel, and saves and restores it. */
export function WorkspaceMemoryEntrySheet({
  organizationSlug,
  memoryId,
  entryId,
  open,
  ...props
}: {
  organizationSlug: string;
  memoryId: string;
  entryId: string | null;
  localeCoverage: string[];
  /** The projects that use the memory, to name the one the entry came from. */
  projects?: MemoryProjectRecord[];
  canEdit: boolean;
  /** Reviewers who cannot edit the memory can still change an entry's review state. */
  canReview: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenVariant: (entryId: string) => void;
  startInEditMode?: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const detailQuery = useQuery({
    queryKey: entryId ? tmEntryDetailQueryKey(organizationSlug, memoryId, entryId) : ["idle"],
    enabled: Boolean(open && entryId),
    queryFn: ({ signal }) =>
      fetchTmEntryDetail({
        client: goSvcClient,
        organizationSlug,
        memoryId,
        entryId: entryId ?? "",
        signal,
        fallbackMessage: intl.formatMessage(messages.error),
      }),
  });

  const detail = detailQuery.data;

  /** Shows an entry's new state here, and has the list and the draft count read it again. */
  async function showSaved(body: MemoryEntryDetailResponse) {
    if (entryId) {
      queryClient.setQueryData(tmEntryDetailQueryKey(organizationSlug, memoryId, entryId), body);
    }
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: [TM_ENTRY_SEARCH_QUERY_KEY, organizationSlug, memoryId],
      }),
      queryClient.invalidateQueries({
        queryKey: tmEntryReviewSummaryQueryKey(organizationSlug, memoryId),
      }),
    ]);
  }

  /** Someone else may have saved the entry first, which the panel asks people about. */
  async function change(
    fallbackMessage: string,
    request: (entryId: string, current: MemoryEntryDetailResponse) => Promise<unknown>,
  ): Promise<MemoryEntrySaveResult> {
    if (!detail || !entryId) {
      throw new Error(fallbackMessage);
    }
    let body: MemoryEntryDetailResponse;
    try {
      body = (await request(entryId, detail)) as MemoryEntryDetailResponse;
    } catch (error) {
      if (isStaleMemoryEntryError(error)) return "stale";
      throw new Error(goSvcErrorMessage(error, fallbackMessage), { cause: error });
    }
    await showSaved(body);
    return "saved";
  }

  const save = ({ reviewStatus, content }: MemoryEntryChanges) =>
    change(intl.formatMessage(messages.saveFailed), (id, { memoryEntry }) => {
      const { context, ...texts } = content ?? { context: "" };
      const { context: _context, ...metadata } = memoryEntry.metadata;
      return goSvcClient.memory.entries.update(organizationSlug, memoryId, id, {
        expectedVersion: memoryEntry.version,
        reviewStatus,
        ...(content
          ? { ...texts, metadata: { ...metadata, ...(context ? { context } : {}) } }
          : {}),
      });
    });

  const restore = (version: number) =>
    change(intl.formatMessage(messages.restoreFailed), (id, { memoryEntry }) =>
      goSvcClient.memory.entries.restore(organizationSlug, memoryId, id, {
        version,
        expectedVersion: memoryEntry.version,
      }),
    );

  return (
    <MemoryEntrySheet
      {...props}
      open={open}
      entryId={entryId}
      detail={detail}
      isLoading={detailQuery.isLoading}
      isFetching={detailQuery.isFetching}
      isError={detailQuery.isError}
      onRetry={() => void detailQuery.refetch()}
      onSave={save}
      onRestore={restore}
    />
  );
}
