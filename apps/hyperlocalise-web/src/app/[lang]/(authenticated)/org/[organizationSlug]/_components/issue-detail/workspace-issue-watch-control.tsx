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
import { IssueWatchControl } from "@/packages/queries/answering-queries/issue-watch-control";

import { useIssueSubscribersQuery } from "./use-issue-subscribers-query";
import { useIssueSubscriptionMutations } from "./use-issue-subscription";

/** Who follows a query in the workspace, and the button to follow it. */
export function WorkspaceIssueWatchControl({
  isWatching,
  disabled = false,
  ...issue
}: {
  organizationSlug: string;
  projectId: string;
  issueId: string;
  isWatching: boolean;
  disabled?: boolean;
}) {
  const subscribersQuery = useIssueSubscribersQuery(issue);
  const { watch, unwatch, isPending, failureNotice } = useIssueSubscriptionMutations(issue);

  return (
    <IssueWatchControl
      isWatching={isWatching}
      subscribers={subscribersQuery.data ?? []}
      disabled={disabled || isPending}
      failureNotice={failureNotice}
      onWatchingChange={(next) => (next ? watch : unwatch).mutate()}
    />
  );
}
