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
import { List } from "@/components/ui/list";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import { Rows } from "@/components/ui/layout/rows";
import { AgentProgress, AgentProgressFinish } from "@/components/ui/agent-progress";
import { ChangedText } from "@/components/ui/changed-text";
import { Box } from "@/components/ui/layout/box";
import { Progress } from "@/components/ui/progress";
import { StatusIcon, type StatusPanelStatus } from "@/components/ui/status-panel";
import {
  Timeline,
  TimelineEntry,
  TimelineSkeleton,
  type TimelineAction,
} from "@/components/ui/timeline";
import { Text, Title } from "@/components/ui/typography";
import { unicornDoneWord } from "@/lib/i18n/unicorn-words";
import { cn } from "@/lib/primitives/cn";

import type { JobAssignee, JobDetailField, JobEventNames, JobRetryPlan } from "./job-event";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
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
  createdByUserId?: string | null;
  /** Names the people and teams that assignee changes point to. */
  names?: JobEventNames;
  resolveActorName: (userId: string | null) => string | null;
  renderJobLink: JobLinkRenderer;
  loadFailed: boolean;
  /** On the last run once no run works: the button that undoes the job, and what the undo did. */
  undo?: { action: ReactNode; notice: ReactNode };
  now: number;
};

type ResolveName = (userId: string | null) => string | null;

const ACTION_MESSAGE = {
  job_cancelled: messages.jobCancelled,
  job_retried: messages.jobRetried,
  job_marked_failed: messages.jobMarkedFailed,
  job_marked_done: messages.jobMarkedDone,
  job_reopened: messages.jobReopened,
  job_undone: messages.jobUndone,
} as const satisfies Record<Exclude<JobActivityAction["type"], "job_details_changed">, unknown>;

const ACTION_KIND = {
  job_cancelled: "cancel",
  job_retried: "retry",
  job_marked_failed: "fail",
  job_marked_done: "done",
  job_reopened: "restore",
  job_undone: "restore",
} as const satisfies Record<
  Exclude<JobActivityAction["type"], "job_details_changed">,
  TimelineAction
>;

const DETAIL_MESSAGE = {
  title: messages.jobTitleChanged,
  description: messages.jobDescriptionChanged,
  due_date: messages.jobDueDateChanged,
  assignee: messages.jobAssigneeChanged,
} as const satisfies Record<JobDetailField, unknown>;

const DETAIL_KIND = {
  title: "edit",
  description: "edit",
  due_date: "date",
  assignee: "assign",
} as const satisfies Record<JobDetailField, TimelineAction>;

function assigneeName(
  assignee: JobAssignee | null | undefined,
  names: JobEventNames | undefined,
  resolveActorName: ResolveName,
  intl: IntlShape,
): string | null {
  if (!assignee) return null;
  const person = (userId: string) =>
    names?.users[userId] ?? resolveActorName(userId) ?? intl.formatMessage(messages.someone);
  switch (assignee.kind) {
    case "user":
      return person(assignee.userId);
    case "agent":
      return intl.formatMessage(messages.agentName);
    case "audience":
      return intl.formatList(
        [
          ...(assignee.teamIds ?? []).map(
            (teamId) => names?.teams[teamId] ?? intl.formatMessage(messages.deletedTeam),
          ),
          ...(assignee.userIds ?? []).map(person),
        ],
        { type: "disjunction" },
      );
    default:
      return assertNever(assignee);
  }
}

/** What the field was and is. Rows from before the values were saved have nothing to show. */
function DetailChange({
  change,
  names,
  resolveActorName,
}: {
  change: NonNullable<JobActivityAction["change"]>;
  names?: JobEventNames;
  resolveActorName: ResolveName;
}) {
  const intl = useIntl();
  if (change.field === "description" || (change.from == null && change.to == null)) return null;
  switch (change.field) {
    case "title":
      return (
        <Text tagName="span" size="inherit" dir="auto" lang="">
          <ChangedText before={change.from} after={change.to} />
        </Text>
      );
    case "due_date": {
      const date = (value: string | null | undefined) =>
        value ? formatDueDay(value, change.from, change.to, intl) : null;
      return <ChangedText whole before={date(change.from)} after={date(change.to)} />;
    }
    case "assignee":
      return (
        <ChangedText
          whole
          before={assigneeName(change.from, names, resolveActorName, intl)}
          after={assigneeName(change.to, names, resolveActorName, intl)}
        />
      );
    default:
      return assertNever(change);
  }
}

