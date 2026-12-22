"use client";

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
import Link from "next/link";
import { useState, type ComponentType } from "react";
import {
  ArrowRightIcon,
  ArrowsClockwiseIcon,
  BookOpenTextIcon,
  CaretRightIcon,
  CheckCircleIcon,
  ClockIcon,
  LightningIcon,
  NotePencilIcon,
  WarningCircleIcon,
  XCircleIcon,
  type IconProps,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title } from "@/components/ui/typography";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { cn } from "@/lib/primitives/cn";

import { formatRelativeTimestamp } from "../../../_components/workspace-files-shared";
import { getJobTargetLocaleIds, type ApiJob } from "../../../jobs/_components/jobs-page-view";
import type { ProjectListRow } from "../../_components/project-list";

import { jobTitle } from "./project-overview-focus";
import { projectOverviewPageContentMessages as pageMessages } from "./project-overview-page-content.messages";
import { projectOverviewPanelsMessages as messages } from "./project-overview-panels.messages";
import {
  buildProjectOverviewJobItems,
  PROJECT_OVERVIEW_INLINE_LOCALES,
  type ProjectOverviewJobItem,
  type ProjectOverviewJobKind,
} from "./project-overview-view-model";

type ActivityTone = { Icon: ComponentType<IconProps>; className: string };

function activityTone(kind: ProjectOverviewJobKind): ActivityTone {
  switch (kind) {
    case "failed":
      return { Icon: WarningCircleIcon, className: "bg-destructive-muted text-destructive" };
    case "review":
      return { Icon: NotePencilIcon, className: "bg-primary-muted text-primary" };
    case "running":
      return { Icon: LightningIcon, className: "bg-primary-muted text-primary" };
    case "queued":
      return { Icon: ClockIcon, className: "bg-muted text-muted-foreground" };
    case "succeeded":
      return { Icon: CheckCircleIcon, className: "bg-success-muted text-success" };
    case "cancelled":
      return { Icon: XCircleIcon, className: "bg-muted text-muted-foreground" };
    case "guidance":
      return { Icon: BookOpenTextIcon, className: "bg-muted text-muted-foreground" };
    default:
      return assertNever(kind);
  }
}

function statusLabel(kind: ProjectOverviewJobKind, intl: IntlShape) {
  switch (kind) {
    case "failed":
      return intl.formatMessage(messages.statusFailed);
    case "review":
      return intl.formatMessage(messages.statusReview);
    case "running":
      return intl.formatMessage(messages.statusRunning);
    case "queued":
      return intl.formatMessage(messages.statusQueued);
    case "succeeded":
      return intl.formatMessage(messages.statusSucceeded);
    case "cancelled":
      return intl.formatMessage(messages.statusCancelled);
    case "guidance":
      return intl.formatMessage(messages.guidanceCta);
    default:
      return assertNever(kind);
  }
}

function localeSummary(job: ApiJob, intl: IntlShape) {
  const locales = getJobTargetLocaleIds(job);
  if (locales.length === 0) return null;
  return locales.length <= PROJECT_OVERVIEW_INLINE_LOCALES
    ? intl.formatList(locales.map((locale) => formatLocaleDisplayName(intl, locale)))
    : locales.join(", ");
}

function ActivityIcon({ tone }: { tone: ActivityTone }) {
  return (
    <span
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-lg",
        tone.className,
      )}
      aria-hidden
    >
      <tone.Icon className="size-4" />
    </span>
  );
}

function ActivityRow({
  href,
  tone,
  title,
  subtitle,
  trailing,
  trailingTitle,
  highlighted,
  onHighlightEnd,
}: {
  href: string;
  tone: ActivityTone;
  title: string;
  subtitle: string | null;
  trailing: string | null;
  trailingTitle?: string;
  highlighted?: boolean;
  onHighlightEnd?: () => void;
}) {
  return (
    <li>
      <Link
        href={href}
        className={cn(
          "group -mx-2 flex min-w-0 items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none",
          highlighted && "animate-suggestion-flash motion-reduce:animate-none",
        )}
        onAnimationEnd={(event) => {
          if (highlighted && event.target === event.currentTarget) onHighlightEnd?.();
        }}
      >
        <ActivityIcon tone={tone} />
        <span className="flex min-w-0 flex-1 flex-col">
          <Text tagName="span" size="small" weight="medium" lineClamp={1} title={title}>
            {title}
          </Text>
          {subtitle ? (
            <Text tagName="span" size="xsmall" tone="subtle" lineClamp={1}>
              {subtitle}
            </Text>
          ) : null}
        </span>
        {trailing ? (
          <Text
            tagName="span"
            size="xsmall"
            tone="subtle"
            numeric="tabular"
            className="shrink-0 whitespace-nowrap"
            title={trailingTitle}
          >
            {trailing}
          </Text>
        ) : null}
      </Link>
    </li>
  );
}

type ActivityListProps = {
  organizationSlug: string;
  projectId: string;
  project: ProjectListRow;
  items: readonly ProjectOverviewJobItem[];
  isLoading: boolean;
  isError: boolean;
  providerLabel: string | null;
  highlightedJobIds?: ReadonlySet<string>;
  onHighlightEnd?: (jobId: string) => void;
};

