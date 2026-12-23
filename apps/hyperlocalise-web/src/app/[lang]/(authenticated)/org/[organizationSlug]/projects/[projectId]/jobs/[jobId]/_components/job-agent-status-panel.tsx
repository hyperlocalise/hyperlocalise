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
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  StatusIcon,
  StatusPanel,
  StatusPanelBar,
  StatusPanelControl,
  StatusPanelGroup,
  StatusPanelItem,
  StatusPanelRow,
  type StatusPanelStatus,
} from "@/components/ui/status-panel";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import {
  isJobStatusActive,
  latestWorkItem,
  remainingStrings,
  type JobActivityRun,
} from "./build-job-activity";
import { isRunActive, liveStatus, localeStatus, runStatus, STAGE_LABEL } from "./job-activity-view";
import { jobActivityViewMessages } from "./job-activity-view.messages";
import { jobAgentStatusPanelMessages as messages } from "./job-agent-status-panel.messages";
import { JobStatusControl, type JobStatusAction } from "./job-status-control";
import type { JobActivity } from "./use-job-activity";

/** Properties of the job that this panel shows, so the page leaves them out of Properties. */
export const STATUS_PANEL_PROPERTY_IDS = new Set([
  "status",
  "progress",
  "target-locales",
  "assignees",
]);

/** Locales listed under the Locales row before the rest wait behind a button. */
const MAX_LISTED_LOCALES = 5;

const STATUS_LABEL = {
  waiting: messages.statusWaiting,
  working: messages.statusWorking,
  finished: messages.statusFinished,
  passed: messages.statusFinished,
  failed: messages.statusFailed,
  stopped: messages.statusStopped,
} as const satisfies Record<StatusPanelStatus, unknown>;

/** How the job stands as a whole. Its agent finished, so a good end stays grey, not green. */
function jobStatusIcon(status: string): StatusPanelStatus {
  if (status === "running") return "working";
  if (status === "succeeded") return "finished";
  if (status === "failed") return "failed";
  if (status === "cancelled") return "stopped";
  return "waiting";
}

function LocalesRow({
  run,
  targetLocales,
  live,
}: {
  run: JobActivityRun | null;
  targetLocales: readonly string[];
  live: boolean;
}) {
  const intl = useIntl();
  const [showAll, setShowAll] = useState(false);
  // Before the run names its locales, the job already knows them.
  const total = run?.locales.length || targetLocales.length;
  if (total === 0) return null;

  const counts = { passed: 0, failed: 0, working: 0, waiting: 0 };
  for (const locale of run?.locales ?? []) {
    counts[localeStatus(locale, live) as keyof typeof counts] += 1;
  }
  counts.waiting = total - counts.passed - counts.failed - counts.working;

  // Failed ones first: they are what someone has to look at.
  const failed = run?.locales.filter((locale) => locale.status === "failed") ?? [];
  const failedNames = new Set(failed.map(({ locale }) => locale));
  const others = (run?.locales.length ? run.locales.map(({ locale }) => locale) : targetLocales)
    .filter((locale) => !failedNames.has(locale))
    .map((locale) => ({ locale, failed: null }));
  const all = [...failed.map((locale) => ({ locale: locale.locale, failed: locale })), ...others];
  const listed = showAll ? all : all.slice(0, MAX_LISTED_LOCALES);
  const status: StatusPanelStatus =
    counts.failed > 0
      ? "failed"
      : counts.passed === total
        ? "passed"
        : counts.working > 0
          ? "working"
          : "waiting";

  return (
    <StatusPanelRow
      status={status}
      statusLabel={intl.formatMessage(STATUS_LABEL[status])}
      label={<FormattedMessage {...messages.locales} />}
      detail={
        <>
          <FormattedMessage {...messages.localesDone} values={{ done: counts.passed, total }} />
          <StatusPanelBar
            counts={counts}
            aria-label={intl.formatMessage(messages.localesBar, {
              done: counts.passed,
              failed: counts.failed,
              working: counts.working,
              waiting: counts.waiting,
            })}
          />
        </>
      }
    >
      {listed.map((item) => {
        const left = item.failed ? remainingStrings(item.failed) : 0;
        return (
          <StatusPanelItem
            key={item.locale}
            detail={
              !item.failed ? null : left > 0 ? (
                <FormattedMessage {...messages.localeRemaining} values={{ count: left }} />
              ) : (
                <FormattedMessage {...jobActivityViewMessages.localeNotTranslated} />
              )
            }
          >
            {item.locale}
          </StatusPanelItem>
        );
      })}
      {all.length > listed.length ? (
        <StatusPanelItem>
          <Button
            type="button"
            variant="link"
            size="xs"
            tone="muted"
            onClick={() => setShowAll(true)}
          >
            <FormattedMessage
              {...messages.moreLocales}
              values={{ count: all.length - listed.length }}
            />
          </Button>
        </StatusPanelItem>
      ) : null}
    </StatusPanelRow>
  );
}

