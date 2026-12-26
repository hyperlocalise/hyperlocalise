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
import { useQueryClient } from "@tanstack/react-query";

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  createProjectQaReportClient,
  createWorkspaceQaReportClient,
} from "@/lib/qa/qa-report-client";
import type { QaFindingActions } from "@/packages/qa/reviewing-findings/qa-finding-actions";
import { QaFindingsTable } from "@/packages/qa/reviewing-findings/qa-findings-table";

import { QaSendToJiraMenu } from "./qa-send-to-jira-menu";
import { QaSendToLinearMenu } from "./qa-send-to-linear-menu";
import { WorkspaceQaCheckSetting } from "./workspace-qa-check-setting";

/** Everything that shows findings or counts them. */
const QUERIES_WITH_FINDINGS = [
  "project-qa-reports",
  "workspace-qa-findings",
  "workspace-qa-reports",
  "cat-qa-scan-findings",
];

/** `QaFindingsTable` with the workspace's findings: it saves, and links to the editor. */
export function WorkspaceQaFindingsTable({
  organizationSlug,
  projectId,
  promoteScope,
  canSendToIssueTracker = false,
  onOpenCheckSetting,
  ...props
}: Omit<
  ComponentProps<typeof QaFindingsTable>,
  "actions" | "renderReviewLink" | "renderQueryLink" | "renderCheckSetting" | "renderSendMenus"
> & {
  organizationSlug: string;
  projectId?: string;
  promoteScope: "workspace" | "project";
  /** Filing findings in Linear or Jira needs a role that approves translations. */
  canSendToIssueTracker?: boolean;
  /** Opens the settings at one check. Without it the details link to the project's QA page. */
  onOpenCheckSetting?: (checkType: string) => void;
}) {
  const { client } = useGoSvcClient();
  const queryClient = useQueryClient();
  const api = client.qaReport.findings;

  const actions: QaFindingActions = {
    explain: (id) => api.explain(organizationSlug, id),
    annotate: (id, annotation) => api.annotate(organizationSlug, id, annotation),
    classify: (id, classification) => api.classify(organizationSlug, id, classification),
    removeAnnotation: (id) => api.removeAnnotation(organizationSlug, id),
    review: (id, review) => api.review(organizationSlug, id, review),
    reviewMany: (review) => api.reviewMany(organizationSlug, review),
    createQueries: async (findingIds) => {
      const json = { findingIds };
      if (promoteScope === "project" && projectId) {
        await createProjectQaReportClient(client).promoteFindings({
          param: { organizationSlug, projectId },
          json,
        });
      } else {
        await createWorkspaceQaReportClient(client).promoteFindings({
          param: { organizationSlug },
          json,
        });
      }
    },
    refresh: async () => {
      await Promise.all(
        QUERIES_WITH_FINDINGS.map((key) =>
          queryClient.invalidateQueries({ queryKey: [key, organizationSlug] }),
        ),
      );
    },
  };

  return (
    <QaFindingsTable
      {...props}
      actions={actions}
      renderReviewLink={(finding) => <Link href={finding.editorHref} />}
      renderQueryLink={({ issueIdentifier, className }) => (
        <Link
          href={`/org/${encodeURIComponent(organizationSlug)}/issues/${encodeURIComponent(issueIdentifier)}`}
          className={className}
        >
          {issueIdentifier}
        </Link>
      )}
      renderCheckSetting={(finding) => (
        <WorkspaceQaCheckSetting
          organizationSlug={organizationSlug}
          projectId={finding.projectId}
          checkType={finding.checkType}
          locale={finding.targetLocale}
          onOpen={onOpenCheckSetting}
        />
      )}
      renderSendMenus={
        canSendToIssueTracker
          ? ({ linearFindingIds, jiraFindingIds, ...menu }) => (
              <>
                {linearFindingIds.length ? (
                  <QaSendToLinearMenu
                    {...menu}
                    organizationSlug={organizationSlug}
                    findingIds={linearFindingIds}
                  />
                ) : null}
                {jiraFindingIds.length ? (
                  <QaSendToJiraMenu
                    {...menu}
                    organizationSlug={organizationSlug}
                    findingIds={jiraFindingIds}
                  />
                ) : null}
              </>
            )
          : undefined
      }
    />
  );
}
