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

import { DoneIcon, InProgressIcon, ProblemIcon } from "@/components/ui/app-icons";
import { Row } from "@/components/ui/layout/row";
import type { SemanticIntent } from "@/components/ui/semantic-intent";
import { createElement, useEffect, useState, type ComponentType, type ReactNode } from "react";
import {
  CaretDownIcon,
  CaretRightIcon,
  ClockCounterClockwiseIcon,
  HandGrabbingIcon,
  type IconProps,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Text, TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { isUnansweredTask } from "@/lib/projects/jobs/person-task";
import { RelativeTime } from "@/components/ui/relative-time";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { JOB_STATUS_KINDS } from "./job-status-kind";
import { columnStyles, useJobContentEditorHref, type ColumnKey } from "./jobs-kanban-board";
import type { MyJobsTab } from "./jobs-list-url-state";
import {
  formatJobKind,
  formatJobTime,
  getJobName,
  getJobTargetLocaleIds,
  JobSourceLabel,
  type JobRow,
  type JobsErrorRenderer,
  type JobsLinkRenderer,
} from "./job-row";
import { getJobDisplayStatusMessage, jobsPageViewMessages } from "./jobs-page-view.messages";
import {
  buildJobDetailHref,
  compareUrgentFirst,
  getDueUrgency,
  isKanbanStatus,
  jobDueDate,
} from "./jobs-view-helpers";
import { JobUrgentBadge } from "./urgent-badge";
import {
  buildMyJobsSections,
  countActiveJobs,
  countAttentionJobs,
  isClosedJob,
  myJobRowAction,
  pickDefaultMyJobsTab,
  stripDefaultTitleTimestamp,
  type MyJobsIntent,
  type MyJobsItem,
  type MyJobsSection,
} from "./my-jobs-model";
import { myJobsViewMessages as messages } from "./my-jobs-view.messages";
import { formatLocaleList } from "./provider-crowdin-job-display";

/** Long sections show this many rows, then a button for the rest. */
const SECTION_PAGE_SIZE = 10;
const MAX_VISIBLE_LOCALES = 3;
const COLLAPSED_BY_DEFAULT = new Set<MyJobsIntent>(["stale", "completed"]);

type SectionStyle = {
  icon: ComponentType<IconProps>;
  iconClassName: string;
  countIntent: SemanticIntent;
};

/*
 * Each section has its own hue on the icon and count: amber for work that needs you, blue for work
 * under way, grey for idle, green for done. Icons carry the same meaning without color.
 */
const sectionStyles: Record<MyJobsIntent, SectionStyle> = {
  attention: {
    icon: ProblemIcon,
    iconClassName: "text-warning",
    countIntent: "warning",
  },
  in_progress: {
    icon: InProgressIcon,
    iconClassName: "text-info",
    countIntent: "info",
  },
  stale: {
    icon: ClockCounterClockwiseIcon,
    iconClassName: "text-subtle-foreground",
    countIntent: "neutral",
  },
  completed: {
    icon: DoneIcon,
    iconClassName: "text-success",
    countIntent: "success",
  },
};

/** A colored edge on the rows that need someone, so they stand out inside their section. */
function rowAccentClassName(job: JobRow) {
  if (job.status === "failed") return "border-s-destructive";
  if (job.status === "waiting_for_review") return "border-s-warning";
  return "border-s-transparent";
}

type RowContext = {
  buildDetailHref: typeof buildJobDetailHref;
  intent: MyJobsIntent;
  now: number;
  organizationSlug: string;
  renderJobLink: JobsLinkRenderer;
  tab: MyJobsTab;
};

function statusKey(job: JobRow): ColumnKey {
  return isKanbanStatus(job.status) ? job.status : "other";
}

function JobStatusIcon({ job }: { job: JobRow }) {
  const intl = useIntl();
  const style = columnStyles[statusKey(job)];
  const label = isKanbanStatus(job.status)
    ? intl.formatMessage(getJobDisplayStatusMessage(job))
    : job.status;

  return createElement(style.icon, {
    "aria-label": label,
    role: "img",
    className: cn("size-4 shrink-0", style.iconClassName),
  });
}

function JobStatusText({ job }: { job: JobRow }) {
  const intl = useIntl();
  if (!isKanbanStatus(job.status)) {
    return (
      <Badge intent="neutral" appearance="muted" size="xs">
        {job.status}
      </Badge>
    );
  }
  return (
    <StatusBadge status={JOB_STATUS_KINDS[job.status]} size="xs">
      {intl.formatMessage(getJobDisplayStatusMessage(job))}
    </StatusBadge>
  );
}

function LocaleChips({ localeIds }: { localeIds: string[] }) {
  const visible = localeIds.slice(0, MAX_VISIBLE_LOCALES);
  const hiddenCount = localeIds.length - visible.length;
  if (localeIds.length === 0) return null;

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Box
            tagName="span"
            minWidth="0"
            display="flex"
            alignY="center"
            spacing="0.5u"
            hideBelow="medium"
          />
        }
      >
        {visible.map((localeId) => (
          <Badge key={localeId} variant="secondary" size="xs" font="mono">
            {localeId}
          </Badge>
        ))}
        {hiddenCount > 0 ? (
          <Text tagName="span" flexSize="fixed" size="xxsmall" lineHeight="none" tone="subtle">
            +{hiddenCount}
          </Text>
        ) : null}
      </TooltipTrigger>
      <TooltipContent>{formatLocaleList(localeIds)}</TooltipContent>
    </Tooltip>
  );
}

