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
import { useIntl } from "react-intl";

import { ValueLoadError } from "@/components/ui/no-value";
import { Stat, StatGroup, StatGroupSkeleton } from "@/components/ui/stat";
import { DAY_MS } from "@/lib/time-zone/calendar-day";

import type { ProjectListRow } from "./project-list";
import { projectsPageViewMessages as messages } from "./projects-page-view.messages";
import { projectsTableMessages } from "./projects-table.messages";

export type TotalState = "loading" | "ready" | "failed";

/** How much there is to do in all projects, whatever the search and the views show. */
export function ProjectFigures({
  projects,
  state,
  onRetry,
  now,
}: {
  projects: readonly ProjectListRow[];
  /** The figures are only right once every source is in. */
  state: TotalState;
  onRetry?: () => void;
  now: number;
}) {
  const intl = useIntl();
  if (state === "loading") return <StatGroupSkeleton count={4} minColumns={2} largeCount={0} />;

  // Like the due date in a row, a project without open jobs is never late.
  const dueIn = projects.flatMap(({ dueAt, openJobCount }) =>
    dueAt && openJobCount > 0 ? [Date.parse(dueAt) - now] : [],
  );
  const overdue = dueIn.filter((left) => left < 0).length;
  const failed = state === "failed" ? <ValueLoadError onRetry={onRetry} /> : null;
  return (
    <StatGroup minColumns={2}>
      <Stat
        label={intl.formatMessage(messages.pageTitle)}
        value={failed ?? intl.formatNumber(projects.length)}
      />
      <Stat
        label={intl.formatMessage(projectsTableMessages.openJobsLabel)}
        value={
          failed ??
          intl.formatNumber(projects.reduce((total, project) => total + project.openJobCount, 0))
        }
      />
      <Stat
        label={intl.formatMessage(messages.dueSoon)}
        value={
          failed ??
          intl.formatNumber(dueIn.filter((left) => left >= 0 && left <= 7 * DAY_MS).length)
        }
      />
      <Stat
        label={intl.formatMessage(messages.overdue)}
        value={failed ?? intl.formatNumber(overdue)}
        tone={failed === null && overdue > 0 ? "critical" : undefined}
      />
    </StatGroup>
  );
}
