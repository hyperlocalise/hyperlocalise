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
import { StatusBadge } from "@/components/ui/status-badge";
import { ItemGroup } from "@/components/ui/item";
import type { ReactNode } from "react";
import { CalendarBlankIcon, GitBranchIcon, type Icon } from "@phosphor-icons/react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useIntl, type IntlShape } from "react-intl";

import { FailedIcon, NeedsReviewIcon, OverdueIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useAction } from "@/hooks/use-action";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { DueDate } from "@/components/ui/due-date";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";

import { isOverviewJobKind, type OverviewRisk } from "../overview";
import { formatLanguageList } from "../overview-format";
import type { OverviewJobNames, OverviewLinkRenderer } from "../overview-links";
import { overviewStateMessages as messages } from "../overview-state.messages";
import { OverviewActionRow } from "./action-row";

function riskTitle(risk: OverviewRisk, jobNames: OverviewJobNames, intl: IntlShape) {
  return risk.title ? jobNames.title(risk.title) : intl.formatMessage(messages.contentSyncFailed);
}

/** The title with the languages in words, for a button. */
function riskName(risk: OverviewRisk, title: string, intl: IntlShape) {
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
      return (
        <StatusBadge status="failed">
          {intl.formatMessage(
            risk.source === "release" ? messages.releaseFailed : messages.syncBlocked,
          )}
        </StatusBadge>
      );
    case "job_failed":
      return <StatusBadge status="failed">{intl.formatMessage(messages.jobFailed)}</StatusBadge>;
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

const riskKey = (risk: OverviewRisk) => `${risk.source}:${risk.id}`;

/** What the app does when a failure is dismissed or brought back. */
export type OverviewFailureDismissal = {
  /** Fails with the reason to show. */
  onSetDismissed: (risk: OverviewRisk, dismissed: boolean) => Promise<void>;
  /** Loads what needs attention again. */
  onReload: () => Promise<unknown>;
};

/**
 * Dismissing a failure, with Undo in its place. The page holds this, so the section stays for the
 * Undo when nothing else is left in it.
 */
export function useFailureDismissal(
  risks: readonly OverviewRisk[],
  dismissal: OverviewFailureDismissal | undefined,
) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const removed = useRemovedRow(risks, riskKey);
  // The dismissed failure, and whether the list has been without it since.
  const dismissedRef = useRef<{ key: string; hasLeft: boolean } | null>(null);
  const clearRemoved = useEffectEvent(() => removed.clear());
  useEffect(() => {
    const dismissed = dismissedRef.current;
    if (!dismissed) return;
    if (!risks.some((risk) => riskKey(risk) === dismissed.key)) {
      dismissed.hasLeft = true;
    } else if (dismissed.hasLeft) {
      // It is back: a retry failed, or someone else undid it. The row shows that, not the old mark.
      dismissedRef.current = null;
      clearRemoved();
    }
  }, [risks]);
  const change = useAction({
    onStart: failure.clear,
    run: async ({ risk, dismissed }: { risk: OverviewRisk; dismissed: boolean }) =>
      dismissal?.onSetDismissed(risk, dismissed),
    onDone: async (_result, { risk, dismissed }) => {
      if (dismissed) {
        dismissedRef.current = { key: riskKey(risk), hasLeft: false };
        removed.remove(risk, intl.formatMessage(messages.dismissed), { canUndo: true });
        await dismissal?.onReload();
        return;
      }
      // The row comes back in the list before its Undo goes, so it doesn't blink.
      await dismissal?.onReload();
      dismissedRef.current = null;
      removed.clear();
    },
    onFail: ({ risk, dismissed }, error) => {
      setFailedKey(riskKey(risk));
      failure.show(
        intl.formatMessage(dismissed ? messages.dismissFailed : messages.undoDismissFailed),
        error,
      );
    },
  });

  return {
    risks: removed.rows,
    /** True while a dismissed failure shows its Undo. */
    hasDismissed: removed.hasRemoved,
    isPending: change.isPending,
    canDismiss: (risk: OverviewRisk) => Boolean(dismissal && risk.canDismiss),
    markOf: (risk: OverviewRisk) => removed.markAt(riskKey(risk)),
    noticeOf: (risk: OverviewRisk) => (failedKey === riskKey(risk) ? failure.notice : null),
    setDismissed: (risk: OverviewRisk, dismissed: boolean) => change.start({ risk, dismissed }),
  };
}

/** What is late, failed or due soon. */
export function OverviewAttentionRows({
  dismissal,
  canManageJobs,
  now,
  jobNames,
  renderLink,
}: {
  /** The rows, and how a failure among them is dismissed. */
  dismissal: ReturnType<typeof useFailureDismissal>;
  canManageJobs: boolean;
  now: number;
  jobNames: OverviewJobNames;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  return (
    <ItemGroup frame="outline">
      {dismissal.risks.map((risk) => {
        const mark = dismissal.markOf(risk);
        const title = riskTitle(risk, jobNames, intl);
        const name = riskName(risk, title, intl);
        const dismissLabel = intl.formatMessage(mark ? doneMarkMessages.undo : messages.dismiss);
        // A provider's own jobs are assigned in the provider.
        const canAssign = canManageJobs && !risk.projectId?.startsWith("ext:");
        return (
          <OverviewActionRow
            key={riskKey(risk)}
            icon={riskIcon(risk)}
            tone={risk.kind === "due_soon" ? "warning" : "destructive"}
            title={title}
            name={name}
            languages={risk.targetLocales}
            detail={riskDetail(risk, jobNames, intl)}
            status={mark ? null : riskStatus(risk, now, intl)}
            mark={mark}
            button={
              mark || dismissal.canDismiss(risk) ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={dismissal.isPending}
                  aria-label={intl.formatMessage(messages.actionLabel, {
                    action: dismissLabel,
                    title: name,
                  })}
                  onClick={() => dismissal.setDismissed(risk, !mark)}
                >
                  {dismissLabel}
                </Button>
              ) : null
            }
            notice={dismissal.noticeOf(risk)}
            statusTone={risk.kind === "overdue" || risk.kind === "due_soon" ? "neutral" : undefined}
            action={
              risk.href && !mark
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
    </ItemGroup>
  );
}