function JobTime({ job, now }: { job: JobRow; now: number }) {
  const dueDate = jobDueDate(job);
  const value = dueDate ?? job.completedAt ?? job.updatedAt;
  const time = <RelativeTime value={value} distant="relative" now={now} />;
  // Due dates only matter while the job is open.
  const urgency = dueDate && !isClosedJob(job) ? getDueUrgency(dueDate, now) : null;

  return (
    <span
      className={cn(
        "hidden min-w-[5.5rem] shrink-0 text-end text-xs tabular-nums sm:block",
        urgency === "overdue"
          ? "font-medium text-destructive"
          : urgency === "soon"
            ? "font-medium text-warning"
            : "text-muted-foreground",
      )}
    >
      {dueDate ? (
        <FormattedMessage {...jobsPageViewMessages.dueMeta} values={{ due: time }} />
      ) : (
        time
      )}
    </span>
  );
}

function jobSubtitle(job: JobRow, intl: ReturnType<typeof useIntl>) {
  return [formatJobKind(job, intl), job.projectName].filter(Boolean).join(" · ");
}

function myJobTitle(job: JobRow, intl: ReturnType<typeof useIntl>) {
  return stripDefaultTitleTimestamp(getJobName(job, intl));
}

function MyJobActionButton({ job, context }: { job: JobRow; context: RowContext }) {
  const intl = useIntl();
  const projectId = job.projectId;
  const editorHref = useJobContentEditorHref(context.organizationSlug, projectId, job);
  const detailHref = context.buildDetailHref(context.organizationSlug, projectId, job.id);
  const action = myJobRowAction(job, {
    tab: context.tab,
    intent: context.intent,
    canOpenEditor: Boolean(editorHref),
  });
  if (!action) return null;

  if (action.kind === "view_error" || action.kind === "details") {
    if (!detailHref) return null;
    return context.renderJobLink({
      href: detailHref,
      kind: "details",
      children: intl.formatMessage(
        action.kind === "view_error" ? messages.actionViewError : messages.actionDetails,
      ),
    });
  }

  if (!editorHref) return null;
  return context.renderJobLink({
    href: editorHref,
    kind: action.emphasis === "primary" ? "content-editor" : "quiet",
    children: intl.formatMessage(
      action.kind === "review" ? messages.actionReview : messages.actionOpenEditor,
    ),
  });
}

