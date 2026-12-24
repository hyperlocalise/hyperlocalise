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
import { KanbanIcon, PlusIcon } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { LinearTeamMenu } from "@/components/linear/linear-team-menu";
import { linearTeamMenuMessages } from "@/components/linear/linear-team-menu.messages";
import { PropertyPill } from "@/components/ui/property-menu";
import { StatusPanelControl, StatusPanelRow } from "@/components/ui/status-panel";
import type { GoSvcIssueSheetIssue } from "@/lib/go-svc/go-svc-client.types";
import type { LinearTeamOption } from "@/lib/go-svc/go-svc-dev-tools-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { issueLinearRowMessages as messages } from "./issue-linear-row.messages";
import { IssuePanelLink } from "./issue-panel-link";

/** The query's issue in Linear, or the way to make one while the query is open. */
export function IssueLinearRow({
  organizationSlug,
  projectId,
  issue,
  disabled,
}: {
  organizationSlug: string;
  projectId: string;
  issue: GoSvcIssueSheetIssue;
  disabled: boolean;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const queryClient = useQueryClient();

  if (issue.linearIssue) {
    return (
      <StatusPanelRow
        icon={<KanbanIcon aria-hidden className="text-subtle-foreground" />}
        label={
          <IssuePanelLink href={issue.linearIssue.url} newTab>
            <FormattedMessage
              {...messages.link}
              values={{ identifier: issue.linearIssue.identifier }}
            />
          </IssuePanelLink>
        }
      />
    );
  }
  const isOpen = issue.status === "open" || issue.status === "in_progress";
  if (!issue.canSendToLinear || !isOpen) return null;

  async function send(team: LinearTeamOption) {
    const { issue: created, alreadySent } = await client.devTools.createLinearQueryIssue(
      organizationSlug,
      { teamId: team.id, projectId, queryId: issue.id },
    );
    toast.success(
      intl.formatMessage(alreadySent ? messages.alreadySent : messages.sent, {
        identifier: created.identifier,
        team: team.name,
      }),
      {
        action: {
          label: intl.formatMessage(linearTeamMenuMessages.openIssue, {
            identifier: created.identifier,
          }),
          onClick: () => window.open(created.url, "_blank", "noopener,noreferrer"),
        },
      },
    );
    await queryClient.invalidateQueries({
      queryKey: ["issue-detail", organizationSlug, projectId],
    });
  }

  return (
    <StatusPanelControl>
      <LinearTeamMenu
        organizationSlug={organizationSlug}
        copy={messages}
        onSend={send}
        trigger={({ sending }) => (
          <PropertyPill icon={<PlusIcon aria-hidden />} empty disabled={disabled || sending}>
            <FormattedMessage {...messages.trigger} />
          </PropertyPill>
        )}
      />
    </StatusPanelControl>
  );
}
