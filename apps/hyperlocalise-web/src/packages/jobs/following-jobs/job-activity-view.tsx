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
import { CancelledIcon, DoneIcon, FailedIcon } from "@/components/ui/app-icons";
import { List } from "@/components/ui/list";
import { useState, type ReactNode } from "react";
import {
  ArrowClockwiseIcon,
  ArrowCounterClockwiseIcon,
  PencilSimpleIcon,
  UserCircleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { Rows } from "@/components/ui/layout/rows";
import { AgentProgress, AgentProgressFinish } from "@/components/ui/agent-progress";
import { Column } from "@/components/ui/layout/column";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusIcon, type StatusPanelStatus } from "@/components/ui/status-panel";
import { Text, Title } from "@/components/ui/typography";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { unicornDoneWord } from "@/lib/i18n/unicorn-words";
import { cn } from "@/lib/primitives/cn";

import type { JobDetailField, JobRetryPlan } from "./job-event";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { RelativeTime } from "@/components/ui/relative-time";
import { Language } from "@/components/ui/language";
import { formatRelativeTimestamp } from "@/lib/time-zone/format-timestamp";
import { percentOf } from "@/lib/primitives/percent-done";

import {
  isRetryWaiting,
  remainingStrings,
  type JobActivityAction,
  type JobActivityItem,
  type JobActivityLocale,
  type JobActivityLocaleStatus,
  type JobActivityRun,
  type JobActivityRunStage,
} from "./job-activity";
import { jobActivityViewMessages as messages } from "./job-activity-view.messages";
import { jobFailureCodeMessage, jobRetryCauseMessage } from "./job-failure-code";
import { JobRunTimeline } from "./inspecting-runs/job-run-timeline";

/** An underlined link to another job. It takes the size and colour of the text around it. */
export type JobLinkRenderer = (props: { jobId: string; children: ReactNode }) => ReactNode;

export type JobActivityViewProps = {
  /** `null` while the first load is in flight. */
  items: JobActivityItem[] | null;
  /** The failed run whose reason a notice above the feed already gives. */
  explainedRunId?: string | null;
  createdAt: string;
  createdByName: string | null;
  resolveActorName: (userId: string | null) => string | null;
  renderJobLink: JobLinkRenderer;
  loadFailed: boolean;
  now: number;
};

function TimelineRow({
  icon,
  children,
  date,
  now,
}: {
  icon: ReactNode;
  children: ReactNode;
  date: string;
  now: number;
}) {
  return (
    <Box
      tagName="li"
      position="relative"
      display="flex"
      alignY="center"
      spacing="1.5u"
      textSize="small"
      textTone="subtle"
    >
      <TimelineIcon>{icon}</TimelineIcon>
      <Box tagName="span" minWidth="0">
        {children}
        <Text tagName="span" size="inherit" aria-hidden>
          {" "}
          ·{" "}
        </Text>
        <RelativeTime value={date} now={now} />
      </Box>
    </Box>
  );
}

const DETAIL_CHANGED = {
  title: messages.jobTitleChanged,
  description: messages.jobDescriptionChanged,
  due_date: messages.jobDueDateChanged,
  assignee: messages.jobAssigneeChanged,
} as const satisfies Record<JobDetailField, unknown>;

