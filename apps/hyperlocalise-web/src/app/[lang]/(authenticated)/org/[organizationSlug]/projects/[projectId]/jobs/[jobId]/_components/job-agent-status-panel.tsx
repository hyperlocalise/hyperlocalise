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
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import {
  StatusPanel,
  StatusPanelBar,
  StatusPanelGroup,
  StatusPanelItem,
  StatusPanelRow,
  type StatusPanelStatus,
} from "@/components/ui/status-panel";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import { isJobStatusActive, latestWorkItem, type JobActivityRun } from "./build-job-activity";
import { isRunActive, liveStatus, localeStatus, runStatus, STAGE_LABEL } from "./job-activity-view";
import { jobActivityViewMessages } from "./job-activity-view.messages";
import { jobAgentStatusPanelMessages as messages } from "./job-agent-status-panel.messages";
import type { JobActivity } from "./use-job-activity";

/** Failed locales listed under the Locales row before the rest become a count. */
const MAX_FAILED_LOCALES = 5;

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
  // Before the run names its locales, the job already knows them.
  const total = run?.locales.length || targetLocales.length;
  if (total === 0) return null;

  const counts = { passed: 0, failed: 0, working: 0, waiting: 0 };
  for (const locale of run?.locales ?? []) {
    counts[localeStatus(locale, live) as keyof typeof counts] += 1;
  }
  counts.waiting = total - counts.passed - counts.failed - counts.working;

  const failed = run?.locales.filter((locale) => locale.status === "failed") ?? [];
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
      {failed.length > 0 ? (
        <>
          {failed.slice(0, MAX_FAILED_LOCALES).map((locale) => {
            const left =
              locale.totalCount === null ? 0 : locale.totalCount - (locale.translatedCount ?? 0);
            return (
              <StatusPanelItem
                key={locale.locale}
                detail={
                  left > 0 ? (
                    <FormattedMessage {...messages.localeRemaining} values={{ count: left }} />
                  ) : (
                    <FormattedMessage {...jobActivityViewMessages.localeNotTranslated} />
                  )
                }
              >
                {locale.locale}
              </StatusPanelItem>
            );
          })}
          {failed.length > MAX_FAILED_LOCALES ? (
            <StatusPanelItem>
              <FormattedMessage
                {...messages.moreLocales}
                values={{ count: failed.length - MAX_FAILED_LOCALES }}
              />
            </StatusPanelItem>
          ) : null}
        </>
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
  label: React.ReactNode;
  /** What was loaded, once it is known. */
  loaded: React.ReactNode | null;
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
}: {
  jobStatus: string;
  jobStatusLabel: string;
  targetLocales: readonly string[];
  /** Open tasks that start after this job. */
  laterOpenJobCount: number;
  activity: JobActivity;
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
  const runActive = run !== null && isRunActive(run.stage);
  const agentStatus = run ? runStatus(run, live) : "waiting";
  const preparing = run?.stage === "preparing";

  return (
    <StatusPanel aria-label={intl.formatMessage(messages.panel)}>
      <StatusPanelGroup title={intl.formatMessage(messages.status)}>
        <StatusPanelRow
          status={liveStatus(jobStatusIcon(jobStatus), live)}
          label={jobStatusLabel}
          detail={
            runActive ? (
              <Badge variant="outline">
                <FormattedMessage {...STAGE_LABEL[run.stage]} />
              </Badge>
            ) : null
          }
        />
      </StatusPanelGroup>

      <StatusPanelGroup title={intl.formatMessage(messages.people)}>
        <StatusPanelRow
          status={agentStatus}
          label={<FormattedMessage {...messages.agents} />}
          detail={
            run ? (
              <FormattedMessage {...STAGE_LABEL[run.stage]} />
            ) : isJobStatusActive(jobStatus) ? (
              <FormattedMessage {...messages.waitingToStart} />
            ) : null
          }
        >
          <StatusPanelItem media={<UnicornIcon />}>
            <FormattedMessage {...jobActivityViewMessages.agentName} />
          </StatusPanelItem>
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