function ActivityList({
  organizationSlug,
  projectId,
  project,
  items,
  isLoading,
  isError,
  providerLabel,
  highlightedJobIds,
  onHighlightEnd,
}: ActivityListProps) {
  const intl = useIntl();
  const jobsHref = buildProjectPath(organizationSlug, projectId, "jobs");
  const settingsHref = buildProjectPath(organizationSlug, projectId, "settings");
  const hasJobs = items.some((item) => item.job);

  if (isLoading) {
    return (
      <Rows spacing="1u">
        <Skeleton height={10} width="full" />
        <Skeleton height={10} width="full" />
        <Skeleton height={10} width="full" />
      </Rows>
    );
  }

  return (
    <Rows spacing="1u">
      <ul className="flex flex-col">
        {project.lastSyncedAt ? (
          <ActivityRow
            href={settingsHref}
            tone={{ Icon: ArrowsClockwiseIcon, className: "bg-muted text-muted-foreground" }}
            title={intl.formatMessage(messages.activitySynced)}
            subtitle={providerLabel}
            trailing={formatRelativeTimestamp(project.lastSyncedAt, intl)}
            trailingTitle={intl.formatDate(project.lastSyncedAt, {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          />
        ) : null}
        {items.map((item) => {
          if (item.kind === "guidance" || !item.job) {
            return (
              <ActivityRow
                key={item.id}
                href={settingsHref}
                tone={activityTone("guidance")}
                title={intl.formatMessage(pageMessages.triageGuidanceTitle)}
                subtitle={null}
                trailing={intl.formatMessage(messages.guidanceCta)}
              />
            );
          }
          const job = item.job;
          const locales = localeSummary(job, intl);
          return (
            <ActivityRow
              key={item.id}
              href={`${jobsHref}/${encodeURIComponent(job.id)}`}
              tone={activityTone(item.kind)}
              title={jobTitle(job, intl)}
              subtitle={[statusLabel(item.kind, intl), locales].filter(Boolean).join(" · ")}
              trailing={formatRelativeTimestamp(job.updatedAt, intl)}
              trailingTitle={intl.formatDate(job.updatedAt, {
                dateStyle: "medium",
                timeStyle: "short",
              })}
              highlighted={highlightedJobIds?.has(job.id)}
              onHighlightEnd={() => onHighlightEnd?.(job.id)}
            />
          );
        })}
      </ul>
      {!hasJobs ? (
        <Rows spacing="0.5u">
          <Text size="small" weight="medium">
            <FormattedMessage
              {...(isError ? messages.jobsUnavailable : pageMessages.triageEmptyTitle)}
            />
          </Text>
          {isError ? null : (
            <Text size="small" tone="subtle" wrapStyle="pretty">
              {providerLabel ? (
                <FormattedMessage {...messages.noJobsYetTms} values={{ provider: providerLabel }} />
              ) : (
                <FormattedMessage {...messages.noJobsYetDescription} />
              )}
            </Text>
          )}
        </Rows>
      ) : null}
      <Link
        href={jobsHref}
        className="inline-flex w-fit items-center gap-1 text-sm font-medium text-primary hover:underline"
      >
        <FormattedMessage {...messages.viewAllJobs} />
        <ArrowRightIcon className="size-3.5" />
      </Link>
    </Rows>
  );
}

export type ProjectOverviewActivityProps = Omit<ActivityListProps, "items"> & {
  jobs: readonly ApiJob[];
};

function useActivityItems(project: ProjectListRow, jobs: readonly ApiJob[]) {
  return buildProjectOverviewJobItems({
    jobs,
    isNative: project.source === "native",
    hasTranslationGuidance: Boolean(project.translationContextValue?.trim()),
  });
}

/** Recent jobs and syncs, newest first. */
export function ProjectOverviewActivity(props: ProjectOverviewActivityProps) {
  const items = useActivityItems(props.project, props.jobs);
  return (
    <Rows spacing="1u" tagName="section" aria-labelledby="project-overview-activity">
      <Title tagName="h2" typographyRole="section-title" id="project-overview-activity">
        <FormattedMessage
          {...(props.providerLabel ? messages.recentJobsTitle : messages.activityTitle)}
        />
      </Title>
      <ActivityList {...props} items={items} />
    </Rows>
  );
}

/** Mobile: one row with the latest item; the full list opens in a bottom sheet. */
export function ProjectOverviewMobileActivity(props: ProjectOverviewActivityProps) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const items = useActivityItems(props.project, props.jobs);
  const latest = items.find((item) => item.job)?.job;
  const title = intl.formatMessage(
    props.providerLabel ? messages.recentJobsTitle : messages.activityTitle,
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-3 rounded-xl border border-border px-3 py-3 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ActivityIcon tone={{ Icon: ClockIcon, className: "bg-muted text-muted-foreground" }} />
        <span className="flex min-w-0 flex-1 flex-col">
          <Text tagName="span" weight="medium">
            {title}
          </Text>
          <Text tagName="span" size="xsmall" tone="subtle" lineClamp={1}>
            {latest ? (
              <FormattedMessage
                {...messages.activityLatest}
                values={{
                  name: jobTitle(latest, intl),
                  when: formatRelativeTimestamp(latest.updatedAt, intl),
                }}
              />
            ) : (
              <FormattedMessage {...pageMessages.triageEmptyTitle} />
            )}
          </Text>
        </span>
        <CaretRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      <Sheet side="bottom" open={open} onOpenChange={setOpen}>
        <SheetContent className="max-h-[85dvh] overflow-hidden rounded-t-2xl" scroll="content">
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
          </SheetHeader>
          <Box paddingX="2u" paddingBottom="3u">
            <ActivityList {...props} items={items} />
          </Box>
        </SheetContent>
      </Sheet>
    </>
  );
}
