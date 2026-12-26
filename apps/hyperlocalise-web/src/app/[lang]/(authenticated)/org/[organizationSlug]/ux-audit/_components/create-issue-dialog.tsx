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
import { FormattedMessage } from "react-intl";

import { IssueTrackerIcon } from "@/components/issue-tracker/issue-tracker-icon";
import { JiraProjectMenu } from "@/components/jira/jira-project-menu";
import { LinearTeamMenu } from "@/components/linear/linear-team-menu";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { createIssueDialogMessages as messages } from "./create-issue-dialog.messages";

const LINEAR_COPY = {
  chooseDestination: messages.chooseTeam,
  notConnected: messages.connectLinear,
  sendError: messages.linearFailed,
};
const JIRA_COPY = {
  chooseDestination: messages.chooseProject,
  notConnected: messages.connectJira,
  sendError: messages.jiraFailed,
};

/** Sends a problem of a UX audit to a Linear team or a Jira project. */
export function CreateIssueDialog({
  organizationSlug,
  problemId,
  onClose,
  onCreated,
}: {
  organizationSlug: string;
  /** Null while it is closed. */
  problemId: string | null;
  onClose: () => void;
  /** Done once the page shows the issue. */
  onCreated: () => Promise<unknown>;
}) {
  const { client } = useGoSvcClient();
  const failure = useFailureNotice();
  const created = async () => {
    await onCreated();
    onClose();
  };

  return (
    <Dialog
      open={problemId !== null}
      onOpenChange={(open) => {
        if (open) return;
        failure.clear();
        onClose();
      }}
    >
      {/* oxlint-disable-next-line hyperlocalise/dialog-shape -- Nothing to submit: picking a team or a project sends it. */}
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.description} />
          </DialogDescription>
        </DialogHeader>
        {failure.notice}
        <Row spacing="1u" wrap="wrap" constrainChildren={false}>
          <LinearTeamMenu
            organizationSlug={organizationSlug}
            copy={LINEAR_COPY}
            failure={failure}
            onSend={async (team) => {
              if (!problemId) return;
              await client.devTools.createLinearUxProblemIssue(organizationSlug, {
                teamId: team.id,
                problemId,
              });
              await created();
            }}
            trigger={({ sending }) => (
              <Button variant="outline" disabled={sending}>
                <IssueTrackerIcon tracker="linear" />
                <FormattedMessage {...messages.linear} />
              </Button>
            )}
          />
          <JiraProjectMenu
            organizationSlug={organizationSlug}
            copy={JIRA_COPY}
            failure={failure}
            onSend={async (project) => {
              if (!problemId) return;
              await client.devTools.createJiraUxProblemIssue(organizationSlug, {
                siteId: project.siteId,
                jiraProjectId: project.id,
                problemId,
              });
              await created();
            }}
            trigger={({ sending }) => (
              <Button variant="outline" disabled={sending}>
                <IssueTrackerIcon tracker="jira" />
                <FormattedMessage {...messages.jira} />
              </Button>
            )}
          />
        </Row>
      </DialogContent>
    </Dialog>
  );
}
