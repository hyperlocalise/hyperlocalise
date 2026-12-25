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
import { useEffect } from "react";
import { XIcon } from "@phosphor-icons/react";
import { announce } from "@ui-sdk/core";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { failureNoticeMessages } from "@/components/ui/failure-notice.messages";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import type { SemanticIntent } from "@/components/ui/semantic-intent";
import { Spinner } from "@/components/ui/spinner";
import { StatusMark, type StatusKind } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import type { WorkspaceAutomationRunRecord } from "@/lib/agents/workspace-automation-types";

import { automationStartedRunsMessages as messages } from "./automation-started-runs.messages";
import { resolveRunHeadline } from "./workspace-automation-run-summary";

/** How often the page looks at the runs it started, until they are over. */
export const STARTED_RUNS_REFRESH_MS = 2000;

/** The server sends an automation's latest ten runs, so more than ten cannot all be followed. */
const RUNS_SENT = 10;

/** What the page started: one run by its id, or the runs of the chosen source files. */
export type StartedRuns =
  | { runId: string }
  | {
      count: number;
      /** Runs that were there before. The server says how many it started, not which. */
      knownRunIds: readonly string[];
    };

const isOver = (run: WorkspaceAutomationRunRecord) =>
  run.status !== "queued" && run.status !== "running";

export function followStartedRuns(
  started: StartedRuns | null,
  recentRuns: readonly WorkspaceAutomationRunRecord[],
) {
  if (!started) {
    return { runs: [], count: 0, working: false };
  }
  const one = "runId" in started;
  const runs = recentRuns.filter((run) =>
    one
      ? run.id === started.runId
      : run.triggerSource === "source_upload" && !started.knownRunIds.includes(run.id),
  );
  const count = one ? 1 : started.count;
  return {
    runs,
    count,
    working: runs.length < Math.min(count, RUNS_SENT) || !runs.every(isOver),
  };
}

function describeStartedRuns(
  intl: IntlShape,
  { runs, count, working }: ReturnType<typeof followStartedRuns>,
): { text: string; detail: string | null; intent: SemanticIntent; status: StatusKind } {
  if (count === 0) {
    return {
      text: intl.formatMessage(messages.none),
      detail: null,
      intent: "neutral",
      status: "stopped",
    };
  }
  const over = runs.filter(isOver);
  if (working) {
    const running = runs.some((run) => run.status !== "queued");
    return {
      text:
        count > 1
          ? intl.formatMessage(messages.finishedSoFar, { done: over.length, count })
          : intl.formatMessage(running ? messages.running : messages.queued),
      detail: null,
      intent: "info",
      status: running ? "running" : "queued",
    };
  }
  const failed = runs.filter((run) => run.status === "failed").length;
  if (failed > 0) {
    return {
      text: intl.formatMessage(messages.failed, { failed, count }),
      detail: count === 1 && runs[0] ? resolveRunHeadline(runs[0]) : null,
      intent: "destructive",
      status: "failed",
    };
  }
  const succeeded = runs.some((run) => run.status === "succeeded");
  return {
    text: intl.formatMessage(succeeded ? messages.finished : messages.stopped, { count }),
    detail: count === 1 && runs[0] ? resolveRunHeadline(runs[0]) : null,
    intent: succeeded ? "success" : "neutral",
    status: succeeded ? "done" : "stopped",
  };
}

/** Follows the runs that Run now started, under the buttons, until they are over. */
export function AutomationStartedRuns({
  started,
  recentRuns,
  onShowRuns,
  onDismiss,
}: {
  started: StartedRuns;
  recentRuns: readonly WorkspaceAutomationRunRecord[];
  /** Opens the run history. Leave it out where the history is already open. */
  onShowRuns?: () => void;
  onDismiss: () => void;
}) {
  const intl = useIntl();
  const state = followStartedRuns(started, recentRuns);
  const { text, detail, intent, status } = describeStartedRuns(intl, state);

  useEffect(() => announce(text), [text]);

  return (
    <Alert intent={intent} size="compact" announce="static">
      <Row spacing="1u" alignY={detail ? "start" : "center"} data-slot="started-runs">
        {state.working ? <Spinner aria-hidden /> : <StatusMark status={status} />}
        <Box minWidth="0" flexSize="grow">
          <Text size="small" weight="medium" tone="content">
            {text}
          </Text>
          {detail ? (
            <Text size="small" tone="content" lineClamp={2}>
              {detail}
            </Text>
          ) : null}
        </Box>
        {onShowRuns && state.count > 0 ? (
          <Button type="button" variant="outline" size="sm" onClick={onShowRuns}>
            <FormattedMessage {...messages.showRuns} values={{ count: state.count }} />
          </Button>
        ) : null}
        {state.working ? null : (
          <Button
            type="button"
            variant="ghost"
            size="icon-2xs"
            aria-label={intl.formatMessage(failureNoticeMessages.dismiss)}
            onClick={onDismiss}
          >
            <XIcon aria-hidden />
          </Button>
        )}
      </Row>
    </Alert>
  );
}