function ActionRow({
  action,
  name,
  now,
}: {
  action: JobActivityAction;
  name: string;
  now: number;
}) {
  const intl = useIntl();
  const strong = (
    <Text tagName="span" weight="medium" tone="content" size="inherit">
      {name}
    </Text>
  );
  let icon: ReactNode;
  let message: ReactNode;
  switch (action.type) {
    case "job_cancelled":
      icon = <CancelledIcon className="size-4" />;
      message = <FormattedMessage {...messages.jobCancelled} values={{ name: strong }} />;
      break;
    case "job_retried":
      icon = <ArrowClockwiseIcon className="size-4" />;
      message = action.locales ? (
        <FormattedMessage
          {...messages.jobRetriedLanguages}
          values={{
            name: strong,
            languages: intl.formatList(
              action.locales.map((locale) => formatLocaleDisplayName(intl, locale)),
            ),
          }}
        />
      ) : (
        <FormattedMessage {...messages.jobRetried} values={{ name: strong }} />
      );
      break;
    case "job_marked_failed":
      icon = <FailedIcon className="size-4" />;
      message = <FormattedMessage {...messages.jobMarkedFailed} values={{ name: strong }} />;
      break;
    case "job_marked_done":
      icon = <DoneIcon className="size-4" />;
      message = <FormattedMessage {...messages.jobMarkedDone} values={{ name: strong }} />;
      break;
    case "job_reopened":
      icon = <ArrowCounterClockwiseIcon className="size-4" />;
      message = <FormattedMessage {...messages.jobReopened} values={{ name: strong }} />;
      break;
    case "job_details_changed":
      icon = <PencilSimpleIcon className="size-4" />;
      message = action.field ? (
        <FormattedMessage {...DETAIL_CHANGED[action.field]} values={{ name: strong }} />
      ) : null;
      break;
    default:
      assertNever(action.type);
  }
  return (
    <TimelineRow icon={icon} date={action.createdAt} now={now}>
      {message}
    </TimelineRow>
  );
}

/** With many locales at work, only the first few get a unicorn. The rest show a plain rainbow. */
const MAX_UNICORNS = 3;

export const STAGE_LABEL = {
  preparing: messages.stagePreparing,
  translating: messages.stageTranslating,
  succeeded: messages.stageSucceeded,
  failed: messages.stageFailed,
  stopped: messages.stageStopped,
} as const satisfies Record<JobActivityRunStage, unknown>;

export function isRunActive(stage: JobActivityRunStage) {
  return stage === "preparing" || stage === "translating";
}

function runFailureMessage(run: JobActivityRun) {
  return jobFailureCodeMessage(run.failureCause) ?? jobFailureCodeMessage(run.failureCode);
}

function RunSummary({ run, explained }: { run: JobActivityRun; explained: boolean }) {
  const intl = useIntl();
  const total = run.locales.length;
  const done = run.locales.filter((locale) => locale.status === "completed").length;
  if (run.stage === "translating" || run.stage === "failed") {
    const unfinished = run.locales.filter((locale) => locale.status !== "completed");
    const locale = unfinished[0];
    if (
      unfinished.length === 1 &&
      locale &&
      locale.translatedCount !== null &&
      remainingStrings(locale) > 0
    ) {
      // An earlier failed attempt has no failure notice of its own, so keep its reason.
      const reason = run.stage === "failed" && !explained ? runFailureMessage(run) : null;
      return (
        <>
          {reason && (
            <>
              <FormattedMessage {...reason} />{" "}
            </>
          )}
          <FormattedMessage
            {...messages.progressSummary}
            values={{
              done,
              total,
              locale: <Language locale={locale.locale} show="code" />,
              remaining: intl.formatMessage(messages.remaining, {
                count: remainingStrings(locale),
              }),
            }}
          />
        </>
      );
    }
  }
  switch (run.stage) {
    case "preparing":
      return run.stringCount == null ? (
        <FormattedMessage {...messages.summaryPreparing} />
      ) : (
        <FormattedMessage {...messages.summaryExtracted} values={{ strings: run.stringCount }} />
      );
    case "translating":
      return <FormattedMessage {...messages.summaryTranslating} values={{ done, total }} />;
    case "succeeded":
      return <FormattedMessage {...messages.summarySucceeded} values={{ done, total }} />;
    case "failed": {
      const reason = explained ? null : runFailureMessage(run);
      if (reason) return <FormattedMessage {...reason} />;
      return done > 0 ? (
        <FormattedMessage {...messages.summaryFailed} values={{ done, total }} />
      ) : (
        <FormattedMessage {...messages.summaryFailedAll} />
      );
    }
    case "stopped":
      return <FormattedMessage {...messages.summaryStopped} />;
    default:
      return assertNever(run.stage);
  }
}

