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
import { useEffect, useRef } from "react";
import { useIntl } from "react-intl";

import type { IssueBulkActionBody } from "@/api/routes/issues/issues-bulk.schema";
import { toastBulkResult } from "@/components/ui/bulk-result-toast";
import type { OperationProgressProps } from "@/components/ui/operation-progress";
import { useBulkRun } from "@/hooks/use-bulk-run";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { issueBulkActionBarMessages as messages } from "./issue-bulk-action-bar.messages";

/** Small enough that the count moves often; each issue is saved on its own, so a split is safe. */
const ISSUES_PER_REQUEST = 10;

export function useIssueBulkActions({
  organizationSlug,
  onSettled,
}: {
  organizationSlug: string;
  /** Called with the issues that still need the change, so they can stay selected. */
  onSettled: (remainingIssueIds: string[]) => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const bulkRun = useBulkRun<"update">();

  // The list can change during a run, so its end must use the selection as it is by then.
  const onSettledRef = useRef(onSettled);
  useEffect(() => {
    onSettledRef.current = onSettled;
  }, [onSettled]);

  const runBulkAction = async (body: IssueBulkActionBody) => {
    let updated = 0;
    const result = await bulkRun.run("update", {
      items: body.issues,
      batchSize: ISSUES_PER_REQUEST,
      run: async (issues) => {
        const { bulkAction } = await goSvcClient.issueSheet.bulkActions(organizationSlug, {
          ...body,
          issues,
        });
        updated += bulkAction.succeeded;
        return bulkAction.results;
      },
      failedItems: (rows, issues) => {
        const failed = new Set(
          rows.filter((row) => row.outcome === "failed").map((row) => row.issueId),
        );
        return issues.filter((issue) => failed.has(issue.issueId));
      },
    });

    await Promise.all(
      [
        "organization-issues",
        "issue-sheet",
        "issue-feed",
        "issue-detail",
        "issue-notifications",
        "issue-notifications-unread-count",
      ].map((key) => queryClient.invalidateQueries({ queryKey: [key, organizationSlug] })),
    );

    // Issues that already had the value are done, but nothing was updated: then stay quiet.
    if (updated > 0 || result.failed.length > 0 || result.skipped.length > 0) {
      toastBulkResult(intl, result, {
        success: () => intl.formatMessage(messages.bulkSuccess, { updated }),
        partial: ({ failed, total }) =>
          intl.formatMessage(messages.bulkPartial, { updated, requested: total, failed }),
        failure: () =>
          result.firstError === undefined
            ? intl.formatMessage(messages.bulkFailed)
            : goSvcErrorMessage(result.firstError, intl.formatMessage(messages.bulkFailed)),
        stopped: ({ total }) =>
          intl.formatMessage(messages.bulkStopped, { updated, requested: total }),
        onRetry: (issues) => void runBulkAction({ ...body, issues }),
      });
    }

    onSettledRef.current([...result.failed, ...result.skipped].map((issue) => issue.issueId));
  };

  const { progress } = bulkRun;
  const countedProgress: Partial<OperationProgressProps> =
    progress && progress.total > ISSUES_PER_REQUEST
      ? { ...progress, onStop: bulkRun.stop, isStopping: bulkRun.isStopping }
      : {};
  return {
    runBulkAction: (body: IssueBulkActionBody) => void runBulkAction(body),
    isPending: bulkRun.isRunning,
    /** How many issues the running action covers. The selection can change meanwhile. */
    pendingCount: progress?.total ?? 0,
    /** Goes to `OperationProgress`. Empty for one request, which has no count to show. */
    countedProgress,
  };
}
