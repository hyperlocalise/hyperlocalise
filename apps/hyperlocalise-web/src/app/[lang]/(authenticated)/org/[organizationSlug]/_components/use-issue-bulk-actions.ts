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
import { useFailureNotice } from "@/components/ui/failure-notice";
import type { OperationProgressProps } from "@/components/ui/operation-progress";
import { operationProgressMessages } from "@/components/ui/operation-progress.messages";
import { useSelectionResult } from "@/components/ui/selection-result";
import { useBulkRun } from "@/hooks/use-bulk-run";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { workspaceIssueBulkActionBarMessages as messages } from "./workspace-issue-bulk-action-bar.messages";

/** Small enough that the count moves often; each issue is saved on its own, so a split is safe. */
const ISSUES_PER_REQUEST = 10;

export function useIssueBulkActions({
  organizationSlug,
  onSettled,
}: {
  organizationSlug: string;
  /** Called with the issues that still need the change, so they can stay selected, and all of them. */
  onSettled: (remainingIssueIds: string[], issues: IssueBulkActionBody["issues"]) => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const bulkRun = useBulkRun<"update">();
  const actionResult = useSelectionResult();
  const failure = useFailureNotice();

  // The list can change during a run, so its end must use the selection as it is by then.
  const onSettledRef = useRef(onSettled);
  useEffect(() => {
    onSettledRef.current = onSettled;
  }, [onSettled]);

  const runBulkAction = async (body: IssueBulkActionBody) => {
    actionResult.clear();
    failure.clear();
    let updated = 0;
    // Those the server answered about. The rest of the failures are requests that did not work.
    const refused = new Set<string>();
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
        for (const id of failed) refused.add(id);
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

    onSettledRef.current(
      [...result.failed, ...result.skipped].map((issue) => issue.issueId),
      body.issues,
    );

    const reasons: string[] = [];
    let title: string | undefined;
    if (result.skipped.length > 0) {
      reasons.push(intl.formatMessage(messages.bulkStopped, { count: updated }));
    } else if (updated > 0) {
      title = intl.formatMessage(messages.bulkUpdated, { count: updated });
    }
    if (refused.size > 0) {
      reasons.push(intl.formatMessage(messages.bulkSkipped, { count: refused.size }));
    }
    // Queries that already had the value are done, but nothing was updated: then stay quiet.
    if (title || reasons.length > 0) actionResult.show({ title, reasons });
    if (result.firstError !== undefined) {
      const failedTitle = intl.formatMessage(messages.bulkFailed);
      failure.show(failedTitle, goSvcErrorMessage(result.firstError, failedTitle), {
        label: intl.formatMessage(operationProgressMessages.retryFailed),
        onClick: () =>
          void runBulkAction({
            ...body,
            issues: result.failed.filter((issue) => !refused.has(issue.issueId)),
          }),
      });
    }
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
    /** What the last action did. Goes to the `result` of the bar. */
    actionResult,
    /** The request that did not work, with Try again. Goes to the `failure` of the bar. */
    actionFailure: failure.notice,
  };
}