/** The day alone, with its time only when both are on the same day. */
function formatDueDay(
  value: string,
  from: string | null | undefined,
  to: string | null | undefined,
  intl: IntlShape,
) {
  const day = (time: string) => intl.formatDate(time, { dateStyle: "medium" });
  return from && to && day(from) === day(to)
    ? intl.formatDate(value, { dateStyle: "medium", timeStyle: "short" })
    : day(value);
}

function ActionEntry({
  action,
  name,
  names,
  resolveActorName,
}: {
  action: JobActivityAction;
  name: string;
  names?: JobEventNames;
  resolveActorName: ResolveName;
}) {
  const intl = useIntl();
  const actor = { kind: "user", name, userId: action.actorUserId } as const;
  if (action.type === "job_details_changed") {
    const { change } = action;
    if (!change) return null;
    return (
      <TimelineEntry
        actor={actor}
        action={DETAIL_KIND[change.field]}
        at={action.createdAt}
        title={(who) => (
          <FormattedMessage {...DETAIL_MESSAGE[change.field]} values={{ name: who }} />
        )}
      >
        <DetailChange change={change} names={names} resolveActorName={resolveActorName} />
      </TimelineEntry>
    );
  }
  const { type, locales, undone } = action;
  return (
    <TimelineEntry
      actor={actor}
      action={ACTION_KIND[type]}
      at={action.createdAt}
      title={(who) =>
        locales ? (
          <FormattedMessage
            {...(type === "job_undone"
              ? messages.jobUndoneLanguages
              : messages.jobRetriedLanguages)}
            values={{
              name: who,
              languages: intl.formatList(
                locales.map((locale) => formatLocaleDisplayName(intl, locale)),
              ),
            }}
          />
        ) : (
          <FormattedMessage {...ACTION_MESSAGE[type]} values={{ name: who }} />
        )
      }
      details={undone ? <UndoneCounts {...undone} /> : null}
    />
  );
}