const RUN_STATUS = {
  preparing: "working",
  translating: "working",
  succeeded: "passed",
  failed: "failed",
  stopped: "stopped",
} as const satisfies Record<JobActivityRunStage, StatusPanelStatus>;

const LOCALE_STATUS = {
  pending: "waiting",
  translating: "working",
  retrying: "working",
  completed: "passed",
  failed: "failed",
} as const satisfies Record<JobActivityLocaleStatus, StatusPanelStatus>;

const LOCALE_STATUS_LABEL = {
  pending: messages.localeStatusPending,
  translating: messages.localeStatusTranslating,
  retrying: messages.localeStatusRetrying,
  completed: messages.localeStatusCompleted,
  failed: messages.localeStatusFailed,
} as const satisfies Record<JobActivityLocaleStatus, unknown>;

/** Without a live run, work that was going is only waiting, so it looks the same. */
export function liveStatus(status: StatusPanelStatus, live: boolean): StatusPanelStatus {
  return status === "working" && !live ? "waiting" : status;
}

export function runStatus(run: JobActivityRun, live: boolean) {
  return liveStatus(RUN_STATUS[run.stage], live);
}

export function localeStatus(locale: JobActivityLocale, live: boolean) {
  return liveStatus(LOCALE_STATUS[locale.status], live);
}

function LocaleStatusIcon({ locale, live }: { locale: JobActivityLocale; live: boolean }) {
  const intl = useIntl();
  const status = localeStatus(locale, live);
  return (
    <StatusIcon
      status={status}
      label={intl.formatMessage(
        LOCALE_STATUS_LABEL[status === "waiting" ? "pending" : locale.status],
      )}
    />
  );
}

function isLocaleWorking(locale: JobActivityLocale) {
  return locale.status === "translating" || locale.status === "retrying";
}

/** Why a waiting locale has no progress, and when it goes on. */
function LocaleRetryNote({ retry, now }: { retry: JobRetryPlan; now: number }) {
  const intl = useIntl();
  const cause = jobRetryCauseMessage(retry.cause);
  if (!retry.nextAttemptAt || retry.attempt == null || retry.maxAttempts == null) return null;
  return (
    <Box tagName="span" width="full" paddingStart="3u" paddingBottom="0.5u">
      <Text tagName="span" size="xsmall" tone="subtle" numeric="tabular">
        {cause && (
          <>
            <FormattedMessage {...cause} />{" "}
          </>
        )}
        <FormattedMessage
          {...messages.nextAttempt}
          values={{
            attempt: retry.attempt,
            max: retry.maxAttempts,
            time: formatRelativeTimestamp(retry.nextAttemptAt, intl, now),
          }}
        />
      </Text>
    </Box>
  );
}