function TitleLink({
  children,
  context,
  job,
}: {
  children: ReactNode;
  context: RowContext;
  job: JobRow;
}) {
  const detailHref = context.buildDetailHref(context.organizationSlug, job.projectId, job.id);
  if (!detailHref)
    return (
      <Box minWidth="0" paddingY="0.5u">
        {children}
      </Box>
    );
  return context.renderJobLink({ href: detailHref, kind: "title", children });
}

function MyJobRow({ context, job }: { context: RowContext; job: JobRow }) {
  const intl = useIntl();

  return (
    <div
      className={cn(
        "flex items-center gap-3 border-s-2 px-3 py-2 text-sm hover:bg-accent-muted",
        rowAccentClassName(job),
      )}
      data-job-id={job.id}
    >
      <Box minWidth="0" flexSize="grow">
        <TitleLink context={context} job={job}>
          <Box tagName="span" minWidth="0">
            <Text
              tagName="span"
              display="block"
              lineClamp={1}
              weight="medium"
              tone="content"
              size="inherit"
            >
              {myJobTitle(job, intl)}
            </Text>
            <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs font-normal text-muted-foreground">
              <JobStatusText job={job} />
              <JobUrgentBadge job={job} />
              {context.tab === "assigned" && isUnansweredTask(job) ? (
                <Badge intent="info" appearance="muted" size="xs">
                  <FormattedMessage {...messages.acceptOrDecline} />
                </Badge>
              ) : null}
              <Text tagName="span" size="inherit" aria-hidden>
                ·
              </Text>
              <Text tagName="span" lineClamp={1} size="inherit">
                {jobSubtitle(job, intl)}
              </Text>
            </span>
          </Box>
        </TitleLink>
      </Box>
      {job.externalProviderKind ? (
        <Box flexSize="fixed" hideBelow="small">
          <JobSourceLabel job={job} compact />
        </Box>
      ) : null}
      <LocaleChips localeIds={getJobTargetLocaleIds(job)} />
      <JobTime job={job} now={context.now} />
      <Column width="7.5rem" alignY="center">
        <Row spacing="0" alignX="end">
          <MyJobActionButton job={job} context={context} />
        </Row>
      </Column>
    </div>
  );
}

function RelatedJobChildRow({ context, job }: { context: RowContext; job: JobRow }) {
  const localeIds = getJobTargetLocaleIds(job);
  const label = formatLocaleList(localeIds);

  return (
    <div
      className="flex items-center gap-3 py-1.5 ps-10 pe-3 text-sm hover:bg-accent-muted"
      data-job-id={job.id}
    >
      <JobStatusIcon job={job} />
      <Column alignY="center">
        <TitleLink context={context} job={job}>
          <Text tagName="span" display="block" lineClamp={1} tone="content" size="inherit">
            {label}
          </Text>
        </TitleLink>
      </Column>
      <JobTime job={job} now={context.now} />
      <Column width="7.5rem" alignY="center">
        <Row spacing="0" alignX="end">
          <MyJobActionButton job={job} context={context} />
        </Row>
      </Column>
    </div>
  );
}

function RelatedJobsRow({ context, item }: { context: RowContext; item: MyJobsItem }) {
  const intl = useIntl();
  const [expanded, setExpanded] = useState(false);
  const [first] = item.jobs;
  if (!first) return null;
  const title = myJobTitle(first, intl);
  const localeIds = [...new Set(item.jobs.flatMap((job) => getJobTargetLocaleIds(job)))];

  return (
    <Box>
      <div
        className={cn(
          "flex items-center gap-3 border-s-2 px-3 py-2 text-sm hover:bg-accent-muted",
          rowAccentClassName(first),
        )}
      >
        <button
          type="button"
          className="-mx-2 flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1 text-start hover:bg-accent-muted"
          aria-expanded={expanded}
          aria-label={intl.formatMessage(
            expanded ? messages.collapseRelatedAria : messages.expandRelatedAria,
            { count: item.jobs.length, title },
          )}
          onClick={() => setExpanded((current) => !current)}
        >
          {createElement(expanded ? CaretDownIcon : CaretRightIcon, {
            className: "size-3.5 shrink-0 text-muted-foreground",
          })}
          <Box tagName="span" minWidth="0">
            <Text
              tagName="span"
              display="block"
              lineClamp={1}
              weight="medium"
              tone="content"
              size="inherit"
            >
              {title}
            </Text>
            <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs font-normal text-muted-foreground">
              <JobStatusText job={first} />
              <JobUrgentBadge job={first} />
              <Text tagName="span" size="inherit" aria-hidden>
                ·
              </Text>
              <Text tagName="span" lineClamp={1} size="inherit">
                {[
                  intl.formatMessage(messages.relatedJobsCount, { count: item.jobs.length }),
                  jobSubtitle(first, intl),
                ].join(" · ")}
              </Text>
            </span>
          </Box>
        </button>
        <LocaleChips localeIds={localeIds} />
        <JobTime job={first} now={context.now} />
        <Column width="7.5rem" />
      </div>
      {expanded ? (
        <Box border="top" borderTone="faint" background="faint">
          {item.jobs.map((job) => (
            <RelatedJobChildRow key={job.id} context={context} job={job} />
          ))}
        </Box>
      ) : null}
    </Box>
  );
}

