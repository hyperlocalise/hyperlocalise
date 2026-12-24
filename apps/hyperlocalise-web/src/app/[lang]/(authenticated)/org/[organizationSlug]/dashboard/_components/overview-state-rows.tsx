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
import {
  FailedIcon,
  NeedsReviewIcon,
  OverdueIcon,
  ProblemIcon,
  ProjectsIcon,
} from "@/components/ui/app-icons";
import { DueDate } from "@/components/ui/due-date";
import { Rows } from "@/components/ui/layout/rows";
import { LanguageRoute } from "@/components/ui/language";
import {
  CalendarBlankIcon,
  FileTextIcon,
  GitBranchIcon,
  NotePencilIcon,
  UserIcon,
  type Icon,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { useIntl, type IntlShape } from "react-intl";

import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import {
  isOverviewJobKind,
  type OverviewRisk,
  type OverviewWorkload,
} from "@/lib/workspace/overview-snapshot-model";

import { HYPERLOCALISE_DOCS_ORIGIN } from "../../_components/overview/overview-developer-resource-urls";
import { getJobName, getJobTargetLocaleIds, type JobRow } from "../../jobs/_components/job-row";
import { getDueUrgency } from "@/lib/time-zone/due-urgency";
import { jobDueDate } from "../../jobs/_components/jobs-view-helpers";
import { stripDefaultTitleTimestamp } from "../../jobs/_components/my-jobs-model";
import {
  OverviewActionRow,
  type OverviewLinkRenderer,
  type OverviewRowAction,
  type OverviewRowTone,
} from "./overview-action-row";
import { formatLanguageList, VISIBLE_LANGUAGES } from "./overview-format";
import {
  overviewAssignmentAction,
  type OverviewAssignmentActionKind,
  type OverviewSetupStep,
} from "./overview-state-model";
import { overviewStateMessages as messages } from "./overview-state.messages";
import { formatOverviewJobKind, formatOverviewTitle } from "./overview-titles";

const FILE_FORMATS_URL = `${HYPERLOCALISE_DOCS_ORIGIN}/platform/file-formats`;
// --- Needs your attention ---

function riskTitle(risk: OverviewRisk, intl: IntlShape) {
  const title = risk.title
    ? formatOverviewTitle(risk.title, intl)
    : intl.formatMessage(messages.contentSyncFailed);
  return risk.targetLocales.length > 0
    ? `${title} · ${formatLanguageList(risk.targetLocales, intl)}`
    : title;
}

function riskDetail(risk: OverviewRisk, intl: IntlShape) {
  const jobKind =
    risk.jobKind && isOverviewJobKind(risk.jobKind)
      ? formatOverviewJobKind(risk.jobKind, null, intl)
      : null;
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

export function OverviewAttentionRows({
  risks,
  canManageJobs,
  now,
  renderLink,
}: {
  risks: readonly OverviewRisk[];
  canManageJobs: boolean;
  now: number;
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
            title={riskTitle(risk, intl)}
            detail={riskDetail(risk, intl)}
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

// --- Assigned to you ---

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
  workload,
  remaining,
}: {
  job: JobRow;
  workload: OverviewWorkload | undefined;
  remaining: string | null;
}) {
  const locales = getJobTargetLocaleIds(job);
  return (
    <>
      {job.projectName}
      {job.projectName && locales.length > 0 ? " · " : null}
      {locales.length > 0 ? (
        <LanguageRoute
          source={workload?.sourceLocale}
          targets={locales}
          limit={VISIBLE_LANGUAGES}
        />
      ) : null}
      {remaining && (job.projectName || locales.length > 0) ? " · " : null}
      {remaining}
    </>
  );
}

export function OverviewAssignmentRows({
  organizationSlug,
  assignments,
  workloadByJobId,
  now,
  renderLink,
}: {
  organizationSlug: string;
  assignments: readonly JobRow[];
  workloadByJobId: ReadonlyMap<string, OverviewWorkload>;
  now: number;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  return (
    <Rows tagName="ul" spacing="1u">
      {assignments.map((job, index) => {
        const workload = workloadByJobId.get(job.id);
        const { kind, href } = overviewAssignmentAction(organizationSlug, job, workload);
        const due = jobDueDate(job);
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
            title={stripDefaultTitleTimestamp(getJobName(job, intl))}
            detail={
              <AssignmentDetail
                job={job}
                workload={workload}
                remaining={remainingWork(kind, workload, intl)}
              />
            }
            status={
              kind === "error" ? (
                intl.formatMessage(messages.jobFailed)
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
    </Rows>
  );
}

// --- Get started ---

function setupStepContent(
  id: OverviewSetupStep["id"],
  organizationSlug: string,
  firstProjectId: string | null,
): {
  icon: Icon;
  title: keyof typeof messages;
  detail: keyof typeof messages;
  action: { href: string; label: keyof typeof messages; external?: boolean };
  variant: OverviewRowAction["variant"];
} {
  switch (id) {
    case "project":
      return {
        icon: ProjectsIcon,
        title: "projectStepTitle",
        detail: "projectStepDetail",
        action: { href: `/org/${organizationSlug}/projects?create=1`, label: "projectStepAction" },
        variant: "default",
      };
    case "content":
      return firstProjectId
        ? {
            icon: FileTextIcon,
            title: "contentStepTitle",
            detail: "contentStepDetail",
            action: {
              href: `/org/${organizationSlug}/projects/${encodeURIComponent(firstProjectId)}/files`,
              label: "contentStepAction",
            },
            variant: "default",
          }
        : {
            icon: FileTextIcon,
            title: "contentStepTitle",
            detail: "contentStepDetailLocked",
            action: { href: FILE_FORMATS_URL, label: "contentStepFormats", external: true },
            variant: "link",
          };
    case "teammates":
      return {
        icon: UserIcon,
        title: "teammatesStepTitle",
        detail: "teammatesStepDetail",
        action: { href: `/org/${organizationSlug}/settings/members`, label: "teammatesStepAction" },
        variant: "outline",
      };
    default:
      return assertNever(id);
  }
}

export function OverviewSetupRows({
  organizationSlug,
  steps,
  firstProjectId,
  renderLink,
}: {
  organizationSlug: string;
  steps: readonly OverviewSetupStep[];
  firstProjectId: string | null;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  return (
    <Rows tagName="ul" spacing="1u">
      {steps.map((step, index) => {
        const content = setupStepContent(step.id, organizationSlug, firstProjectId);
        return (
          <OverviewActionRow
            key={step.id}
            icon={content.icon}
            tone="primary"
            statusTone={step.done ? "neutral" : "primary"}
            title={intl.formatMessage(messages[content.title])}
            detail={intl.formatMessage(messages[content.detail])}
            status={
              step.done
                ? intl.formatMessage(messages.stepDone)
                : intl.formatMessage(messages.stepNumber, { number: index + 1 })
            }
            action={
              step.done
                ? null
                : {
                    href: content.action.href,
                    label: intl.formatMessage(messages[content.action.label]),
                    external: content.action.external,
                    variant: content.variant,
                  }
            }
            renderLink={renderLink}
          />
        );
      })}
    </Rows>
  );
}