function LocaleRow({
  locale,
  live,
  unicorn,
  now,
}: {
  locale: JobActivityLocale;
  live: boolean;
  unicorn: boolean;
  now: number;
}) {
  // The unicorn hops only if it was running here when the last string arrived, never on a page
  // opened after the work was done.
  const isRiding = unicorn && live && isLocaleWorking(locale);
  const [wasRiding, setWasRiding] = useState(isRiding);
  const [justFinished, setJustFinished] = useState(false);
  if (wasRiding !== isRiding) {
    setWasRiding(isRiding);
    setJustFinished(wasRiding && locale.status === "completed");
  }
  const waitingRetry =
    live && locale.status === "retrying" && isRetryWaiting(locale.retry, now) ? locale.retry : null;
  const hasCounts = locale.totalCount != null && locale.totalCount > 0;
  const percent = hasCounts
    ? Math.floor(percentOf(locale.totalCount! - remainingStrings(locale), locale.totalCount!))
    : locale.status === "completed"
      ? 100
      : 0;

  return (
    <li
      className={cn(
        "relative flex min-h-7 items-center gap-x-2 text-sm before:absolute before:-start-5.5 before:top-0 before:h-3.5 before:w-4 before:rounded-es-md before:border-s before:border-b before:border-border",
        // The note takes a line of its own, and the first line keeps its height.
        waitingRetry && "flex-wrap",
      )}
    >
      <LocaleStatusIcon locale={locale} live={live} />
      <Text lineHeight="loose" tagName="span" lineClamp={1} weight="medium" size="inherit">
        <Language locale={locale.locale} />
      </Text>
      <Box
        tagName="span"
        pushToEnd
        display="flex"
        flexSize="fixed"
        alignY="center"
        spacing="1u"
        textSize="xsmall"
        textTone="subtle"
        textNumeric="tabular"
      >
        {locale.reusedCount ? (
          <Text hideBelow="small" tagName="span" size="inherit" tone="inherit">
            <FormattedMessage {...messages.localeReused} values={{ count: locale.reusedCount }} />
          </Text>
        ) : null}
        {locale.heldCount > 0 && locale.status !== "failed" ? (
          <Text tagName="span" size="inherit" tone="inherit">
            <FormattedMessage {...messages.localeHeld} values={{ count: locale.heldCount }} />
          </Text>
        ) : null}
        {locale.status === "retrying" && live ? (
          <Text tagName="span" size="inherit" tone="inherit">
            <FormattedMessage {...messages.localeStatusRetrying} />
          </Text>
        ) : null}
        {hasCounts ? (
          <FormattedMessage
            {...messages.localeProgress}
            values={{
              translated: locale.translatedCount ?? 0,
              total: locale.totalCount,
            }}
          />
        ) : null}
        {locale.status === "failed" && !hasCounts ? (
          // An empty bar says nothing about a locale that never started.
          <FormattedMessage {...messages.localeNotTranslated} />
        ) : live && isLocaleWorking(locale) ? (
          <AgentProgress
            value={percent}
            unicorn={unicorn}
            aria-label={locale.locale}
            width="small"
          />
        ) : justFinished ? (
          <AgentProgressFinish
            word={unicornDoneWord(locale.locale)}
            lang={locale.locale}
            aria-label={locale.locale}
            onDone={() => setJustFinished(false)}
            width="small"
          />
        ) : (
          <Progress
            value={percent}
            aria-label={locale.locale}
            size="medium"
            tone="neutral"
            width="small"
          />
        )}
      </Box>
      {waitingRetry ? <LocaleRetryNote retry={waitingRetry} now={now} /> : null}
    </li>
  );
}