function sectionTitle(intent: MyJobsIntent, intl: ReturnType<typeof useIntl>) {
  switch (intent) {
    case "attention":
      return intl.formatMessage(messages.sectionAttention);
    case "in_progress":
      return intl.formatMessage(messages.sectionInProgress);
    case "stale":
      return intl.formatMessage(messages.sectionStale);
    case "completed":
      return intl.formatMessage(messages.sectionCompleted);
  }
}

function sectionDescription(
  intent: MyJobsIntent,
  tab: MyJobsTab,
  intl: ReturnType<typeof useIntl>,
) {
  if (intent === "attention") {
    return intl.formatMessage(
      tab === "assigned"
        ? messages.sectionAttentionAssignedDescription
        : messages.sectionAttentionCreatedDescription,
    );
  }
  if (intent === "stale") return intl.formatMessage(messages.sectionStaleDescription);
  return null;
}

function MyJobsSectionCard({
  context,
  section,
}: {
  context: Omit<RowContext, "intent">;
  section: MyJobsSection;
}) {
  const intl = useIntl();
  const [collapsed, setCollapsed] = useState(COLLAPSED_BY_DEFAULT.has(section.intent));
  const [visibleCount, setVisibleCount] = useState(SECTION_PAGE_SIZE);
  const title = sectionTitle(section.intent, intl);
  const description = sectionDescription(section.intent, context.tab, intl);
  const rowContext: RowContext = { ...context, intent: section.intent };
  const visibleItems = section.items.slice(0, visibleCount);
  const hiddenCount = section.items.length - visibleItems.length;
  const style = sectionStyles[section.intent];

  return (
    <section
      className="overflow-hidden rounded-xl border border-border bg-card"
      data-my-jobs-section={section.intent}
      aria-label={title}
    >
      <button
        type="button"
        className="flex w-full items-center gap-2 bg-muted-faint px-3 py-2.5 text-start transition-colors hover:bg-accent-muted"
        aria-expanded={!collapsed}
        onClick={() => setCollapsed((current) => !current)}
      >
        {createElement(collapsed ? CaretRightIcon : CaretDownIcon, {
          className: "size-3.5 shrink-0 text-muted-foreground",
        })}
        {createElement(style.icon, {
          "aria-hidden": true,
          weight: "fill",
          className: cn("size-4 shrink-0", style.iconClassName),
        })}
        <Text tagName="span" size="small" weight="medium" tone="content">
          {title}
        </Text>
        <Badge intent={style.countIntent} appearance="muted" size="sm" numeric="tabular">
          {section.jobCount}
        </Badge>
        {description ? (
          <span className="ms-2 hidden truncate text-xs text-muted-foreground sm:inline">
            {description}
          </span>
        ) : null}
      </button>
      {collapsed ? null : (
        <Box border="top" borderTone="faint">
          <Rows spacing="0" dividers="faint">
            {visibleItems.map((item) =>
              item.jobs.length > 1 ? (
                <RelatedJobsRow key={item.key} context={rowContext} item={item} />
              ) : item.jobs[0] ? (
                <MyJobRow key={item.key} context={rowContext} job={item.jobs[0]} />
              ) : null,
            )}
            {hiddenCount > 0 ? (
              <Box paddingX="1.5u" paddingY="1u">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setVisibleCount((current) => current + SECTION_PAGE_SIZE * 5)}
                >
                  <FormattedMessage {...messages.showMore} values={{ count: hiddenCount }} />
                </Button>
              </Box>
            ) : null}
          </Rows>
        </Box>
      )}
    </section>
  );
}

