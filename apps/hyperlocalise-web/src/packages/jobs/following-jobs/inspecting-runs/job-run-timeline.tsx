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
import { DoneIcon, FailedIcon, QueuedIcon } from "@/components/ui/app-icons";
import { Grid } from "@/components/ui/layout/grid";
import { useContext, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CaretRightIcon, ClockIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { List } from "@/components/ui/list";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { JobEventPayloads, JobEventRecord } from "../job-event";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { Language, LanguageList } from "@/components/ui/language";
import { isRetryWaiting, remainingStrings, type JobActivityRun } from "../job-activity";
import { jobActivityViewMessages as messages } from "../job-activity-view.messages";
import { JobInspectorHost } from "../job-inspector-host";
import { jobFailureCodeMessage, jobRetryCauseMessage } from "../job-failure-code";
import { formatFullDay, formatTimeOfDay, formatTimestamp } from "@/lib/time-zone/format-timestamp";
import { ExactTime } from "@/components/ui/relative-time";
import { TimeTooltipContent } from "@/components/ui/relative-time";

function stepMessage(step: JobEventRecord): ReactNode | null {
  const locale = step.locale ?? "";
  switch (step.type) {
    case "job_started":
      return (
        <FormattedMessage
          {...messages.stepStarted}
          values={{ count: step.payload.targetLocales.length }}
        />
      );
    case "context_ready":
      return (
        <FormattedMessage
          {...messages.stepContextReady}
          values={{ count: step.payload.glossaryTermCount }}
        />
      );
    case "strings_extracted":
      return (
        <FormattedMessage
          {...messages.stepStringsExtracted}
          values={{ count: step.payload.stringCount }}
        />
      );
    case "translations_reused":
      return (
        <FormattedMessage
          {...messages.stepTranslationsReused}
          values={{
            count: step.payload.reusedCount,
            locale: <Language locale={locale} show="name" />,
          }}
        />
      );
    case "locale_retrying":
      return (
        <FormattedMessage
          {...messages.stepLocaleRetrying}
          values={{ locale: <Language locale={locale} show="name" /> }}
        />
      );
    case "locale_completed":
      return (
        <FormattedMessage
          {...messages.stepLocaleCompleted}
          values={{ locale: <Language locale={locale} show="name" /> }}
        />
      );
    case "locale_failed":
      return (
        <FormattedMessage
          {...messages.stepLocaleFailed}
          values={{ locale: <Language locale={locale} show="name" /> }}
        />
      );
    case "job_succeeded":
      return <FormattedMessage {...messages.stepSucceeded} />;
    case "job_failed":
      return (
        <FormattedMessage
          {...(step.payload.code === "timeout" ? messages.runTimeout : messages.stepFailed)}
        />
      );
    case "guideline_context":
      return guidelineStepMessage(step.payload);
    case "locale_progress":
      return (
        <FormattedMessage
          {...messages.progressUpdate}
          values={{
            locale: <Language locale={locale} show="name" />,
            done: step.payload.translatedCount,
            total: step.payload.totalCount,
          }}
        />
      );
    case "job_cancelled":
    case "job_retried":
    case "job_marked_failed":
    case "job_marked_done":
    case "job_reopened":
    case "job_details_changed":
    case "job_undone":
      return null;
    default:
      return assertNever(step);
  }
}

function guidelineStepMessage(payload: JobEventPayloads["guideline_context"]): ReactNode {
  switch (payload.step) {
    case "flag":
      return (
        <FormattedMessage
          {...(payload.enabled ? messages.stepGuidelinesOn : messages.stepGuidelinesOff)}
        />
      );
    case "retrieve":
      return payload.status === "called" ? (
        <FormattedMessage
          {...messages.stepGuidelinesRetrieveCalled}
          values={{ count: payload.localeCount }}
        />
      ) : (
        <FormattedMessage {...messages.stepGuidelinesRetrieveSkipped} />
      );
    case "result":
      if (payload.status === "ok") {
        return <GuidelineResultMessage payload={payload} />;
      }
      if (payload.status === "timeout") {
        return <FormattedMessage {...messages.stepGuidelinesResultTimeout} />;
      }
      if (payload.status === "failed") {
        return payload.code ? (
          <FormattedMessage
            {...messages.stepGuidelinesResultFailedCode}
            values={{ code: payload.code }}
          />
        ) : (
          <FormattedMessage {...messages.stepGuidelinesResultFailed} />
        );
      }
      return <FormattedMessage {...messages.stepGuidelinesResultSkipped} />;
    case "mandatory":
      return payload.status === "recorded" ? (
        <FormattedMessage
          {...messages.stepGuidelinesMandatory}
          values={{ count: payload.includedCount, omitted: payload.omittedCount }}
        />
      ) : (
        <FormattedMessage {...messages.stepGuidelinesMandatorySkipped} />
      );
    case "passages":
      if (payload.status === "skipped") {
        return <FormattedMessage {...messages.stepGuidelinesPassagesSkipped} />;
      }
      if (!payload.searchAvailable) {
        return <FormattedMessage {...messages.stepGuidelinesSearchUnavailable} />;
      }
      return (
        <>
          <FormattedMessage
            {...messages.stepGuidelinesPassages}
            values={{ count: payload.passageCount }}
          />{" "}
          <FormattedMessage
            {...messages.stepGuidelinesPassageSources}
            values={{ count: payload.documentCount }}
          />
        </>
      );
    default:
      return assertNever(payload);
  }
}

function GuidelineResultMessage({
  payload,
}: {
  payload: Extract<JobEventPayloads["guideline_context"], { step: "result" }>;
}) {
  const intl = useIntl();
  if (!payload.titles) {
    return <FormattedMessage {...messages.stepGuidelinesResultOk} />;
  }
  const titles = payload.titles.map((title) => title.trim()).filter(Boolean);
  if (titles.length === 0) {
    return <FormattedMessage {...messages.stepGuidelinesResultNone} />;
  }
  const names = new Intl.ListFormat(intl.locale, { type: "conjunction", style: "long" }).format(
    titles,
  );
  return <FormattedMessage {...messages.stepGuidelinesResultIncluded} values={{ names }} />;
}

function elapsed(start: string, end: string) {
  const seconds = Math.max(0, Math.floor((Date.parse(end) - Date.parse(start)) / 1000));
  const clock = [Math.floor(seconds / 60) % 60, seconds % 60];
  if (seconds >= 3600) clock.unshift(Math.floor(seconds / 3600));
  return clock.map((value) => String(value).padStart(2, "0")).join(":");
}

function failed(step: JobEventRecord) {
  return (
    step.type === "job_failed" ||
    step.type === "locale_failed" ||
    (step.type === "guideline_context" &&
      step.payload.step === "result" &&
      (step.payload.status === "failed" || step.payload.status === "timeout"))
  );
}

// Keep the latest progress per locale in each batch, without losing a checkpoint
// before a retry or removing the event someone is inspecting during a poll.
export function timelineEvents(steps: JobEventRecord[], selectedId: string | null) {
  const seen = new Set<string | null>();
  const visible: JobEventRecord[] = [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i]!;
    if (step.type === "locale_progress") {
      if (seen.has(step.locale) && step.id !== selectedId) continue;
      seen.add(step.locale);
    } else {
      seen.clear();
    }
    visible.push(step);
  }
  return visible.reverse();
}

