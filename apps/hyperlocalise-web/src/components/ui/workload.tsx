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
import { CalendarBlankIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { OverdueIcon } from "./app-icons";
import { Meter } from "./meter";
import { workloadMessages as messages } from "./workload.messages";

/** How much someone has to do. */
export type WorkloadCounts = {
  openJobs: number;
  /** Due within 24 hours. */
  dueSoonJobs: number;
  overdueJobs: number;
};

/**
 * How many open jobs someone has, as a small bar and in words, with those that are overdue in red
 * and those due within 24 hours in amber. For lists where people are compared, so the bar is as long
 * as the busiest of them.
 */
export function Workload({
  openJobs,
  dueSoonJobs,
  overdueJobs,
  full,
}: WorkloadCounts & {
  /** How many open jobs fill the bar. The same for everyone in the list. */
  full: number;
}) {
  return (
    <span
      data-slot="workload"
      className="inline-flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums"
    >
      <span className="inline-flex w-10 shrink-0">
        <Meter
          max={full}
          animated={false}
          segments={[
            { value: overdueJobs, tone: "critical" },
            { value: dueSoonJobs, tone: "warning" },
            { value: openJobs - overdueJobs - dueSoonJobs, tone: "primary" },
          ]}
        />
      </span>
      <span>
        <FormattedMessage {...messages.openJobs} values={{ count: openJobs }} />
      </span>
      {overdueJobs > 0 ? (
        <span className="inline-flex items-center gap-1 text-destructive">
          <OverdueIcon aria-hidden weight="fill" className="size-3.5 shrink-0" />
          <FormattedMessage {...messages.overdue} values={{ count: overdueJobs }} />
        </span>
      ) : null}
      {dueSoonJobs > 0 ? (
        <span className="inline-flex items-center gap-1 text-warning">
          <CalendarBlankIcon aria-hidden weight="fill" className="size-3.5 shrink-0" />
          <FormattedMessage {...messages.dueSoon} values={{ count: dueSoonJobs }} />
        </span>
      ) : null}
    </span>
  );
}
