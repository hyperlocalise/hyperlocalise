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

import { observer } from "mobx-react-lite";
import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  MemoryCleanupSubmenu,
  type MemoryCleanupKind,
} from "@/packages/memories/deleting-entries/memory-cleanup-submenu";

import type { TmEntryBulkFilters } from "../store/tm-entry-list-state";
import type { TranslationMemoryDetailStore } from "../store/translation-memory-detail-store";
import { fetchTmEntryReviewSummary, tmEntryReviewSummaryQueryKey } from "./tm-entry-review";
import { useTmEntryListUrlState } from "./use-tm-entry-list-url-state";
import { workspaceMemoryEntriesMessages as messages } from "./workspace-memory-entries.messages";

const CLEANUP_FILTERS = {
  rejected: { reviewStatus: "rejected" },
  sameAsSource: { sameAsSource: "true" },
} satisfies Record<MemoryCleanupKind, TmEntryBulkFilters>;

/**
 * Clean up actions for a translation memory. Review drafts opens the Drafts tab; the delete actions
 * ask for confirmation in the entry list, then delete every matching entry, not only the ones on
 * screen.
 */
export const WorkspaceMemoryCleanupSubmenu = observer(function WorkspaceMemoryCleanupSubmenu({
  organizationSlug,
  memoryId,
  store,
  canReview,
  canDelete,
}: {
  organizationSlug: string;
  memoryId: string;
  store: TranslationMemoryDetailStore;
  canReview: boolean;
  canDelete: boolean;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const { updateState } = useTmEntryListUrlState();
  const summaryQuery = useQuery({
    queryKey: tmEntryReviewSummaryQueryKey(organizationSlug, memoryId),
    queryFn: ({ signal }) =>
      fetchTmEntryReviewSummary({
        client: goSvcClient,
        organizationSlug,
        memoryId,
        signal,
        fallbackMessage: intl.formatMessage(messages.error),
      }),
  });

  if (!canReview && !canDelete) {
    return null;
  }

  return (
    <MemoryCleanupSubmenu
      counts={{
        pending: summaryQuery.data?.pending ?? 0,
        rejected: summaryQuery.data?.rejected ?? 0,
        sameAsSource: summaryQuery.data?.sameAsSource ?? 0,
      }}
      canDelete={canDelete}
      onReviewDrafts={() => updateState({ reviewStatus: "pending", sameAsSource: undefined })}
      differingTextsLink={
        canReview ? (
          <OrgNavLink href={`/org/${organizationSlug}/translation-memories/${memoryId}/clean-up`} />
        ) : undefined
      }
      orphansLink={
        <OrgNavLink href={`/org/${organizationSlug}/translation-memories/${memoryId}/orphans`} />
      }
      onDelete={(kind, count) =>
        store.requestCleanup({ kind, count, filters: CLEANUP_FILTERS[kind] })
      }
    />
  );
});
