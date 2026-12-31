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
import { FileTextIcon, NotePencilIcon, type Icon } from "@phosphor-icons/react";
import { useIntl, type IntlShape } from "react-intl";

import { NeedsReviewIcon, ProblemIcon } from "@/components/ui/app-icons";
import { DueDate } from "@/components/ui/due-date";
import { LanguageRoute } from "@/components/ui/language";
import { getDueUrgency } from "@/lib/time-zone/due-urgency";

import type { OverviewWorkload } from "../overview";
import { VISIBLE_LANGUAGES } from "../overview-format";
import type { OverviewLinkRenderer } from "../overview-links";
import type { OverviewAssignment, OverviewAssignmentActionKind } from "../overview-mode";
import { overviewStateMessages as messages } from "../overview-state.messages";
import { OverviewActionRow, type OverviewRowAction, type OverviewRowTone } from "./action-row";

const ASSIGNMENT_ICONS: Record<OverviewAssignmentActionKind, Icon> = {
  continue: NotePencilIcon,
  translate: FileTextIcon,
  review: NeedsReviewIcon,
  error: ProblemIcon,
  view: FileTextIcon,
};

const ASSIGNMENT_ACTION_LABELS = {
  continue: messages.continueAction,
  translate: messages.translateAction,
  review: messages.reviewAction,
  error: messages.viewError,
  view: messages.openAction,
} as const;

function remainingWork(
  kind: OverviewAssignmentActionKind,
  workload: OverviewWorkload | undefined,
  intl: IntlShape,
) {
  if (!workload) return null;
  if (kind === "review") {
    return workload.awaitingReviewStrings > 0
      ? intl.formatMessage(messages.stringsToReview, { count: workload.awaitingReviewStrings })
      : null;
  }
  if ((kind !== "continue" && kind !== "translate") || workload.untranslatedStrings === 0) {
    return null;
  }
  const started = kind === "continue";
  return workload.untranslatedWords
    ? intl.formatMessage(started ? messages.wordsLeft : messages.wordsToTranslate, {
        count: workload.untranslatedWords,
      })
    : intl.formatMessage(started ? messages.stringsLeft : messages.stringsToTranslate, {
        count: workload.untranslatedStrings,
      });
}

/** The task's languages, after its project and before what is left. */
function AssignmentDetail({
  job,
  remaining,
}: {
  job: OverviewAssignment;
  remaining: string | null;
}) {
  const locales = job.targetLocales;
  return (
    <>
      {job.projectName}
      {job.projectName && locales.length > 0 ? " · " : null}
      {locales.length > 0 ? (
        <LanguageRoute
          source={job.workload?.sourceLocale}
          targets={locales}
          limit={VISIBLE_LANGUAGES}
        />
      ) : null}
      {remaining && (job.projectName || locales.length > 0) ? " · " : null}
      {remaining}
    </>
  );
}

/** The reader's own work, with what is left in each job. */
export function OverviewAssignmentRows({
  assignments,
  now,
  renderLink,
}: {
  assignments: readonly OverviewAssignment[];
  now: number;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  return (
    <ItemGroup frame="outline">
      {assignments.map((job, index) => {
        const { kind, href } = job.action;
        const due = job.dueAt;
        const urgency = getDueUrgency(due, now);
        const tone: OverviewRowTone =
          kind === "error" || urgency === "overdue"
            ? "destructive"
            : urgency === "soon"
              ? "warning"
              : "primary";
        const action: OverviewRowAction | null = href
          ? {
              href,
              label: intl.formatMessage(ASSIGNMENT_ACTION_LABELS[kind]),
              variant: index === 0 ? "default" : "outline",
            }
          : null;
        return (
          <OverviewActionRow
            key={job.id}
            icon={ASSIGNMENT_ICONS[kind]}
            tone={tone}
            title={job.title}
            detail={
              <AssignmentDetail job={job} remaining={remainingWork(kind, job.workload, intl)} />
            }
            status={
              kind === "error" ? (
                <StatusBadge status="failed">{intl.formatMessage(messages.jobFailed)}</StatusBadge>
              ) : due && urgency ? (
                <DueDate value={due} now={now} />
              ) : null
            }
            statusTone={kind === "error" ? undefined : "neutral"}
            action={action}
            renderLink={renderLink}
          />
        );
      })}
    </ItemGroup>
  );
}
