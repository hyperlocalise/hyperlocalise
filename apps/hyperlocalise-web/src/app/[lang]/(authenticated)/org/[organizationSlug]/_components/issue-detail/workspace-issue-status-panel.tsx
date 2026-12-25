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
import { useIntl } from "react-intl";

import type { GoSvcIssueSheetIssue } from "@/lib/go-svc/go-svc-client.types";
import { issueSheetTemplateLabel } from "@/packages/queries/creating-queries/issue-sheet-templates";
import { IssueStatusPanel } from "@/packages/queries/answering-queries/issue-status-panel";

import { IssueJiraRow } from "./issue-jira-row";
import { IssueLinearRow } from "./issue-linear-row";
import { useIssueSourceFilesQuery } from "./use-issue-source-files";

/** The side panel of a query, with the project's files and the query's issues in Linear and Jira. */
export function WorkspaceIssueStatusPanel({
  organizationSlug,
  projectId,
  issue,
  ...props
}: Omit<
  ComponentProps<typeof IssueStatusPanel>,
  "issue" | "files" | "templateLabel" | "trackerRows"
> & {
  organizationSlug: string;
  projectId: string;
  issue: GoSvcIssueSheetIssue;
}) {
  const intl = useIntl();
  const filesQuery = useIssueSourceFilesQuery({
    organizationSlug,
    projectId,
    enabled: props.canEdit,
  });
  const tracked = { organizationSlug, projectId, issue, disabled: props.disabled };

  return (
    <IssueStatusPanel
      {...props}
      issue={issue}
      templateLabel={
        issue.templateKey ? issueSheetTemplateLabel(intl, issue.templateKey) : undefined
      }
      files={{
        items: filesQuery.data ?? [],
        isLoading: filesQuery.isLoading,
        isError: filesQuery.isError,
        onRetry: () => void filesQuery.refetch(),
      }}
      trackerRows={
        <>
          <IssueLinearRow {...tracked} />
          <IssueJiraRow {...tracked} />
        </>
      }
    />
  );
}
