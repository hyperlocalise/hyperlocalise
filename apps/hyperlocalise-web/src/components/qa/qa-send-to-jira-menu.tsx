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

import { useIntl } from "react-intl";

import type { IssueTrackerMenuFailure } from "@/components/issue-tracker/use-issue-tracker-menu";
import { JiraProjectMenu } from "@/components/jira/jira-project-menu";
import { jiraProjectMenuMessages } from "@/components/jira/jira-project-menu.messages";
import { IssueTrackerIcon } from "@/components/issue-tracker/issue-tracker-icon";
import { SelectionBarAction } from "@/components/ui/selection-bar";
import type { JiraProjectOption } from "@/lib/go-svc/go-svc-dev-tools-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { JIRA_QA_FINDING_ISSUES_MAX } from "@/lib/jira/constants";

import type { SelectionResult } from "@/components/ui/selection-result";
import { findingsSentResult } from "./qa-findings-sent-result";
import { qaSendToJiraMenuMessages as messages } from "./qa-send-to-jira-menu.messages";

/** Files the selected QA findings as Jira issues in a project the person picks. */
export function QaSendToJiraMenu({
  organizationSlug,
  findingIds,
  disabled,
  failure,
  onSent,
}: {
  organizationSlug: string;
  findingIds: readonly string[];
  disabled: boolean;
  /** Shows why nothing was sent. */
  failure: IssueTrackerMenuFailure;
  /** Called with the findings that got an issue, and what to show. The others stay selected. */
  onSent: (findingIds: string[], result: SelectionResult) => void;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();

  async function send(project: JiraProjectOption) {
    const sent = await goSvcClient.devTools.createJiraQaFindingIssues(organizationSlug, {
      siteId: project.siteId,
      jiraProjectId: project.id,
      findingIds: [...findingIds],
    });
    const texts = { ...messages, openIssue: jiraProjectMenuMessages.openIssue };
    onSent(
      [...sent.issues, ...(sent.alreadySent ?? [])].map((issue) => issue.findingId),
      findingsSentResult(intl, texts, project.name, sent),
    );
  }

  return (
    <JiraProjectMenu
      organizationSlug={organizationSlug}
      copy={messages}
      notice={
        findingIds.length > JIRA_QA_FINDING_ISSUES_MAX
          ? intl.formatMessage(messages.tooMany, { max: JIRA_QA_FINDING_ISSUES_MAX })
          : undefined
      }
      failure={failure}
      onSend={send}
      trigger={({ sending }) => (
        <SelectionBarAction
          icon={<IssueTrackerIcon tracker="jira" />}
          opensMenu
          disabled={disabled || sending || findingIds.length === 0}
        >
          {intl.formatMessage(messages.trigger)}
        </SelectionBarAction>
      )}
    />
  );
}