function UndoneCounts({ restoredCount, skippedCount }: NonNullable<JobActivityAction["undone"]>) {
  return (
    <>
      <Text tagName="span" size="inherit" tone="positive" numeric="tabular">
        <FormattedMessage {...messages.undoneRestored} values={{ count: restoredCount }} />
      </Text>
      {skippedCount > 0 ? (
        <Text tagName="span" size="inherit" tone="warn" numeric="tabular">
          <FormattedMessage {...messages.undoneSkipped} values={{ count: skippedCount }} />
        </Text>
      ) : null}
    </>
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
        "flex min-h-7 items-center gap-x-2 text-sm",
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

const RUN_TITLE = {
  preparing: messages.runPreparing,
  translating: messages.runTranslating,
  succeeded: messages.runSucceeded,
  failed: messages.runFailed,
  stopped: messages.runStopped,
} as const satisfies Record<JobActivityRunStage, unknown>;

/** None while it works: the row says that, and its progress shows it. */
const RUN_KIND = {
  preparing: undefined,
  translating: undefined,
  succeeded: "done",
  failed: "fail",
  stopped: "cancel",
} as const satisfies Record<JobActivityRunStage, TimelineAction | undefined>;

function RunEntry({
  run,
  selectedId,
  onSelect,
  renderJobLink,
  explained,
  stale,
  undo,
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
  undo?: JobActivityViewProps["undo"];
  now: number;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const live = isRunActive(run.stage) && !stale;
  const withUnicorn = new Set(
    run.locales
      .filter(isLocaleWorking)
      .slice(0, MAX_UNICORNS)
      .map((locale) => locale.locale),
  );

  return (
    <TimelineEntry
      actor={{ kind: "agent" }}
      action={RUN_KIND[run.stage]}
      at={runTime(run)}
      title={(name) => <FormattedMessage {...RUN_TITLE[run.stage]} values={{ name }} />}
      details={
        <Text tagName="span" size="small" tone="subtle">
          <RunSummary run={run} explained={explained} />
        </Text>
      }
      actions={undo?.action}
      notice={undo?.notice}
    >
      <Rows spacing="1u">
        {live && run.stage === "preparing" ? (
          <AgentProgress value={null} aria-label={intl.formatMessage(messages.stagePreparing)} />
        ) : null}

        {run.locales.length > 0 ? (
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
        ) : null}

        {run.followUpJobId ? (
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
        ) : null}

        <JobRunTimeline
          open={open}
          setOpen={setOpen}
          now={now}
          run={run}
          selectedId={selectedId}
          onSelect={onSelect}
        />
      </Rows>
    </TimelineEntry>
  );
}

/** When a run ended, or when it began while it still works. */
function runTime(run: JobActivityRun) {
  return run.endedAt ?? run.stoppedAt ?? run.startedAt;
}

type HistoryItem = JobActivityItem | { kind: "created"; id: "created"; createdAt: string };

/** Newest first. A run at work stays on top, whatever people change meanwhile. */
function newestFirst(items: readonly JobActivityItem[], createdAt: string): HistoryItem[] {
  const isLive = (item: JobActivityItem) => item.kind === "run" && isRunActive(item.stage);
  const time = (item: JobActivityItem) =>
    Date.parse(item.kind === "run" ? runTime(item) : item.createdAt);
  const past = items
    .filter((item) => !isLive(item))
    .toReversed()
    .sort((a, b) => time(b) - time(a));
  return [
    ...items.filter(isLive).toReversed(),
    ...past,
    { kind: "created", id: "created", createdAt },
  ];
}

export function JobActivityView({
  items,
  explainedRunId = null,
  createdAt,
  createdByName,
  createdByUserId,
  names,
  resolveActorName,
  renderJobLink,
  loadFailed,
  undo,
  now,
}: JobActivityViewProps) {
  const intl = useIntl();
  const lastRun = items?.findLast((item) => item.kind === "run");
  const undoRunId = lastRun && !isRunActive(lastRun.stage) ? lastRun.id : null;
  const [selectedId, onSelect] = useState<string | null>(null);
  const fallbackName = intl.formatMessage(messages.someone);

  return (
    <Rows tagName="section" spacing="2u">
      <Title tagName="h2" typographyRole="card-title">
        <FormattedMessage {...messages.heading} />
      </Title>

      {items === null && !loadFailed ? <TimelineSkeleton rows={1} /> : null}

      <Timeline
        items={newestFirst(items ?? [], createdAt)}
        keyOf={(item) => item.id}
        // A run at work belongs to today, also when it began yesterday.
        timeOf={(item) =>
          item.kind !== "run"
            ? item.createdAt
            : isRunActive(item.stage)
              ? new Date(now).toISOString()
              : runTime(item)
        }
        now={now}
      >
        {(item) => {
          switch (item.kind) {
            case "run":
              return (
                <RunEntry
                  selectedId={selectedId}
                  onSelect={onSelect}
                  run={item}
                  renderJobLink={renderJobLink}
                  explained={item.id === explainedRunId}
                  undo={item.id === undoRunId ? undo : undefined}
                  stale={loadFailed}
                  now={now}
                />
              );
            case "action":
              return (
                <ActionEntry
                  action={item}
                  name={resolveActorName(item.actorUserId) ?? fallbackName}
                  names={names}
                  resolveActorName={resolveActorName}
                />
              );
            case "created":
              return (
                <TimelineEntry
                  actor={
                    createdByName
                      ? { kind: "user", name: createdByName, userId: createdByUserId }
                      : { kind: "system", name: "" }
                  }
                  action="add"
                  at={item.createdAt}
                  title={(name) =>
                    createdByName ? (
                      <FormattedMessage {...messages.jobCreatedBy} values={{ name }} />
                    ) : (
                      <FormattedMessage {...messages.jobCreated} />
                    )
                  }
                />
              );
            default:
              return assertNever(item);
          }
        }}
      </Timeline>

      {loadFailed ? (
        <Text role="status" size="small" tone="critical">
          <FormattedMessage {...messages.loadFailed} />
        </Text>
      ) : null}
    </Rows>
  );
}