// Context retrieval emits a batch of trace events. Keep the result visible
// (especially timeouts) and make every underlying event available in the inspector.
function groupSteps(events: JobEventRecord[]) {
  const groups: { step: JobEventRecord; context: JobEventRecord[]; reuse: JobEventRecord[] }[] = [];
  for (const event of events) {
    const previous = groups.at(-1);
    if (
      event.type === "translations_reused" &&
      previous?.reuse.length &&
      !previous.reuse.some((item) => item.locale === event.locale)
    ) {
      previous.reuse.push(event);
    } else if (event.type === "guideline_context" && previous?.context.length) {
      previous.context.push(event);
      if (event.payload.step === "result") previous.step = event;
    } else {
      const isContext = event.type === "context_ready" || event.type === "guideline_context";
      groups.push({
        step: event,
        context: isContext ? [event] : [],
        reuse: event.type === "translations_reused" ? [event] : [],
      });
    }
  }
  return groups;
}

function contextSummary(events: JobEventRecord[]) {
  const glossary = events.find((event) => event.type === "context_ready");
  const search = events.find(
    (event) => event.type === "guideline_context" && event.payload.step === "passages",
  );
  const result = events.find(
    (event) => event.type === "guideline_context" && event.payload.step === "result",
  );
  if (result?.type === "guideline_context" && result.payload.step === "result") {
    if (result.payload.status === "ok" && result.payload.titles) {
      return (
        <>
          {glossary && <>{stepMessage(glossary)} · </>}
          <FormattedMessage
            {...messages.guidelineCount}
            values={{ count: result.payload.titles.length }}
          />
          {search?.type === "guideline_context" &&
            search.payload.step === "passages" &&
            search.payload.status === "recorded" &&
            search.payload.searchAvailable && (
              <>
                {" "}
                ·{" "}
                <FormattedMessage
                  {...messages.passageCount}
                  values={{ count: search.payload.passageCount }}
                />
              </>
            )}
        </>
      );
    }
    if (result.payload.status !== "ok") return stepMessage(result);
  }
  return null;
}

