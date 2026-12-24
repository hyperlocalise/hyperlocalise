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
import { JiraProjectMenu } from "@/components/jira/jira-project-menu";
import { jiraProjectMenuMessages } from "@/components/jira/jira-project-menu.messages";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { issueJiraRowMessages } from "./issue-jira-row.messages";
import { IssueTrackerRow, type IssueTrackerRowProps } from "./issue-tracker-row";

const messages = { ...issueJiraRowMessages, openIssue: jiraProjectMenuMessages.openIssue };

/** The query's issue in Jira, or the way to make one while the query is open. */
export function IssueJiraRow(props: IssueTrackerRowProps) {
  const { client } = useGoSvcClient();
  const { organizationSlug, projectId, issue } = props;

  return (
    <IssueTrackerRow
      {...props}
      tracker="jira"
      trackerIssue={issue.jiraIssue}
      messages={messages}
      menu={({ trigger, onCreated, failure }) => (
        <JiraProjectMenu
          organizationSlug={organizationSlug}
          copy={messages}
          trigger={trigger}
          failure={failure}
          onSend={async (project) => {
            const created = await client.devTools.createJiraQueryIssue(organizationSlug, {
              siteId: project.siteId,
              jiraProjectId: project.id,
              projectId,
              queryId: issue.id,
            });
            await onCreated(created, project.name);
          }}
        />
      )}
    />
  );
}
