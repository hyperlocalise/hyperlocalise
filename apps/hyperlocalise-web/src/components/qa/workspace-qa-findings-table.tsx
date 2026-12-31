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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useIntl } from "react-intl";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { InfoIcon } from "@phosphor-icons/react";
import { useOpenRowInAddress } from "@/hooks/use-open-row-in-address";
import { workspaceQaFindingsTableMessages as messages } from "./workspace-qa-findings-table.messages";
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
  findings: listed,
  isFiltered = false,
  ...props
}: Omit<
  ComponentProps<typeof QaFindingsTable>,
  | "actions"
  | "renderReviewLink"
  | "renderQueryLink"
  | "renderCheckSetting"
  | "renderSendMenus"
  | "openId"
  | "onOpenChange"
> & {
  organizationSlug: string;
  projectId?: string;
  promoteScope: "workspace" | "project";
  /** The list leaves findings out, so it doesn't add the finding of a link that is not in it. */
  isFiltered?: boolean;
  /** Filing findings in Linear or Jira needs a role that approves translations. */
  canSendToIssueTracker?: boolean;
  /** Opens the settings at one check. Without it the details link to the project's QA page. */
  onOpenCheckSetting?: (checkType: string) => void;
}) {
  const { client } = useGoSvcClient();
  const queryClient = useQueryClient();
  const api = client.qaReport.findings;
  const intl = useIntl();
  const [openId, openFinding] = useOpenRowInAddress("finding");
  // A link can lead to a finding further down than the rows that are loaded.
  const linkedQuery = useQuery({
    queryKey: ["workspace-qa-findings", organizationSlug, "linked", openId],
    enabled: Boolean(openId) && !isFiltered && !listed.some(({ id }) => id === openId),
    queryFn: () =>
      createWorkspaceQaReportClient(client).listFindings({
        param: { organizationSlug },
        query: { projectId, status: "all", search: openId!, limit: "1" },
      }),
  });
  const linked = linkedQuery.isEnabled ? linkedQuery.data?.findings : undefined;
  const findings = linked ? [...linked, ...listed] : listed;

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

  const table = (
    <QaFindingsTable
      {...props}
      findings={findings}
      openId={openId}
      onOpenChange={openFinding}
      actions={actions}
      renderReviewLink={(finding) => <OrgNavLink href={finding.editorHref} />}
      renderQueryLink={({ issueIdentifier, className }) => (
        <OrgNavLink
          href={`/org/${encodeURIComponent(organizationSlug)}/issues/${encodeURIComponent(issueIdentifier)}`}
          className={className}
        >
          {issueIdentifier}
        </OrgNavLink>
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

  return linked?.length === 0 ? (
    <>
      <Alert announce="polite" size="compact">
        <InfoIcon aria-hidden />
        <AlertDescription>{intl.formatMessage(messages.linkedFindingGone)}</AlertDescription>
      </Alert>
      {table}
    </>
  ) : (
    table
  );
}