type FailedStep = Extract<JobEventRecord, { type: "locale_failed" | "job_failed" }>;

/** The failed strings by reason, most first. */
function failureReasons({ failureCounts = {} }: FailedStep["payload"]) {
  return Object.entries(failureCounts)
    .sort(([, a], [, b]) => b - a)
    .map(([cause, count]) => ({ cause, count, message: jobFailureCodeMessage(cause) }));
}

function FailedStringCount({ step }: { step: FailedStep }) {
  const count = failureReasons(step.payload).reduce((total, reason) => total + reason.count, 0);
  return count > 0 ? (
    <>
      <FormattedMessage {...messages.failedStrings} values={{ count }} /> ·{" "}
    </>
  ) : null;
}

type RetryStep = Extract<JobEventRecord, { type: "locale_retrying" }>;

/** When the retry began: a waiting locale starts at its due time, not when it was recorded. */
function retryStartedAt(step: RetryStep) {
  return step.payload.nextAttemptAt ?? step.createdAt;
}

function retryTitle(step: RetryStep, state: "waiting" | "running" | "finished" | "skipped") {
  const planned = step.payload.nextAttemptAt != null;
  switch (state) {
    case "waiting":
      return messages.stepLocaleWaiting;
    case "running":
      return planned ? messages.stepLocaleNextAttempt : messages.stepLocaleRetrying;
    case "finished":
      return planned ? messages.stepLocaleRetried : messages.retryFinished;
    case "skipped":
      return messages.stepLocaleRetrySkipped;
    default:
      return assertNever(state);
  }
}

/** Whether the run was over before the retry was due, such as a job cancelled while it waited. */
function isRetrySkipped(run: JobActivityRun, step: JobEventRecord) {
  const active = run.stage === "preparing" || run.stage === "translating";
  const over = run.endedAt ?? run.stoppedAt ?? run.steps.at(-1)?.createdAt;
  return (
    !active &&
    step.type === "locale_retrying" &&
    over != null &&
    isRetryWaiting(step.payload, Date.parse(over))
  );
}