function MyJobsLoading() {
  const intl = useIntl();
  return (
    <Box
      role="status"
      overflow="hidden"
      borderRadius="panel"
      border="standard"
      background="surface"
      aria-busy="true"
      aria-label={intl.formatMessage(messages.loadingAria)}
    >
      {Array.from({ length: 5 }).map((_, index) => (
        <Box
          key={index}
          display="flex"
          alignY="center"
          spacing="1.5u"
          paddingX="1.5u"
          paddingY="1.5u"
        >
          <Skeleton shape="round" size={4} />
          <Skeleton height={4} width={64} maxWidth="1/2" />
          <Skeleton height={4} width={16} align="end" />
          <Skeleton height={7} width={24} />
        </Box>
      ))}
    </Box>
  );
}

function MyJobsNotice({ children }: { children: ReactNode }) {
  return (
    <Empty size="compact" frame="dashed">
      <EmptyDescription>{children}</EmptyDescription>
    </Empty>
  );
}

type TabPanelProps = {
  buildDetailHref: typeof buildJobDetailHref;
  error?: unknown;
  extraError?: unknown;
  hasFilters: boolean;
  isExtraLoading?: boolean;
  isLoading: boolean;
  jobs: JobRow[];
  now: number;
  organizationSlug: string;
  renderError: JobsErrorRenderer;
  renderJobLink: JobsLinkRenderer;
  tab: MyJobsTab;
};

