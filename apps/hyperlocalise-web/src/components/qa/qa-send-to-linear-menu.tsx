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
import { toast } from "sonner";
import { CaretDownIcon } from "@phosphor-icons/react";

import { LinearTeamMenu } from "@/components/linear/linear-team-menu";
import { linearTeamMenuMessages } from "@/components/linear/linear-team-menu.messages";
import { Button } from "@/components/ui/button";
import type { LinearTeamOption } from "@/lib/go-svc/go-svc-dev-tools-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { LINEAR_QA_FINDING_ISSUES_MAX } from "@/lib/linear/qa-finding-issues-limits";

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
  /** The findings that now have a Linear issue. */
  onSent: (findingIds: string[]) => void;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();

  async function send(team: LinearTeamOption) {
    const {
      issues,
      alreadySent = [],
      failedCount,
      skippedCount,
    } = await goSvcClient.devTools.createLinearQaFindingIssues(organizationSlug, {
      teamId: team.id,
      findingIds: [...findingIds],
    });
    const missed = failedCount + skippedCount;
    const first = issues[0] ?? alreadySent[0];
    const values = { count: issues.length, total: issues.length + missed, team: team.name };
    toast.success(
      issues.length === 0 && missed === 0
        ? intl.formatMessage(messages.alreadySent, { count: alreadySent.length })
        : intl.formatMessage(missed > 0 ? messages.partlySent : messages.sent, values),
      first
        ? {
            action: {
              label: intl.formatMessage(linearTeamMenuMessages.openIssue, {
                identifier: first.identifier,
              }),
              onClick: () => window.open(first.url, "_blank", "noopener,noreferrer"),
            },
          }
        : undefined,
    );
    onSent([...issues, ...alreadySent].map((issue) => issue.findingId));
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
          {intl.formatMessage(messages.trigger)}
          <CaretDownIcon data-icon="inline-end" />
        </Button>
      )}
    />
  );
}