function stepDetail(step: JobEventRecord, run?: JobActivityRun) {
  switch (step.type) {
    case "job_started":
      return <LanguageList locales={step.payload.targetLocales} />;
    case "locale_completed": {
      const locale = run?.locales.find((item) => item.locale === step.locale);
      return locale?.totalCount != null ? (
        <>
          <Language locale={locale.locale} /> · {locale.translatedCount} / {locale.totalCount}
          {locale.reusedCount != null && (
            <>
              {" "}
              ·{" "}
              <FormattedMessage {...messages.localeReused} values={{ count: locale.reusedCount }} />
            </>
          )}
          {locale.heldCount > 0 && (
            <>
              {" "}
              · <FormattedMessage {...messages.localeHeld} values={{ count: locale.heldCount }} />
            </>
          )}
        </>
      ) : null;
    }
    case "strings_extracted":
      return (
        <>
          <FormattedMessage
            {...messages.volume}
            values={{ count: step.payload.stringCount * step.payload.localeCount }}
          />{" "}
          ·{" "}
          <FormattedMessage
            {...messages.sourceCounts}
            values={{ count: step.payload.localeCount }}
          />
        </>
      );
    case "locale_progress":
      return (
        <FormattedMessage
          {...messages.remaining}
          values={{ count: remainingStrings({ heldCount: 0, ...step.payload }) }}
        />
      );
    case "translations_reused":
      return (
        <FormattedMessage
          {...messages.localeProgress}
          values={{ translated: step.payload.reusedCount, total: step.payload.totalCount }}
        />
      );
    case "locale_retrying": {
      const { attempt, maxAttempts } = step.payload;
      const cause = jobRetryCauseMessage(step.payload.cause);
      return cause && attempt != null && maxAttempts != null ? (
        <>
          <FormattedMessage {...messages.retryAttempt} values={{ attempt, max: maxAttempts }} /> ·{" "}
          <FormattedMessage {...cause} />
        </>
      ) : null;
    }
    case "locale_failed": {
      const reason = jobFailureCodeMessage(step.payload.cause);
      return reason ? (
        <>
          <FailedStringCount step={step} />
          <FormattedMessage {...reason} />
        </>
      ) : null;
    }
    case "job_failed":
      return (
        <>
          {step.payload.cause ?? step.payload.code}
          {step.payload.failedLocales.length > 0 ? (
            <>
              {" "}
              · <LanguageList locales={step.payload.failedLocales} />
            </>
          ) : null}
        </>
      );
    case "job_succeeded":
      return <LanguageList locales={step.payload.completedLocales} />;
    default:
      return null;
  }
}

// A job failure that names no locale (for example an image job that fails after
// a retry) still needs the checkpoints of the locales the run left unfinished.
function diagnosticLocales(run: JobActivityRun, step: JobEventRecord) {
  if (step.type !== "job_failed") return step.locale ? [step.locale] : [];
  if (step.payload.failedLocales.length > 0) return step.payload.failedLocales;
  return run.locales.filter((item) => item.status !== "completed").map((item) => item.locale);
}

function eventDiagnostics(run: JobActivityRun, step: JobEventRecord) {
  const failedLocales = diagnosticLocales(run, step);
  const lastProgress = new Map<string, JobEventRecord>();
  const retries = new Map<string, RetryStep>();

  for (const event of run.steps) {
    if (event.locale && failedLocales.includes(event.locale)) {
      if (event.type === "locale_progress" || event.type === "translations_reused")
        lastProgress.set(event.locale, event);
      // A job can fail while a locale still waits for a retry, which then never began.
      if (
        event.type === "locale_retrying" &&
        !isRetryWaiting(event.payload, Date.parse(step.createdAt))
      )
        retries.set(event.locale, event);
    }
    if (event.id === step.id) break;
  }
  return {
    progress: [...lastProgress.values()],
    retries: [...retries.values()],
  };
}

// Only include event-contract fields needed to trace a run. Never copy the job,
// its input metadata or user identity into the diagnostic bundle.
function diagnosticRecord({
  id,
  jobId,
  workflowRunId,
  type,
  locale,
  createdAt,
  payload,
}: JobEventRecord) {
  return { id, jobId, workflowRunId, type, locale, createdAt, payload };
}

type SelectedEvent = {
  key: string;
  step: JobEventRecord;
  context: JobEventRecord[];
  reuse: JobEventRecord[];
  progress: JobEventRecord[];
  retries: RetryStep[];
};

