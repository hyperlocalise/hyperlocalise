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
  CircleDashedIcon,
  PencilSimpleIcon,
  ProhibitIcon,
  RobotIcon,
  UserCircleIcon,
  WarningCircleIcon,
  XCircleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Text, TypographyH4 } from "@/components/ui/typography";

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

const STAGE_BADGE_VARIANT = {
  preparing: "secondary",
  translating: "secondary",
  succeeded: "success",
  failed: "destructive",
  stopped: "outline",
} as const satisfies Record<JobActivityRunStage, string>;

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

function LocaleStatusIcon({
  locale,
  runActive,
}: {
  locale: JobActivityLocale;
  runActive: boolean;
}) {
  const intl = useIntl();
  switch (locale.status) {
    case "pending":
      return (
        <CircleDashedIcon
          aria-label={intl.formatMessage(messages.localeStatusPending)}
          className="size-4 text-muted-foreground"
        />
      );
    case "translating":
    case "retrying":
      return runActive ? (
        <Spinner
          aria-label={intl.formatMessage(
            locale.status === "retrying"
              ? messages.localeStatusRetrying
              : messages.localeStatusTranslating,
          )}
          className="text-muted-foreground"
        />
      ) : (
        <CircleDashedIcon
          aria-label={intl.formatMessage(messages.localeStatusPending)}
          className="size-4 text-muted-foreground"
        />
      );
    case "completed":
      return (
        <CheckCircleIcon
          weight="fill"
          aria-label={intl.formatMessage(messages.localeStatusCompleted)}
          className="size-4 text-success"
        />
      );
    case "failed":
      return (
        <XCircleIcon
          weight="fill"
          aria-label={intl.formatMessage(messages.localeStatusFailed)}
          className="size-4 text-destructive"
        />
      );
    default:
      return assertNever(locale.status);
  }
}

/** Why a waiting locale has no progress, and when it goes on. */
function LocaleRetryNote({ retry, now }: { retry: JobRetryPlan; now: number }) {
  const intl = useIntl();
  const cause = jobRetryCauseMessage(retry.cause);
  if (!retry.nextAttemptAt || retry.attempt == null || retry.maxAttempts == null) return null;
  return (
    <Text
      tagName="span"
      className="col-span-3 col-start-2 -mt-1"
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
  runActive,
  now,
}: {
  locale: JobActivityLocale;
  runActive: boolean;
  now: number;
}) {
  const hasCounts = locale.totalCount != null && locale.totalCount > 0;
  const percent = hasCounts
    ? Math.min(100, Math.round(((locale.translatedCount ?? 0) / locale.totalCount!) * 100))
    : locale.status === "completed"
      ? 100
      : 0;

  return (
    <li className="grid grid-cols-[1rem_4.5rem_minmax(0,1fr)_auto] items-center gap-3 text-sm">
      <LocaleStatusIcon locale={locale} runActive={runActive} />
      <Text tagName="span" lineClamp={1} weight="medium" size="inherit">
        {locale.locale}
      </Text>
      {locale.status === "failed" && !hasCounts ? (
        // An empty bar says nothing about a locale that never started.
        <Text tagName="span" size="xsmall" tone="critical">
          <FormattedMessage {...messages.localeNotTranslated} />
        </Text>
      ) : (
        <Progress
          value={percent}
          aria-label={locale.locale}
          size="medium"
          tone={
            locale.status === "completed"
              ? "positive"
              : locale.status === "failed"
                ? "critical"
                : "primary"
          }
        />
      )}
      <span className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
        {locale.status === "retrying" && runActive ? (
          <Text tagName="span" size="inherit" tone="subtle">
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
        {locale.reusedCount ? (
          <span className="hidden sm:inline">
            <FormattedMessage {...messages.localeReused} values={{ count: locale.reusedCount }} />
          </span>
        ) : null}
      </span>
      {runActive &&
      locale.status === "retrying" &&
      locale.retry &&
      isRetryWaiting(locale.retry, now) ? (
        <LocaleRetryNote retry={locale.retry} now={now} />
      ) : null}
    </li>
  );
}

function RunCard({
  run,
  selectedId,
  onSelect,
  buildJobHref,
  now,
}: {
  run: JobActivityRun;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  buildJobHref: (jobId: string) => string | null;
  now: number;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const showStart = open && run.steps.some((event) => event.type === "job_started");
  const runActive = isRunActive(run.stage);
  const followUpHref = run.followUpJobId ? buildJobHref(run.followUpJobId) : null;

  return (
    <Box tagName="li" position="relative" display="flex" spacing="1.5u">
      <span className="flex size-5 shrink-0 items-center justify-center bg-background pt-3">
        <RobotIcon className="size-4 text-muted-foreground" />
      </span>
      <section
        aria-label={intl.formatMessage(messages.agentName) + " · " + run.id}
        className="min-w-0 flex-1 space-y-3 rounded-lg border bg-card p-3"
      >
        <Row tagName="header" spacing="1.5u" alignX="spaceBetween" alignY="center">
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
          <Badge
            variant={STAGE_BADGE_VARIANT[run.stage]}
            className={runActive ? "bg-primary-muted text-primary" : undefined}
          >
            {runActive ? <Spinner aria-hidden className="size-3" /> : null}
            <FormattedMessage {...STAGE_LABEL[run.stage]} />
          </Badge>
        </Row>

        <Text size="small" tone="subtle">
          <RunSummary run={run} />
        </Text>

        {run.locales.length > 0 ? (
          <ul className="space-y-2">
            {run.locales.map((locale) => (
              <LocaleRow key={locale.locale} locale={locale} runActive={runActive} now={now} />
            ))}
          </ul>
        ) : null}

        {followUpHref ? (
          <Text size="small">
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