function RunCard({
  run,
  selectedId,
  onSelect,
  renderJobLink,
  explained,
  stale,
  now,
}: {
  run: JobActivityRun;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  renderJobLink: JobLinkRenderer;
  /** A notice above the feed says why this run failed. */
  explained: boolean;
  /** The last refresh failed, so this may be old news and must not look live. */
  stale: boolean;
  now: number;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const showStart = open && run.steps.some((event) => event.type === "job_started");
  const live = isRunActive(run.stage) && !stale;
  const withUnicorn = new Set(
    run.locales
      .filter(isLocaleWorking)
      .slice(0, MAX_UNICORNS)
      .map((locale) => locale.locale),
  );

  return (
    <Box tagName="li" position="relative" display="flex" spacing="1.5u">
      <TimelineIcon>
        <StatusIcon status={runStatus(run, live)} />
      </TimelineIcon>
      <Column
        tagName="section"
        aria-label={intl.formatMessage(messages.agentName) + " · " + run.id}
      >
        <Row tagName="header" spacing="1u" alignY="center">
          <UnicornIcon className="size-4.5 shrink-0" />
          <Text minWidth="0" lineClamp={1} size="small" tone="subtle">
            <FormattedMessage
              {...(showStart ? messages.expandedStart : messages.runStarted)}
              values={{
                agent: (
                  <Text tagName="span" weight="medium" tone="content" size="inherit">
                    {intl.formatMessage(messages.agentName)}
                  </Text>
                ),
                time: showStart
                  ? intl.formatTime(run.startedAt, {
                      timeZone: "UTC",
                      timeStyle: "medium",
                      hour12: false,
                    })
                  : formatRelativeTimestamp(run.startedAt, intl, now),
              }}
            />
          </Text>
          <Row tagName="span" spacing="0" width="auto" pushToEnd>
            <Text tagName="span" size="xsmall" tone="subtle" flexSize="fixed">
              <FormattedMessage {...STAGE_LABEL[run.stage]} />
            </Text>
          </Row>
        </Row>

        <Text size="small" tone="subtle">
          <RunSummary run={run} explained={explained} />
        </Text>

        {live && run.stage === "preparing" ? (
          <Box paddingY="0.5u">
            <AgentProgress value={null} aria-label={intl.formatMessage(messages.stagePreparing)} />
          </Box>
        ) : null}

        {run.locales.length > 0 ? (
          <Box paddingTop="0.5u">
            <List spacing="0">
              {run.locales.map((locale) => (
                <LocaleRow
                  key={locale.locale}
                  locale={locale}
                  live={live}
                  unicorn={withUnicorn.has(locale.locale)}
                  now={now}
                />
              ))}
            </List>
          </Box>
        ) : null}

        {run.followUpJobId ? (
          <Box paddingTop="1u">
            <Text size="small">
              {renderJobLink({
                jobId: run.followUpJobId,
                children: (
                  <FormattedMessage
                    {...(run.locales.some((locale) => locale.status === "completed")
                      ? messages.followUpLink
                      : messages.followUpRetryLink)}
                  />
                ),
              })}
            </Text>
          </Box>
        ) : null}

        <JobRunTimeline
          open={open}
          setOpen={setOpen}
          now={now}
          run={run}
          selectedId={selectedId}
          onSelect={onSelect}
        />
      </Column>
    </Box>
  );
}

export function JobActivityView({
  items,
  explainedRunId = null,
  createdAt,
  createdByName,
  resolveActorName,
  renderJobLink,
  loadFailed,
  now,
}: JobActivityViewProps) {
  const intl = useIntl();
  const [selectedId, onSelect] = useState<string | null>(null);
  const fallbackName = intl.formatMessage(messages.someone);

  return (
    <Rows tagName="section" spacing="2u">
      <Title tagName="h2" typographyRole="card-title">
        <FormattedMessage {...messages.heading} />
      </Title>

      <ol className="relative space-y-4 before:absolute before:inset-y-2 before:start-2.5 before:w-px before:bg-border">
        <TimelineRow icon={<UserCircleIcon className="size-4" />} date={createdAt} now={now}>
          {createdByName ? (
            <FormattedMessage
              {...messages.jobCreatedBy}
              values={{
                name: (
                  <Text tagName="span" weight="medium" tone="content" size="inherit">
                    {createdByName}
                  </Text>
                ),
              }}
            />
          ) : (
            <FormattedMessage {...messages.jobCreated} />
          )}
        </TimelineRow>

        {items === null && !loadFailed ? (
          <Box tagName="li" paddingStart="4u">
            <Skeleton shape="control" height={28} width="full" />
          </Box>
        ) : null}

        {items?.map((item) =>
          item.kind === "run" ? (
            <RunCard
              selectedId={selectedId}
              onSelect={onSelect}
              key={item.id}
              run={item}
              renderJobLink={renderJobLink}
              explained={item.id === explainedRunId}
              stale={loadFailed}
              now={now}
            />
          ) : (
            <ActionRow
              key={item.id}
              action={item}
              name={resolveActorName(item.actorUserId) ?? fallbackName}
              now={now}
            />
          ),
        )}
      </ol>

      {loadFailed ? (
        <Text role="status" size="small" tone="critical">
          <FormattedMessage {...messages.loadFailed} />
        </Text>
      ) : null}
    </Rows>
  );
}

/** Covers the timeline's line behind the icon. */
function TimelineIcon({ children }: { children: ReactNode }) {
  return (
    <span className="flex size-5 shrink-0 items-center justify-center bg-background">
      {children}
    </span>
  );
}