function EventInspector({
  selected: { step, context, reuse, progress, retries },
  payloadOpen,
  onPayloadChange,
  onClose,
}: {
  selected: SelectedEvent;
  payloadOpen: boolean;
  onPayloadChange: (value: boolean) => void;
  onClose: () => void;
}) {
  const intl = useIntl();
  const heading = failed(step)
    ? messages.failureDetails
    : context.length
      ? messages.contextDetails
      : messages.details;
  const exact = (date: string) => <ExactTime value={date} seconds />;
  const info = (label: MessageDescriptor, value: ReactNode) => (
    <Grid columns={["35%", "fill"]} spacing="1u">
      <dt className="text-muted-foreground">
        <FormattedMessage {...label} />
      </dt>
      <dd className="min-w-0 font-mono text-xs leading-5 wrap-anywhere" dir="auto" lang="">
        {value}
      </dd>
    </Grid>
  );
  const reasons =
    step.type === "job_failed" || step.type === "locale_failed" ? failureReasons(step.payload) : [];
  const diagnostics = () =>
    JSON.stringify(
      {
        event: diagnosticRecord(step),
        progress: progress.map(diagnosticRecord),
        retries: retries.map(diagnosticRecord),
        context: context.map(diagnosticRecord),
        reuse: reuse.map(diagnosticRecord),
      },
      null,
      2,
    );
  return (
    <section
      aria-label={intl.formatMessage(heading)}
      className="min-w-0 space-y-3 rounded-lg border bg-card p-4 text-sm wrap-anywhere"
    >
      <Row spacing="1u" alignX="spaceBetween" alignY="center">
        <Title tagName="h3" typographyRole="card-title" wrapStyle="balance">
          <FormattedMessage {...heading} />
        </Title>
        <Button
          variant="quiet"
          size="icon-xs"
          aria-label={intl.formatMessage(messages.close)}
          onClick={onClose}
        >
          <XIcon />
        </Button>
      </Row>
      <dl className="space-y-2 tabular-nums">
        {info(messages.event, step.type)}
        {info(messages.recorded, exact(step.createdAt))}
        {info(messages.runId, step.workflowRunId ?? intl.formatMessage(messages.noRunId))}
        {info(messages.eventId, step.id)}
        {step.locale && info(messages.locale, <Language locale={step.locale} />)}
        {step.type === "job_failed" && info(messages.code, step.payload.code)}
        {(step.type === "job_failed" ||
          step.type === "locale_failed" ||
          step.type === "locale_retrying") &&
          step.payload.cause &&
          info(messages.failureCause, step.payload.cause)}
        {step.type === "locale_retrying" &&
          step.payload.nextAttemptAt &&
          info(messages.nextAttemptDue, exact(step.payload.nextAttemptAt))}
        {step.type === "guideline_context" &&
          step.payload.step === "result" &&
          step.payload.code &&
          info(messages.code, step.payload.code)}
        {(step.type === "job_failed" || step.type === "job_succeeded") && (
          <>
            {step.payload.failedLocales.length > 0 &&
              info(messages.failedLocales, <LanguageList locales={step.payload.failedLocales} />)}
            {info(
              messages.followUp,
              step.payload.followUpJobId ?? intl.formatMessage(messages.noFollowUp),
            )}
          </>
        )}
      </dl>
      {reasons.length > 0 && (
        <Box border="top" paddingTop="1.5u" display="flex" flexDirection="column" spacing="1u">
          <Title tagName="h4" typographyRole="row-title">
            <FormattedMessage {...messages.failureBreakdown} />
          </Title>
          <List spacing="1u" size="xsmall">
            {reasons.map(({ cause, count, message }) => (
              <Box tagName="li" key={cause}>
                <Text tagName="span" weight="medium" numeric="tabular" size="inherit">
                  <FormattedMessage {...messages.failedStrings} values={{ count }} />
                </Text>{" "}
                · {message ? <FormattedMessage {...message} /> : <code>{cause}</code>}
              </Box>
            ))}
          </List>
        </Box>
      )}
      {context.length > 0 && (
        <Box
          display="flex"
          flexDirection="column"
          spacing="1u"
          border="top"
          paddingTop="1.5u"
          textSize="xsmall"
          textTone="subtle"
        >
          {context.map((event) => {
            if (event.type !== "guideline_context")
              return (
                <Text size="inherit" key={event.id}>
                  {stepMessage(event)}
                </Text>
              );
            const payload = event.payload;
            if (payload.step === "result" && payload.status === "ok" && payload.titles?.length) {
              return (
                <Box key={event.id}>
                  <Text tone="content" size="inherit">
                    <FormattedMessage {...messages.retrieval} /> ·{" "}
                    <FormattedMessage {...messages.retrieved} />
                  </Text>
                  <Title tagName="h4" typographyRole="row-title">
                    <FormattedMessage {...messages.included} />
                  </Title>
                  <List ordered marker="decimal" spacing="0">
                    {payload.titles.map((title, i) => (
                      <Box tagName="li" key={i}>
                        {title}
                      </Box>
                    ))}
                  </List>
                </Box>
              );
            }
            const label =
              payload.step === "mandatory"
                ? messages.mandatory
                : payload.step === "passages"
                  ? messages.search
                  : null;
            return (
              <Box key={event.id}>
                {label && (
                  <Text tagName="span" weight="medium" tone="content" size="inherit">
                    <FormattedMessage {...label} /> ·{" "}
                  </Text>
                )}
                <Text tagName="span" size="inherit">
                  {stepMessage(event)}
                </Text>
              </Box>
            );
          })}
        </Box>
      )}
      {reuse.length > 1 && (
        <List spacing="0">
          {reuse.map((event) => (
            <Box tagName="li" key={event.id}>
              {stepMessage(event)}
            </Box>
          ))}
        </List>
      )}
      {failed(step) && progress.length + retries.length > 0 && (
        <Box border="top" paddingTop="1.5u" display="flex" flexDirection="column" spacing="1u">
          <Title tagName="h4" typographyRole="row-title">
            <FormattedMessage {...messages.lastProgress} />
          </Title>
          {progress.map((event) => (
            <Text key={event.id} lineHeight="loose" size="xsmall">
              {stepMessage(event)}
              <br />
              {stepDetail(event)}
              <br />
              {exact(event.createdAt)}
            </Text>
          ))}
          {retries.map((event) => (
            <Text key={event.id} size="xsmall">
              <FormattedMessage {...messages.retryAt} /> ·{" "}
              {event.locale ? (
                <>
                  <Language locale={event.locale} show="name" /> ·
                </>
              ) : null}{" "}
              {exact(retryStartedAt(event))}
              {step.type === "job_failed" && (
                <>
                  <br />
                  <FormattedMessage
                    {...messages.retryGap}
                    values={{ duration: elapsed(retryStartedAt(event), step.createdAt) }}
                  />
                </>
              )}
            </Text>
          ))}
        </Box>
      )}
      <details
        open={payloadOpen}
        onToggle={(event) => onPayloadChange(event.currentTarget.open)}
        className="border-t pt-3"
      >
        <summary className="cursor-pointer font-medium">
          <FormattedMessage {...messages.payload} />
        </summary>
        <pre
          className="mt-2 max-h-64 overflow-auto rounded-md bg-muted p-3 text-xs leading-5 whitespace-pre-wrap wrap-anywhere"
          dir="ltr"
        >
          {JSON.stringify(
            context.length > 1
              ? context.map(diagnosticRecord)
              : reuse.length > 1
                ? reuse.map(diagnosticRecord)
                : step.payload,
            null,
            2,
          )}
        </pre>
      </details>
      <CopyButton value={diagnostics}>
        <FormattedMessage {...messages.copy} />
      </CopyButton>
    </section>
  );
}