function MyJobsTabPanel({
  buildDetailHref,
  error,
  extraError,
  hasFilters,
  isExtraLoading = false,
  isLoading,
  jobs,
  now,
  organizationSlug,
  renderError,
  renderJobLink,
  tab,
}: TabPanelProps) {
  if (error) {
    return (
      <Box
        borderRadius="panel"
        border="standard"
        background="surface"
        paddingX="2u"
        paddingY="5u"
        textAlign="center"
      >
        {renderError({ error, organizationSlug })}
      </Box>
    );
  }

  if (isLoading) return <MyJobsLoading />;

  const sections = buildMyJobsSections(jobs, tab, now);
  const hasOpenWork = sections.some(
    (section) => section.intent === "attention" || section.intent === "in_progress",
  );
  const context = { buildDetailHref, now, organizationSlug, renderJobLink, tab };

  return (
    <Rows spacing="2u">
      {extraError ? (
        <Box
          borderRadius="panel"
          border="standard"
          background="surface"
          paddingX="2u"
          paddingY="3u"
          textAlign="center"
        >
          {renderError({ error: extraError, organizationSlug })}
        </Box>
      ) : null}
      {isExtraLoading ? (
        <MyJobsNotice>
          <FormattedMessage {...messages.loadingProviderJobs} />
        </MyJobsNotice>
      ) : null}
      {jobs.length === 0 ? (
        hasFilters ? (
          <MyJobsNotice>
            <FormattedMessage {...messages.emptyFiltered} />
          </MyJobsNotice>
        ) : (
          <Empty frame="dashed">
            <EmptyHeader>
              <EmptyScene scene="languages" />
              <EmptyTitle>
                <FormattedMessage
                  {...(tab === "assigned" ? messages.emptyAssigned : messages.emptyCreated)}
                />
              </EmptyTitle>
            </EmptyHeader>
          </Empty>
        )
      ) : (
        <>
          {hasOpenWork ? null : (
            <Empty frame="dashed">
              <EmptyHeader>
                <EmptyScene scene="rest" />
                <EmptyTitle>
                  <FormattedMessage {...messages.allCaughtUpTitle} />
                </EmptyTitle>
                <EmptyDescription>
                  <FormattedMessage {...messages.allCaughtUpDescription} />
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          {sections.map((section) => (
            <MyJobsSectionCard key={section.intent} context={context} section={section} />
          ))}
        </>
      )}
    </Rows>
  );
}

function TabLabel({
  activeCount,
  label,
  needsAttention,
}: {
  activeCount: number;
  label: string;
  needsAttention: boolean;
}) {
  const intl = useIntl();
  return (
    <>
      <Text tagName="span" size="inherit">
        {label}
      </Text>
      {activeCount > 0 ? (
        <Badge
          variant={needsAttention ? "warning" : "secondary"}
          size="sm"
          numeric="tabular"
          aria-label={intl.formatMessage(messages.activeCountAria, { count: activeCount })}
        >
          {activeCount}
        </Badge>
      ) : null}
    </>
  );
}

/** Unclaimed tasks the person may claim. Each opens the task's page, where Claim is. */
function AvailableJobsCard({
  context,
  jobs,
}: {
  context: Omit<RowContext, "intent" | "tab">;
  jobs: JobRow[];
}) {
  const intl = useIntl();
  return (
    <section
      className="rounded-xl border border-category-2-border bg-card"
      aria-label={intl.formatMessage(messages.availableTitle)}
    >
      <Box
        tagName="header"
        display="flex"
        alignY="center"
        spacing="1u"
        border="bottom"
        borderTone="faint"
        paddingX="2u"
        paddingY="1.5u"
      >
        <HandGrabbingIcon className="size-4 text-category-2" aria-hidden />
        <TypographyP size="small" weight="medium" tone="content">
          <FormattedMessage {...messages.availableTitle} />
        </TypographyP>
        <Badge variant="secondary" size="sm" numeric="tabular">
          {jobs.length}
        </Badge>
        <Box tagName="span" pushToEnd textSize="xsmall" textTone="subtle">
          <FormattedMessage {...messages.availableDescription} />
        </Box>
      </Box>
      <Rows tagName="ul" role="list" spacing="0" dividers="faint">
        {jobs.toSorted(compareUrgentFirst).map((job) => {
          const detailHref = context.buildDetailHref(
            context.organizationSlug,
            job.projectId,
            job.id,
          );
          const due = jobDueDate(job);
          return (
            <Box
              tagName="li"
              key={job.id}
              display="flex"
              alignY="center"
              spacing="1.5u"
              paddingX="2u"
              paddingY="1u"
            >
              <Column alignY="center">
                {detailHref
                  ? context.renderJobLink({
                      href: detailHref,
                      kind: "title",
                      children: (
                        <Row
                          tagName="span"
                          spacing="0.5u"
                          alignY="center"
                          constrainChildren={false}
                          width="auto"
                        >
                          <Text tagName="span" lineClamp={1} size="inherit">
                            {myJobTitle(job, intl)}
                          </Text>
                          <JobUrgentBadge job={job} />
                        </Row>
                      ),
                    })
                  : myJobTitle(job, intl)}
                <Text lineClamp={1} size="xsmall" tone="subtle">
                  {[
                    jobSubtitle(job, intl),
                    due
                      ? intl.formatMessage(messages.availableDue, {
                          when: formatJobTime(due, intl, context.now),
                        })
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </Column>
              {detailHref
                ? context.renderJobLink({
                    href: detailHref,
                    kind: "details",
                    children: intl.formatMessage(messages.availableAction),
                  })
                : null}
            </Box>
          );
        })}
      </Rows>
    </section>
  );
}

export function MyJobsView({
  assignedJobs,
  availableJobs = [],
  buildJobDetailHref: buildDetailHref = buildJobDetailHref,
  createdJobs,
  hasFilters,
  isAssignedLoading,
  isCreatedLoading,
  isTmsLoading = false,
  nativeError,
  now: nowProp,
  onTabChange,
  organizationSlug,
  renderError,
  renderJobLink,
  showCreatedTab,
  tab,
  tmsError,
}: {
  /** Jobs assigned to you, from Hyperlocalise and the connected TMS together. */
  assignedJobs: JobRow[];
  /** Unclaimed tasks you may claim. */
  availableJobs?: JobRow[];
  buildJobDetailHref?: typeof buildJobDetailHref;
  createdJobs: JobRow[];
  hasFilters: boolean;
  isAssignedLoading: boolean;
  isCreatedLoading: boolean;
  isTmsLoading?: boolean;
  nativeError?: unknown;
  now?: number;
  onTabChange?: (tab: MyJobsTab) => void;
  organizationSlug: string;
  renderError: JobsErrorRenderer;
  renderJobLink: JobsLinkRenderer;
  /** False for a vendor, who has only the Assigned list. */
  showCreatedTab: boolean;
  tab?: MyJobsTab;
  tmsError?: unknown;
}) {
  const intl = useIntl();
  const [mountedAt] = useState(() => Date.now());
  const now = nowProp ?? mountedAt;
  const [localTab, setLocalTab] = useState<MyJobsTab | undefined>(undefined);
  const [defaultTab, setDefaultTab] = useState<MyJobsTab | undefined>(undefined);
  const isLoaded = !isAssignedLoading && !isCreatedLoading;

  useEffect(() => {
    if (defaultTab || !isLoaded) return;
    setDefaultTab(
      showCreatedTab ? pickDefaultMyJobsTab(assignedJobs, createdJobs, now) : "assigned",
    );
  }, [assignedJobs, createdJobs, defaultTab, isLoaded, now, showCreatedTab]);

  const activeTab: MyJobsTab = showCreatedTab
    ? (tab ?? localTab ?? defaultTab ?? "assigned")
    : "assigned";
  const shared = { buildDetailHref, hasFilters, now, organizationSlug, renderError, renderJobLink };
  const assignedPanel = (
    <MyJobsTabPanel
      {...shared}
      tab="assigned"
      jobs={assignedJobs}
      isLoading={isAssignedLoading}
      error={nativeError}
      extraError={tmsError}
      isExtraLoading={isTmsLoading}
    />
  );

  const availableCard =
    availableJobs.length > 0 ? <AvailableJobsCard context={shared} jobs={availableJobs} /> : null;

  if (!showCreatedTab) {
    return (
      <Rows spacing="1.5u">
        {availableCard}
        <TypographyP size="small" weight="medium" tone="content">
          <FormattedMessage {...jobsPageViewMessages.sectionAssignedToMe} />
        </TypographyP>
        {assignedPanel}
      </Rows>
    );
  }

  return (
    <Rows spacing="2u">
      {availableCard}
      <Tabs
        value={activeTab}
        onValueChange={(value) => {
          const next = value as MyJobsTab;
          setLocalTab(next);
          onTabChange?.(next);
        }}
        spacing="2u"
      >
        <TabsList variant="line" aria-label={intl.formatMessage(messages.tabsAriaLabel)}>
          <TabsTrigger value="assigned">
            <TabLabel
              label={intl.formatMessage(jobsPageViewMessages.sectionAssignedToMe)}
              activeCount={countActiveJobs(assignedJobs, now)}
              needsAttention={countAttentionJobs(assignedJobs, "assigned", now) > 0}
            />
          </TabsTrigger>
          <TabsTrigger value="created">
            <TabLabel
              label={intl.formatMessage(jobsPageViewMessages.sectionCreatedByMe)}
              activeCount={countActiveJobs(createdJobs, now)}
              needsAttention={countAttentionJobs(createdJobs, "created", now) > 0}
            />
          </TabsTrigger>
        </TabsList>
        <TabsContent value="assigned">{assignedPanel}</TabsContent>
        <TabsContent value="created">
          <MyJobsTabPanel
            {...shared}
            tab="created"
            jobs={createdJobs}
            isLoading={isCreatedLoading}
            error={nativeError}
          />
        </TabsContent>
      </Tabs>
    </Rows>
  );
}
