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
import type { ComponentProps } from "react";
import Link from "next/link";

import {
  IssueGroupedList,
  type IssueGroupedListItem,
  type IssueRowRenderers,
} from "@/packages/queries/tracking-queries/issue-grouped-list";

import { IssueAssigneeTableCell } from "./issue-detail/issue-assignee-table-cell";
import { buildIssueDetailHref, type IssueDetailHrefScope } from "./issue-detail/issue-detail-utils";

/** A list of the workspace's queries: its links open them, and its people can be changed. */
export function WorkspaceIssueGroupedList<T extends IssueGroupedListItem>({
  organizationSlug,
  showProject = false,
  detailScope = "project",
  ...props
}: Omit<ComponentProps<typeof IssueGroupedList<T>>, keyof IssueRowRenderers> & {
  organizationSlug: string;
  showProject?: boolean;
  /** Whether a query opens in the workspace's list or in its project. */
  detailScope?: IssueDetailHrefScope;
}) {
  return (
    <IssueGroupedList
      {...props}
      renderIssueLink={({ issue, ...link }) => (
        <Link
          href={buildIssueDetailHref({
            organizationSlug,
            projectId: issue.projectId,
            issueId: issue.identifier,
            scope: detailScope,
          })}
          {...link}
        />
      )}
      renderProjectLink={
        showProject
          ? ({ issue, ...link }) => (
              <Link
                href={`/org/${organizationSlug}/projects/${encodeURIComponent(issue.projectId)}`}
                {...link}
              />
            )
          : undefined
      }
      renderAssignee={({ issue, disabled, failure }) => (
        <IssueAssigneeTableCell
          organizationSlug={organizationSlug}
          projectId={issue.projectId}
          issueId={issue.identifier}
          assigneeUserId={issue.assigneeUserId}
          assigneeLabel={issue.assignee}
          disabled={disabled}
          failure={failure}
        />
      )}
    />
  );
}