export function JobRunTimeline({
  run,
  selectedId,
  open,
  setOpen,
  now,
  onSelect,
}: {
  run: JobActivityRun;
  selectedId: string | null;
  open: boolean;
  setOpen: (open: boolean) => void;
  now: number;
  onSelect: (id: string | null) => void;
}) {
  const intl = useIntl();
  const host = useContext(JobInspectorHost);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const inspectorRef = useRef<HTMLDivElement>(null);
  const inspectorId = useId();
  const [payloadOpen, setPayloadOpen] = useState(false);
  const [kept, setKept] = useState<SelectedEvent | null>(null);

  const groups = open ? groupSteps(timelineEvents(run.steps, selectedId)) : [];
  const live = selectedId ? run.steps.find((step) => step.id === selectedId) : undefined;
  const liveGroup =
    live &&
    groups.find(
      (group) => group.step === live || group.context.includes(live) || group.reuse.includes(live),
    );
  const current =
    live && liveGroup
      ? {
          step: live,
          context: liveGroup.context,
          reuse: liveGroup.reuse,
          ...eventDiagnostics(run, live),
        }
      : null;
  const currentKey =
    current &&
    [current.step, ...current.context, ...current.reuse, ...current.progress, ...current.retries]
      .map((event) => event.id)
      .join(" ");
  // Polling keeps at most the latest events, so the selected event can drop out of
  // the response. Keep the last copy of it and its diagnostics until it is closed.
  if (current && currentKey && currentKey !== kept?.key) setKept({ ...current, key: currentKey });
  const selected =
    !open || !selectedId
      ? null
      : current && currentKey
        ? { ...current, key: currentKey }
        : kept?.step.id === selectedId
          ? kept
          : null;
  const start = run.steps.find((step) => step.type === "job_started")?.createdAt;
  const running = run.stage === "preparing" || run.stage === "translating";
  const last = run.endedAt ?? (running ? new Date(now).toISOString() : run.steps.at(-1)?.createdAt);
  const time = (date: string) => formatTimeOfDay(date, intl, { seconds: true });
  const inspector = selected ? (
    <div
      id={inspectorId}
      ref={inspectorRef}
      tabIndex={-1}
      className="my-2 rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring xl:my-0"
    >
      <EventInspector
        selected={selected}
        payloadOpen={payloadOpen}
        onPayloadChange={setPayloadOpen}
        onClose={() => {
          onSelect(null);
          trigger.current?.focus();
        }}
      />
    </div>
  ) : null;
  const placed = (anchor: string) =>
    host && inspector ? createPortal(inspector, host, selectedId ?? anchor) : inspector;
  if (!run.steps.length) return null;
  return (
    <Box paddingTop="1u">
      {" "}
      <Collapsible
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next && selected) onSelect(null);
        }}
      >
        <CollapsibleTrigger variant="text" width="full">
          <CaretRightIcon
            className={cn("size-4 rtl:-scale-x-100", open && "rotate-90")}
            aria-hidden
          />
          <Text tagName="span" weight="medium" tone="content" size="inherit">
            <FormattedMessage {...(open ? messages.timeline : messages.showTimeline)} />
          </Text>
          {open && (
            <Box tagName="span" pushToEnd>
              <Text tagName="span" size="xsmall" weight="regular" tone="subtle" numeric="tabular">
                {start && last ? (
                  <>
                    {formatFullDay(start, intl)} ·{" "}
                    <FormattedMessage
                      {...(run.endedAt ? messages.duration : messages.elapsedTime)}
                      values={{ duration: elapsed(start, last) }}
                    />
                  </>
                ) : (
                  <FormattedMessage {...messages.unavailable} />
                )}
              </Text>
            </Box>
          )}
        </CollapsibleTrigger>
        <CollapsibleContent>
          {/* oxlint-disable-next-line hyperlocalise/no-hand-made-history -- The steps of one run, with how long each took. */}
          <Box tagName="ol" paddingTop="1u">
            {groups.map(({ step, context, reuse }) => {
              const active =
                !!selected &&
                [step, ...context, ...reuse].some((event) => event.id === selected.step.id);
              const error = failed(step);
              const waiting =
                running &&
                step.type === "locale_retrying" &&
                isRetryWaiting(step.payload, now) &&
                run.locales.some(
                  (item) => item.locale === step.locale && item.status === "retrying",
                );
              const pending =
                waiting ||
                (running &&
                  (step.type === "locale_progress" || step.type === "locale_retrying") &&
                  run.steps.findLast((event) => event.locale === step.locale) === step);
              const skipped = isRetrySkipped(run, step);
              const reuseCount = reuse.reduce(
                (sum, event) =>
                  event.type === "translations_reused" ? sum + event.payload.reusedCount : sum,
                0,
              );
              const Status = error
                ? FailedIcon
                : step.type === "locale_retrying"
                  ? ClockIcon
                  : pending
                    ? QueuedIcon
                    : DoneIcon;
              const detail =
                context.length > 1
                  ? contextSummary(context)
                  : reuse.length > 1
                    ? reuse
                        .map((event) =>
                          event.type === "translations_reused"
                            ? event.locale + " · " + event.payload.reusedCount
                            : "",
                        )
                        .join("   /   ")
                    : stepDetail(step, run);
              return (
                <li key={context[0]?.id ?? step.id} className="group/step">
                  <button
                    type="button"
                    aria-expanded={active}
                    aria-controls={active ? inspectorId : undefined}
                    onClick={(e) => {
                      setPayloadOpen(false);
                      trigger.current = e.currentTarget;
                      onSelect(active ? null : step.id);
                      if (!active) {
                        const keyboard = e.detail === 0;
                        requestAnimationFrame(() => {
                          const panel = inspectorRef.current;
                          if (keyboard) panel?.focus({ preventScroll: true });
                          panel?.scrollIntoView?.({ block: "nearest" });
                        });
                      }
                    }}
                    className="grid w-full grid-cols-[auto_1.75rem_minmax(0,1fr)] items-center rounded-lg text-start focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <time
                            dateTime={step.createdAt}
                            className="min-w-12 font-mono text-xs tabular-nums text-muted-foreground"
                            dir="ltr"
                          />
                        }
                      >
                        {start ? elapsed(start, step.createdAt) : time(step.createdAt)}
                      </TooltipTrigger>
                      <TimeTooltipContent value={step.createdAt}>
                        {formatTimestamp(step.createdAt, intl, { seconds: true })}
                      </TimeTooltipContent>
                    </Tooltip>
                    <span className="relative flex h-full items-center justify-center before:absolute before:inset-y-0 before:w-px before:bg-border group-first/step:before:top-1/2 group-last/step:before:bottom-1/2">
                      <Status
                        aria-hidden
                        className={cn(
                          "relative size-5 bg-background p-0.5",
                          error
                            ? "text-destructive"
                            : pending || active
                              ? "text-primary"
                              : skipped
                                ? "text-muted-foreground"
                                : "text-success",
                        )}
                      />
                    </span>
                    <span
                      className={cn(
                        "my-0.5 flex min-w-0 items-center gap-2 rounded-lg px-2 py-2 sm:px-3",
                        active
                          ? error
                            ? "bg-destructive-muted"
                            : "bg-primary-muted"
                          : "hover:bg-accent-muted",
                      )}
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm wrap-anywhere">
                        <Text
                          tagName="span"
                          size="inherit"
                          weight="medium"
                          tone={error ? "critical" : active || pending ? "info" : "inherit"}
                        >
                          {reuse.length > 1 ? (
                            <FormattedMessage
                              {...messages.reuseTotal}
                              values={{ count: reuseCount }}
                            />
                          ) : step.type === "locale_retrying" ? (
                            <FormattedMessage
                              {...retryTitle(
                                step,
                                waiting
                                  ? "waiting"
                                  : pending
                                    ? "running"
                                    : skipped
                                      ? "skipped"
                                      : "finished",
                              )}
                              values={{
                                locale: step.locale ? (
                                  <Language locale={step.locale} show="name" />
                                ) : null,
                              }}
                            />
                          ) : context.length > 1 ? (
                            <FormattedMessage {...messages.context} />
                          ) : (
                            stepMessage(step)
                          )}
                        </Text>
                        {detail && (
                          <Text tagName="span" size="xsmall" tone="subtle" numeric="tabular">
                            {detail}
                          </Text>
                        )}
                      </span>
                      <CaretRightIcon
                        aria-hidden
                        className={cn(
                          "size-3.5 shrink-0 text-muted-foreground rtl:-scale-x-100",
                          active && !host && "rotate-90",
                        )}
                      />
                    </span>
                  </button>
                  {active && placed(step.id)}
                </li>
              );
            })}
          </Box>
          {selected && !current && placed(selected.step.id)}
        </CollapsibleContent>
      </Collapsible>
    </Box>
  );
}
