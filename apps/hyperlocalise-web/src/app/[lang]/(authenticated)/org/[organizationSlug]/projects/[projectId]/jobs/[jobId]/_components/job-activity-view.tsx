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
import { useState, type ReactNode } from "react";
import {
  ArrowClockwiseIcon,
  ArrowCounterClockwiseIcon,
  CheckCircleIcon,
  CheckIcon,
  CircleDashedIcon,
  PencilSimpleIcon,
  ProhibitIcon,
  UserCircleIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { AgentLoader, AgentProgress } from "@/components/ui/agent-progress";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyH4 } from "@/components/ui/typography";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { cn } from "@/lib/primitives/cn";

import type { JobDetailField, JobRetryPlan } from "@/lib/job-events/job-events-contract";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { RelativeTime } from "@/components/ui/relative-time";
import { formatRelativeTimestamp } from "@/lib/time-zone/format-timestamp";

import {
  isRetryWaiting,
  type JobActivityAction,
  type JobActivityItem,
  type JobActivityLocale,
  type JobActivityRun,
  type JobActivityRunStage,
} from "./build-job-activity";
import { jobActivityViewMessages as messages } from "./job-activity-view.messages";
import { jobFailureCodeMessage, jobRetryCauseMessage } from "./job-failure-code";
import { JobRunTimeline } from "./job-run-timeline";

