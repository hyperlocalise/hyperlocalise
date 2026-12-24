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
import { CaretDownIcon } from "@phosphor-icons/react";

import { LinearTeamMenu } from "@/components/linear/linear-team-menu";
import { linearTeamMenuMessages } from "@/components/linear/linear-team-menu.messages";
import { IssueTrackerIcon } from "@/components/issue-tracker/issue-tracker-icon";
import { Button } from "@/components/ui/button";
import type { LinearTeamOption } from "@/lib/go-svc/go-svc-dev-tools-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { LINEAR_QA_FINDING_ISSUES_MAX } from "@/lib/linear/qa-finding-issues-limits";

import { toastFindingsSent } from "./qa-findings-sent-toast";
import { qaSendToLinearMenuMessages as messages } from "./qa-send-to-linear-menu.messages";

/** Files the selected QA findings as Linear issues in a team the person picks. */
export function QaSendToLinearMenu({
  organizationSlug,
  findingIds,
  disabled,
  onSent,
}: {
  organizationSlug: string;
  findingIds: readonly string[];
  disabled: boolean;
  /** Called with the findings that got an issue. The others stay selected, to send again. */
  onSent: (findingIds: string[]) => void;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();

  async function send(team: LinearTeamOption) {
    const sent = await goSvcClient.devTools.createLinearQaFindingIssues(organizationSlug, {
      teamId: team.id,
      findingIds: [...findingIds],
    });
    const texts = { ...messages, openIssue: linearTeamMenuMessages.openIssue };
    onSent(toastFindingsSent(intl, texts, team.name, sent));
  }

  return (
    <LinearTeamMenu
      organizationSlug={organizationSlug}
      copy={messages}
      notice={
        findingIds.length > LINEAR_QA_FINDING_ISSUES_MAX
          ? intl.formatMessage(messages.tooMany, { max: LINEAR_QA_FINDING_ISSUES_MAX })
          : undefined
      }
      onSend={send}
      trigger={({ sending }) => (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || sending || findingIds.length === 0}
        >
          <IssueTrackerIcon tracker="linear" />
          {intl.formatMessage(messages.trigger)}
          <CaretDownIcon data-icon="inline-end" />
        </Button>
      )}
    />
  );
}
