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
import { observer } from "mobx-react-lite";
import { EraserIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { tmEntryExplorerMessages as messages } from "./tm-entry-explorer.messages";
import { fetchTmEntryReviewSummary, tmEntryReviewSummaryQueryKey } from "./tm-entry-review";
import { useTmEntryListUrlState } from "./use-tm-entry-list-url-state";
import type { TranslationMemoryDetailStore } from "../store/translation-memory-detail-store";

/**
 * Clean up actions for a translation memory. Review drafts opens the Drafts tab;
 * the delete actions ask for confirmation in the entry list, then delete every
 * matching entry, not only the ones on screen.
 */
export const TmEntryCleanupMenu = observer(function TmEntryCleanupMenu({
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
  const pending = summaryQuery.data?.pending ?? 0;
  const rejected = summaryQuery.data?.rejected ?? 0;
  const sameAsSource = summaryQuery.data?.sameAsSource ?? 0;

  if (!canReview && !canDelete) {
    return null;
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button type="button" variant="outline" size="sm" className="gap-1.5" />}
      >
        <EraserIcon className="size-3.5" />
        <FormattedMessage {...messages.cleanupLabel} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-64">
        <DropdownMenuItem
          disabled={pending === 0}
          onClick={() => updateState({ reviewStatus: "pending", sameAsSource: undefined })}
        >
          <FormattedMessage {...messages.cleanupDrafts} values={{ count: pending }} />
        </DropdownMenuItem>
        {canDelete ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              disabled={rejected === 0}
              onClick={() =>
                store.requestCleanup({
                  kind: "rejected",
                  filters: { reviewStatus: "rejected" },
                  count: rejected,
                })
              }
            >
              <FormattedMessage {...messages.cleanupRejected} values={{ count: rejected }} />
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              disabled={sameAsSource === 0}
              onClick={() =>
                store.requestCleanup({
                  kind: "sameAsSource",
                  filters: { sameAsSource: "true" },
                  count: sameAsSource,
                })
              }
            >
              <FormattedMessage
                {...messages.cleanupSameAsSource}
                values={{ count: sameAsSource }}
              />
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