/** Something the run loads while it prepares. Left out when an ended run never recorded it. */
function LoadedRow({
  label,
  loaded,
  preparing,
  live,
}: {
  label: ReactNode;
  /** What was loaded, once it is known. */
  loaded: ReactNode | null;
  preparing: boolean;
  live: boolean;
}) {
  const intl = useIntl();
  if (loaded === null && !preparing) return null;
  const status = loaded === null ? liveStatus("working", live) : "finished";
  return (
    <StatusPanelRow
      status={status}
      statusLabel={intl.formatMessage(STATUS_LABEL[status])}
      label={label}
      detail={loaded ?? (status === "working" ? <FormattedMessage {...messages.loading} /> : null)}
    />
  );
}

/**
 * Where an agent's translation job stands, beside the page. It reads the same run as the Activity
 * feed, so the two always agree; the feed keeps the per-locale bars, the timeline and the details.
 */
export function JobAgentStatusPanel({
  jobStatus,
  jobStatusLabel,
  targetLocales,
  laterOpenJobCount,
  activity,
  statusActions = [],
  assigneeControl,
  disabled = false,
}: {
  jobStatus: string;
  jobStatusLabel: string;
  targetLocales: readonly string[];
  /** Open tasks that start after this job. */
  laterOpenJobCount: number;
  activity: JobActivity;
  /** What the person may do to change the status. Without any, it is plain text. */
  statusActions?: readonly JobStatusAction[];
  /** A picker for who has the job, for someone who may change it. */
  assigneeControl?: ReactNode;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const latest = activity.items ? latestWorkItem(activity.items) : undefined;
  // After a retry the newest run is an old one, so it says nothing about the job now.
  const run =
    latest?.kind === "run"
      ? latest
      : isJobStatusActive(jobStatus)
        ? null
        : (activity.items?.findLast((item) => item.kind === "run") ?? null);
  const live = !activity.loadFailed;
  const statusIcon = liveStatus(jobStatusIcon(jobStatus), live);
  const agentStatus = run ? runStatus(run, live) : "waiting";
  const settled = run !== null && !isRunActive(run.stage);
  const preparing = run?.stage === "preparing";

  return (
    <StatusPanel aria-label={intl.formatMessage(messages.panel)}>
      <StatusPanelGroup title={intl.formatMessage(messages.status)}>
        {statusActions.length > 0 ? (
          <StatusPanelControl>
            <JobStatusControl
              statusLabel={jobStatusLabel}
              actions={statusActions}
              disabled={disabled}
              placement="panel"
            >
              <StatusIcon status={statusIcon} size="small" />
              {jobStatusLabel}
            </JobStatusControl>
          </StatusPanelControl>
        ) : (
          <StatusPanelRow status={statusIcon} label={jobStatusLabel} />
        )}
      </StatusPanelGroup>

      <StatusPanelGroup title={intl.formatMessage(messages.people)}>
        <StatusPanelRow
          status={agentStatus}
          // Text only while the agent is at work or about to start. After that the icon says it.
          statusLabel={settled ? intl.formatMessage(STATUS_LABEL[agentStatus]) : undefined}
          label={<FormattedMessage {...messages.agents} />}
          detail={
            settled ? null : run ? (
              <FormattedMessage {...STAGE_LABEL[run.stage]} />
            ) : isJobStatusActive(jobStatus) ? (
              <FormattedMessage {...messages.waitingToStart} />
            ) : null
          }
        >
          {assigneeControl ? (
            <StatusPanelControl>{assigneeControl}</StatusPanelControl>
          ) : (
            <StatusPanelItem media={<UnicornIcon />}>
              <FormattedMessage {...jobActivityViewMessages.agentName} />
            </StatusPanelItem>
          )}
        </StatusPanelRow>
        {laterOpenJobCount > 0 ? (
          <StatusPanelRow
            status="waiting"
            statusLabel={intl.formatMessage(messages.statusWaiting)}
            label={<FormattedMessage {...messages.nextStep} />}
            detail={
              <FormattedMessage {...messages.nextStepCount} values={{ count: laterOpenJobCount }} />
            }
          />
        ) : null}
      </StatusPanelGroup>

      {run || targetLocales.length > 0 ? (
        <StatusPanelGroup title={intl.formatMessage(messages.translation)}>
          <LocalesRow run={run} targetLocales={targetLocales} live={live} />
          <LoadedRow
            label={<FormattedMessage {...messages.glossary} />}
            loaded={
              run && run.glossaryTermCount !== null ? (
                <FormattedMessage
                  {...messages.glossaryTerms}
                  values={{ count: run.glossaryTermCount }}
                />
              ) : null
            }
            preparing={preparing}
            live={live}
          />
          <LoadedRow
            label={<FormattedMessage {...messages.strings} />}
            loaded={run && run.stringCount !== null ? intl.formatNumber(run.stringCount) : null}
            preparing={preparing}
            live={live}
          />
        </StatusPanelGroup>
      ) : null}
    </StatusPanel>
  );
}
