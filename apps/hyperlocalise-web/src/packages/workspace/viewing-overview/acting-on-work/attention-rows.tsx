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
import type { ReactNode } from "react";
import { CalendarBlankIcon, GitBranchIcon, type Icon } from "@phosphor-icons/react";
import { useIntl, type IntlShape } from "react-intl";

import { FailedIcon, NeedsReviewIcon, OverdueIcon } from "@/components/ui/app-icons";
import { DueDate } from "@/components/ui/due-date";
import { Rows } from "@/components/ui/layout/rows";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";

import { isOverviewJobKind, type OverviewRisk } from "../overview";
import { formatLanguageList } from "../overview-format";
import type { OverviewJobNames, OverviewLinkRenderer } from "../overview-links";
import { overviewStateMessages as messages } from "../overview-state.messages";
import { OverviewActionRow } from "./action-row";

function riskTitle(risk: OverviewRisk, jobNames: OverviewJobNames, intl: IntlShape) {
  const title = risk.title
    ? jobNames.title(risk.title)
    : intl.formatMessage(messages.contentSyncFailed);
  return risk.targetLocales.length > 0
    ? `${title} · ${formatLanguageList(risk.targetLocales, intl)}`
    : title;
}

function riskDetail(risk: OverviewRisk, jobNames: OverviewJobNames, intl: IntlShape) {
  const jobKind =
    risk.jobKind && isOverviewJobKind(risk.jobKind) ? jobNames.kind(risk.jobKind, null) : null;
  let owner: string | null = null;
  if (risk.owners.length > 0) {
    owner = intl.formatList(risk.owners, { type: "conjunction" });
  } else if (risk.assignedToAgent) {
    owner = intl.formatMessage(messages.assignedToAgent);
  } else if (risk.kind === "overdue" || risk.kind === "due_soon") {
    owner = intl.formatMessage(messages.noAssignee);
  }
  return [risk.projectName, jobKind, owner].filter(Boolean).join(" · ");
}

function riskStatus(risk: OverviewRisk, now: number, intl: IntlShape): ReactNode {
  switch (risk.kind) {
    case "delivery_failed":
      return intl.formatMessage(
        risk.source === "release" ? messages.releaseFailed : messages.syncBlocked,
      );
    case "job_failed":
      return intl.formatMessage(messages.jobFailed);
    case "overdue":
    case "due_soon":
      return risk.dueAt ? <DueDate value={risk.dueAt} now={now} /> : null;
    default:
      return assertNever(risk.kind);
  }
}

function riskIcon(risk: OverviewRisk): Icon {
  if (risk.kind === "delivery_failed") return GitBranchIcon;
  if (risk.kind === "job_failed") return FailedIcon;
  if (risk.status === "waiting_for_review") return NeedsReviewIcon;
  return risk.kind === "overdue" ? OverdueIcon : CalendarBlankIcon;
}

function riskActionLabel(risk: OverviewRisk, canAssign: boolean) {
  if (risk.kind === "delivery_failed" || risk.kind === "job_failed") return messages.viewError;
  if (canAssign && risk.owners.length === 0 && !risk.assignedToAgent) return messages.assign;
  return risk.status === "waiting_for_review" ? messages.reviewAction : messages.viewAction;
}

/** What is late, failed or due soon. */
export function OverviewAttentionRows({
  risks,
  canManageJobs,
  now,
  jobNames,
  renderLink,
}: {
  risks: readonly OverviewRisk[];
  canManageJobs: boolean;
  now: number;
  jobNames: OverviewJobNames;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  return (
    <Rows tagName="ul" spacing="1u">
      {risks.map((risk) => {
        // A provider's own jobs are assigned in the provider.
        const canAssign = canManageJobs && !risk.projectId?.startsWith("ext:");
        return (
          <OverviewActionRow
            key={`${risk.source}:${risk.id}`}
            icon={riskIcon(risk)}
            tone={risk.kind === "due_soon" ? "warning" : "destructive"}
            title={riskTitle(risk, jobNames, intl)}
            detail={riskDetail(risk, jobNames, intl)}
            status={riskStatus(risk, now, intl)}
            statusTone={risk.kind === "overdue" || risk.kind === "due_soon" ? "neutral" : undefined}
            action={
              risk.href
                ? {
                    href: risk.href,
                    label: intl.formatMessage(riskActionLabel(risk, canAssign)),
                    variant: "outline",
                  }
                : null
            }
            renderLink={renderLink}
          />
        );
      })}
    </Rows>
  );
}
