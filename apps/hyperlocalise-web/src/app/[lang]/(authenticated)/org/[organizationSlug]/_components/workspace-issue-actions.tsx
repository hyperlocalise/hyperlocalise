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
import { useState, type ReactNode } from "react";

import type { IssueGroupedListItem } from "@/packages/queries/tracking-queries/issue-grouped-list";
import type { IssueMenuEditing } from "@/packages/queries/tracking-queries/issue-row-menu";

import { useAssignableIssueMembersQuery } from "./issue-detail/use-assignable-issue-members";
import { useIssueBulkActions } from "./use-issue-bulk-actions";
import type { IssueListSelectionTarget, useIssueListSelection } from "./use-issue-list-selection";
import { WorkspaceIssueBulkActionBar } from "./workspace-issue-bulk-action-bar";

/**
 * What people can do with the queries of a list: the bar for the selected ones, and what the menu of
 * a query can change. The menu acts on every selected query when it opens on one of them, and
 * otherwise on its own query. The bar says how both went.
 */
export function WorkspaceIssueActions({
  organizationSlug,
  issues,
  selection,
  hasMore,
  children,
}: {
  organizationSlug: string;
  issues: readonly IssueGroupedListItem[];
  selection: ReturnType<typeof useIssueListSelection>;
  hasMore?: boolean;
  /** Draws the queries with the bar below them. */
  children: (actions: {
    bulkActionBar: ReactNode;
    editing: (issue: IssueGroupedListItem) => IssueMenuEditing;
    isPending: boolean;
  }) => ReactNode;
}) {
  const { runBulkAction, isPending, ...run } = useIssueBulkActions({
    organizationSlug,
    onSettled: selection.applyBulkResult,
  });
  /** The project whose people the open menu lists. */
  const [menuProjectId, setMenuProjectId] = useState<string>();
  const membersQuery = useAssignableIssueMembersQuery({
    organizationSlug,
    projectId: menuProjectId,
  });

  const actionsOn = (targets: IssueListSelectionTarget[]) => ({
    onAssign: (assigneeUserId: string | null) =>
      runBulkAction(
        assigneeUserId
          ? { action: "assign", assigneeUserId, issues: targets }
          : { action: "unassign", issues: targets },
      ),
    onSetStatus: (status: Parameters<IssueMenuEditing["onSetStatus"]>[0]) =>
      runBulkAction({ action: "set_status", status, issues: targets }),
    onSetPriority: (priority: Parameters<IssueMenuEditing["onSetPriority"]>[0]) =>
      runBulkAction({ action: "set_priority", priority, issues: targets }),
    onSetIssueType: (issueType: Parameters<IssueMenuEditing["onSetIssueType"]>[0]) =>
      runBulkAction({ action: "set_issue_type", issueType, issues: targets }),
  });

  const editing = (issue: IssueGroupedListItem): IssueMenuEditing => {
    const targets = selection.isIssueSelected(issue)
      ? issues.filter((other) => selection.isIssueSelected(other))
      : [issue];
    const isOneProject = targets.every(({ projectId }) => projectId === issue.projectId);
    const isLoaded = menuProjectId === issue.projectId;
    return {
      targets,
      people: isOneProject
        ? {
            list: isLoaded ? (membersQuery.data?.members ?? []) : [],
            isLoading: !isLoaded || membersQuery.isLoading,
            isError: membersQuery.isError,
          }
        : null,
      disabled: isPending,
      onOpen: () => {
        if (isOneProject) setMenuProjectId(issue.projectId);
      },
      ...actionsOn(targets.map(({ id, projectId }) => ({ issueId: id, projectId }))),
    };
  };

  const selected = actionsOn(selection.selectedTargets);
  return children({
    isPending,
    editing,
    bulkActionBar: (
      <WorkspaceIssueBulkActionBar
        organizationSlug={organizationSlug}
        selectedCount={selection.selectedCount}
        locales={[
          ...new Set(
            issues
              .filter((issue) => selection.isIssueSelected(issue))
              .flatMap(({ targetLocale }) => targetLocale ?? []),
          ),
        ]}
        loadedCount={issues.length}
        hasMore={hasMore}
        selectedProjectIds={selection.selectedProjectIds}
        selectionLimitReached={selection.selectionLimitReached}
        isPending={isPending}
        {...run}
        onSelectAllLoaded={selection.selectAllLoaded}
        onClearSelection={selection.clearSelection}
        {...selected}
        onUnassign={() => selected.onAssign(null)}
      />
    ),
  });
}
