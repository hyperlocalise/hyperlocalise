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
import { LinearTeamMenu } from "@/components/linear/linear-team-menu";
import { linearTeamMenuMessages } from "@/components/linear/linear-team-menu.messages";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { issueLinearRowMessages } from "./issue-linear-row.messages";
import { IssueTrackerRow, type IssueTrackerRowProps } from "./issue-tracker-row";

const messages = { ...issueLinearRowMessages, openIssue: linearTeamMenuMessages.openIssue };

/** The query's issue in Linear, or the way to make one while the query is open. */
export function IssueLinearRow(props: IssueTrackerRowProps) {
  const { client } = useGoSvcClient();
  const { organizationSlug, projectId, issue } = props;

  return (
    <IssueTrackerRow
      {...props}
      tracker="linear"
      trackerIssue={issue.linearIssue}
      messages={messages}
      menu={({ trigger, onCreated, failure }) => (
        <LinearTeamMenu
          organizationSlug={organizationSlug}
          copy={messages}
          trigger={trigger}
          failure={failure}
          onSend={async (team) => {
            const created = await client.devTools.createLinearQueryIssue(organizationSlug, {
              teamId: team.id,
              projectId,
              queryId: issue.id,
            });
            await onCreated(created, team.name);
          }}
        />
      )}
    />
  );
}
