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
import { useIntl } from "react-intl";

import { ValueLoadError } from "@/components/ui/no-value";
import { Stat, StatGroup, StatGroupSkeleton } from "@/components/ui/stat";
import { DAY_MS } from "@/lib/time-zone/calendar-day";

import { jobFiguresMessages as messages } from "./job-figures.messages";
import { isClosedJobStatus } from "./job-status";
import { getJobStatusMessage } from "./job-status.messages";

/** The jobs that the figures count, whatever the search and the filters show. */
export type JobFiguresData = {
  jobs: readonly { status: string; dueDate: string | null }[];
  state: "loading" | "ready" | "failed";
  /** The service has more unfinished jobs than it hands out at once. */
  isCapped?: boolean;
  onRetry?: () => void;
};

/** How much work is open, waiting for review, due soon and late. */
export function JobFigures({
  jobs,
  state,
  isCapped = false,
  onRetry,
  now,
}: JobFiguresData & { now: number }) {
  const intl = useIntl();
  if (state === "loading") return <StatGroupSkeleton count={4} minColumns={2} largeCount={0} />;

  const open = jobs.filter(({ status }) => !isClosedJobStatus(status));
  const dueIn = open.flatMap(({ dueDate }) => (dueDate ? [Date.parse(dueDate) - now] : []));
  const overdue = dueIn.filter((left) => left < 0).length;
  const toReview = open.filter(({ status }) => status === "waiting_for_review").length;
  const figure = (count: number) =>
    state === "failed" ? (
      <ValueLoadError onRetry={onRetry} />
    ) : isCapped && count > 0 ? (
      intl.formatMessage(messages.atLeast, { count: intl.formatNumber(count) })
    ) : (
      intl.formatNumber(count)
    );
  const isReady = state === "ready";
  return (
    <StatGroup minColumns={2}>
      <Stat label={intl.formatMessage(messages.open)} value={figure(open.length)} />
      <Stat
        label={intl.formatMessage(getJobStatusMessage("waiting_for_review"))}
        value={figure(toReview)}
        tone={isReady && toReview > 0 ? "warning" : undefined}
      />
      <Stat
        label={intl.formatMessage(messages.dueSoon)}
        value={figure(dueIn.filter((left) => left >= 0 && left <= 7 * DAY_MS).length)}
      />
      <Stat
        label={intl.formatMessage(messages.overdue)}
        value={figure(overdue)}
        tone={isReady && overdue > 0 ? "critical" : undefined}
      />
    </StatGroup>
  );
}