export type JobActivityViewProps = {
  /** `null` while the first load is in flight. */
  items: JobActivityItem[] | null;
  createdAt: string;
  createdByName: string | null;
  resolveActorName: (userId: string | null) => string | null;
  buildJobHref: (jobId: string) => string | null;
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
      <span className="flex size-5 shrink-0 items-center justify-center bg-background">{icon}</span>
      <Box tagName="span" minWidth="0">
        {children}
        <span aria-hidden> · </span>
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
  const strong = (
    <Text tagName="span" weight="medium" tone="content" size="inherit">
      {name}
    </Text>
  );
  let icon: ReactNode;
  let message: ReactNode;
  switch (action.type) {
    case "job_cancelled":
      icon = <ProhibitIcon className="size-4" />;
      message = <FormattedMessage {...messages.jobCancelled} values={{ name: strong }} />;
      break;
    case "job_retried":
      icon = <ArrowClockwiseIcon className="size-4" />;
      message = <FormattedMessage {...messages.jobRetried} values={{ name: strong }} />;
      break;
    case "job_marked_failed":
      icon = <WarningCircleIcon className="size-4" />;
      message = <FormattedMessage {...messages.jobMarkedFailed} values={{ name: strong }} />;
      break;
    case "job_marked_done":
      icon = <CheckCircleIcon className="size-4" />;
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

const STAGE_LABEL = {
  preparing: messages.stagePreparing,
  translating: messages.stageTranslating,
  succeeded: messages.stageSucceeded,
  failed: messages.stageFailed,
  stopped: messages.stageStopped,
} as const satisfies Record<JobActivityRunStage, unknown>;

function isRunActive(stage: JobActivityRunStage) {
  return stage === "preparing" || stage === "translating";
}

function runFailureMessage(run: JobActivityRun) {
  return jobFailureCodeMessage(run.failureCause) ?? jobFailureCodeMessage(run.failureCode);
}

function RunSummary({ run }: { run: JobActivityRun }) {
  const intl = useIntl();
  const total = run.locales.length;
  const done = run.locales.filter((locale) => locale.status === "completed").length;
  if (run.stage === "translating" || run.stage === "failed") {
    const unfinished = run.locales.filter((locale) => locale.status !== "completed");
    const locale = unfinished[0];
    if (
      unfinished.length === 1 &&
      locale &&
      locale.totalCount !== null &&
      locale.translatedCount !== null &&
      locale.translatedCount < locale.totalCount
    ) {
      // An earlier failed attempt has no failure notice of its own, so keep its reason.
      const reason = run.stage === "failed" ? runFailureMessage(run) : null;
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
              locale: locale.locale,
              remaining: intl.formatMessage(messages.remaining, {
                count: locale.totalCount - locale.translatedCount,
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
      const reason = runFailureMessage(run);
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

const MARK_TONES = {
  positive: "bg-success-muted text-success",
  critical: "bg-destructive-muted text-destructive",
  // An agent's finished run stays grey: green is for a check that passed or a person's approval.
  neutral: "bg-muted text-muted-foreground",
} as const;

/** A small icon on a tinted disc. It carries the row's only colour, so the text stays neutral. */
function StatusMark({
  tone,
  label,
  children,
}: {
  tone: keyof typeof MARK_TONES;
  label?: string;
  children: ReactNode;
}) {
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-full [&_svg]:size-2.5",
        MARK_TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

function RunMark({ stage, live }: { stage: JobActivityRunStage; live: boolean }) {
  switch (stage) {
    case "preparing":
    case "translating":
      return live ? (
        <AgentLoader />
      ) : (
        <CircleDashedIcon aria-hidden className="size-4 text-muted-foreground" />
      );
    case "succeeded":
      return (
        <StatusMark tone="neutral">
          <CheckIcon weight="bold" />
        </StatusMark>
      );
    case "failed":
      return (
        <StatusMark tone="critical">
          <XIcon weight="bold" />
        </StatusMark>
      );
    case "stopped":
      return <ProhibitIcon aria-hidden className="size-4 text-muted-foreground" />;
    default:
      return assertNever(stage);
  }
}

function LocaleStatusIcon({ locale, live }: { locale: JobActivityLocale; live: boolean }) {
  const intl = useIntl();
  switch (locale.status) {
    case "translating":
    case "retrying":
      if (live) {
        return (
          <AgentLoader
            label={intl.formatMessage(
              locale.status === "retrying"
                ? messages.localeStatusRetrying
                : messages.localeStatusTranslating,
            )}
          />
        );
      }
    // Without a live run it is only waiting, so it looks the same.
    // falls through
    case "pending":
      return (
        <CircleDashedIcon
          aria-label={intl.formatMessage(messages.localeStatusPending)}
          className="size-4 text-muted-foreground"
        />
      );
    case "completed":
      return (
        <StatusMark tone="positive" label={intl.formatMessage(messages.localeStatusCompleted)}>
          <CheckIcon weight="bold" />
        </StatusMark>
      );
    case "failed":
      return (
        <StatusMark tone="critical" label={intl.formatMessage(messages.localeStatusFailed)}>
          <XIcon weight="bold" />
        </StatusMark>
      );
    default:
      return assertNever(locale.status);
  }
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
    <Text
      tagName="span"
      className="basis-full ps-6 pb-1"
      size="xsmall"
      tone="subtle"
      numeric="tabular"
    >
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
  const waitingRetry =
    live && locale.status === "retrying" && isRetryWaiting(locale.retry, now) ? locale.retry : null;
  const hasCounts = locale.totalCount != null && locale.totalCount > 0;
  const percent = hasCounts
    ? Math.min(100, Math.round(((locale.translatedCount ?? 0) / locale.totalCount!) * 100))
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
      <Text tagName="span" lineClamp={1} weight="medium" size="inherit" className="leading-7">
        {locale.locale}
      </Text>
      <span className="ms-auto flex shrink-0 items-center gap-2 text-xs text-muted-foreground tabular-nums">
        {locale.reusedCount ? (
          <Text tagName="span" size="inherit" tone="inherit" className="hidden sm:inline">
            <FormattedMessage {...messages.localeReused} values={{ count: locale.reusedCount }} />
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
            className="w-20 sm:w-28"
          />
        ) : (
          <Progress
            value={percent}
            aria-label={locale.locale}
            size="medium"
            tone="neutral"
            className="w-20 sm:w-28"
          />
        )}
      </span>
      {waitingRetry ? <LocaleRetryNote retry={waitingRetry} now={now} /> : null}
    </li>
  );
}

function RunCard({
  run,
  selectedId,
  onSelect,
  buildJobHref,
  stale,
  now,
}: {
  run: JobActivityRun;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  buildJobHref: (jobId: string) => string | null;
  /** The last refresh failed, so this may be old news and must not look live. */
  stale: boolean;
  now: number;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const showStart = open && run.steps.some((event) => event.type === "job_started");
  const live = isRunActive(run.stage) && !stale;
  const followUpHref = run.followUpJobId ? buildJobHref(run.followUpJobId) : null;
  const withUnicorn = new Set(
    run.locales
      .filter(isLocaleWorking)
      .slice(0, MAX_UNICORNS)
      .map((locale) => locale.locale),
  );

  return (
    <Box tagName="li" position="relative" display="flex" spacing="1.5u">
      <span className="flex size-5 shrink-0 items-center justify-center bg-background">
        <RunMark stage={run.stage} live={live} />
      </span>
      <section
        aria-label={intl.formatMessage(messages.agentName) + " · " + run.id}
        className="min-w-0 flex-1"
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
          <Text tagName="span" size="xsmall" tone="subtle" className="ms-auto shrink-0">
            <FormattedMessage {...STAGE_LABEL[run.stage]} />
          </Text>
        </Row>

        <Text size="small" tone="subtle">
          <RunSummary run={run} />
        </Text>

        {live && run.stage === "preparing" ? (
          <AgentProgress
            value={null}
            aria-label={intl.formatMessage(messages.stagePreparing)}
            className="my-1"
          />
        ) : null}

        {run.locales.length > 0 ? (
          <ul className="mt-1">
            {run.locales.map((locale) => (
              <LocaleRow
                key={locale.locale}
                locale={locale}
                live={live}
                unicorn={withUnicorn.has(locale.locale)}
                now={now}
              />
            ))}
          </ul>
        ) : null}

        {followUpHref ? (
          <Text size="small" className="mt-2">
            <Link href={followUpHref} className="underline underline-offset-4">
              <FormattedMessage
                {...(run.locales.some((locale) => locale.status === "completed")
                  ? messages.followUpLink
                  : messages.followUpRetryLink)}
              />
            </Link>
          </Text>
        ) : null}

        <JobRunTimeline
          open={open}
          setOpen={setOpen}
          now={now}
          run={run}
          selectedId={selectedId}
          onSelect={onSelect}
        />
      </section>
    </Box>
  );
}

export function JobActivityView({
  items,
  createdAt,
  createdByName,
  resolveActorName,
  buildJobHref,
  loadFailed,
  now,
}: JobActivityViewProps) {
  const intl = useIntl();
  const [selectedId, onSelect] = useState<string | null>(null);
  const fallbackName = intl.formatMessage(messages.someone);

  return (
    <section className="space-y-4">
      <TypographyH4 tagName="h2">
        <FormattedMessage {...messages.heading} />
      </TypographyH4>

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
          <li className="ms-8">
            <Skeleton shape="control" height={28} width="full" />
          </li>
        ) : null}

        {items?.map((item) =>
          item.kind === "run" ? (
            <RunCard
              selectedId={selectedId}
              onSelect={onSelect}
              key={item.id}
              run={item}
              buildJobHref={buildJobHref}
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
    </section>
  );
}
