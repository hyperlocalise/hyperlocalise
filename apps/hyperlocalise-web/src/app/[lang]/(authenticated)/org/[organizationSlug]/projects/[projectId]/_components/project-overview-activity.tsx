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
import { ArrowsClockwiseIcon, type IconProps } from "@phosphor-icons/react";
import {
  ActivityIcon,
  CancelledIcon,
  DoneIcon,
  FailedIcon,
  ForwardIcon,
  GuidelineIcon,
  InProgressIcon,
  NeedsReviewIcon,
  NextIcon,
  QueuedIcon,
} from "@/components/ui/app-icons";
import { IconTile, type IconTileTone } from "@/components/ui/icon-tile";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useState, type ComponentType, type ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title } from "@/components/ui/typography";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { cn } from "@/lib/primitives/cn";
import { RelativeTime } from "@/components/ui/relative-time";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { LanguageList } from "@/components/ui/language";

import { getJobTargetLocaleIds, type ApiJob } from "../../../jobs/_components/job-row";
import type { ContentSource } from "@/packages/projects/tracking-syncs/content-source";
import type { ProjectListRow } from "@/packages/projects/tracking-projects/project-list";

import { jobTitle } from "./project-overview-focus";
import { projectOverviewPageContentMessages as pageMessages } from "./project-overview-page-content.messages";
import { projectOverviewPanelsMessages as messages } from "./project-overview-panels.messages";
import {
  buildProjectOverviewJobItems,
  PROJECT_OVERVIEW_INLINE_LOCALES,
  type ProjectOverviewJobItem,
  type ProjectOverviewJobKind,
} from "./project-overview-view-model";

type ActivityTone = { Icon: ComponentType<IconProps>; tone: IconTileTone };

function activityTone(kind: ProjectOverviewJobKind): ActivityTone {
  switch (kind) {
    case "failed":
      return { Icon: FailedIcon, tone: "destructive" };
    case "review":
      return { Icon: NeedsReviewIcon, tone: "warning" };
    case "running":
      return { Icon: InProgressIcon, tone: "primary" };
    case "queued":
      return { Icon: QueuedIcon, tone: "subtle" };
    case "succeeded":
      return { Icon: DoneIcon, tone: "success" };
    case "cancelled":
      return { Icon: CancelledIcon, tone: "subtle" };
    case "guidance":
      return { Icon: GuidelineIcon, tone: "subtle" };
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

function ActivityTile({ tone }: { tone: ActivityTone }) {
  return (
    <IconTile tone={tone.tone}>
      <tone.Icon className="size-4" />
    </IconTile>
  );
}

function ActivityRow({
  href,
  tone,
  title,
  subtitle,
  trailing,
  highlighted,
  onHighlightEnd,
}: {
  href: string;
  tone: ActivityTone;
  title: string;
  subtitle: ReactNode;
  trailing: ReactNode;
  highlighted?: boolean;
  onHighlightEnd?: () => void;
}) {
  return (
    <Box tagName="li">
      <OrgNavLink
        href={href}
        className={cn(
          "group -mx-2 flex min-w-0 items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-accent-muted focus-visible:bg-accent-muted focus-visible:outline-none",
          highlighted && "animate-suggestion-flash motion-reduce:animate-none",
        )}
        onAnimationEnd={(event) => {
          if (highlighted && event.target === event.currentTarget) onHighlightEnd?.();
        }}
      >
        <ActivityTile tone={tone} />
        <Box tagName="span" display="flex" minWidth="0" flexSize="grow" flexDirection="column">
          <Tooltip whenTruncated>
            <TooltipTrigger
              render={<Text tagName="span" size="small" weight="medium" lineClamp={1} />}
            >
              {title}
            </TooltipTrigger>
            <TooltipContent>{title}</TooltipContent>
          </Tooltip>
          {subtitle ? (
            <Text tagName="span" size="xsmall" tone="subtle" lineClamp={1}>
              {subtitle}
            </Text>
          ) : null}
        </Box>
        {trailing ? (
          <Text
            lineClamp={1}
            tagName="span"
            size="xsmall"
            tone="subtle"
            numeric="tabular"
            flexSize="fixed"
          >
            {trailing}
          </Text>
        ) : null}
      </OrgNavLink>
    </Box>
  );
}

/** The sync that brought content in last. */
function latestSync(syncs: readonly ContentSource[]) {
  return syncs
    .filter((sync) => sync.lastSyncedAt)
    .toSorted((left, right) => (right.lastSyncedAt ?? "").localeCompare(left.lastSyncedAt ?? ""))
    .at(0);
}

type ActivityListProps = {
  organizationSlug: string;
  projectId: string;
  project: ProjectListRow;
  items: readonly ProjectOverviewJobItem[];
  isLoading: boolean;
  isError: boolean;
  providerLabel: string | null;
  /** The syncs that feed the whole project. */
  syncs?: readonly ContentSource[];
  highlightedJobIds?: ReadonlySet<string>;
  onHighlightEnd?: (jobId: string) => void;
};

function ActivityList({
  organizationSlug,
  projectId,
  syncs = [],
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
  const lastSync = latestSync(syncs);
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
      <List spacing="0">
        {lastSync ? (
          <ActivityRow
            href={buildProjectPath(organizationSlug, projectId, "sync")}
            tone={{ Icon: ArrowsClockwiseIcon, tone: "subtle" }}
            title={intl.formatMessage(messages.activitySynced)}
            subtitle={lastSync.name}
            trailing={<RelativeTime value={lastSync.lastSyncedAt} />}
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
          const locales = getJobTargetLocaleIds(job);
          return (
            <ActivityRow
              key={item.id}
              href={`${jobsHref}/${encodeURIComponent(job.id)}`}
              tone={activityTone(item.kind)}
              title={jobTitle(job, intl)}
              subtitle={
                <>
                  {statusLabel(item.kind, intl)}
                  {locales.length > 0 ? (
                    <>
                      {" "}
                      · <LanguageList locales={locales} limit={PROJECT_OVERVIEW_INLINE_LOCALES} />
                    </>
                  ) : null}
                </>
              }
              trailing={<RelativeTime value={job.updatedAt} />}
              highlighted={highlightedJobIds?.has(job.id)}
              onHighlightEnd={() => onHighlightEnd?.(job.id)}
            />
          );
        })}
      </List>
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
      <OrgNavLink
        href={jobsHref}
        className="inline-flex w-fit items-center gap-1 text-sm font-medium text-primary hover:underline"
      >
        <FormattedMessage {...messages.viewAllJobs} />
        <ForwardIcon className="size-4" />
      </OrgNavLink>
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
        className="flex w-full items-center gap-3 rounded-xl border border-border px-3 py-3 text-start outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <ActivityTile tone={{ Icon: ActivityIcon, tone: "subtle" }} />
        <Box tagName="span" display="flex" minWidth="0" flexSize="grow" flexDirection="column">
          <Text tagName="span" weight="medium">
            {title}
          </Text>
          <Text tagName="span" size="xsmall" tone="subtle" lineClamp={1}>
            {latest ? (
              <FormattedMessage
                {...messages.activityLatest}
                values={{
                  name: jobTitle(latest, intl),
                  when: <RelativeTime value={latest.updatedAt} />,
                }}
              />
            ) : (
              <FormattedMessage {...pageMessages.triageEmptyTitle} />
            )}
          </Text>
        </Box>
        <NextIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </button>
      <Sheet side="bottom" open={open} onOpenChange={setOpen}>
        <SheetContent scroll="content">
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
