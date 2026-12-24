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

import { QaMeshTray, QaSplitBar, QaTopBars } from "@/components/qa/qa-graph-cards";
import { qaCountChange } from "@/components/qa/qa-count-change";
import { qaOverviewMessages as overviewMessages } from "@/components/qa/qa-overview.messages";
import { Stat, StatGroup } from "@/components/ui/stat";

import { qaWorkspaceMessages as messages } from "../qa-workspace.messages";
import type { QaWorkspaceSummary } from "./qa-workspace-summary";

type QaWorkspaceOverviewProps = { summary: QaWorkspaceSummary; isLoading: boolean };

/** The figures with small graphs by project. The column beside the findings has the rest. */
export function QaWorkspaceOverview({ summary, isLoading }: QaWorkspaceOverviewProps) {
  const intl = useIntl();
  const { stateCounts } = summary;
  const acrossProjects = intl.formatMessage(messages.acrossProjects, {
    count: stateCounts.scanned,
  });
  const byProject = (key: "errors" | "warnings" | "segments") =>
    summary.projects.map((project) => ({
      id: project.projectId,
      label: project.projectName,
      count: project[key],
    }));
  return (
    <QaMeshTray isLoading={isLoading}>
      <StatGroup variant="cards">
        <Stat
          label={intl.formatMessage(overviewMessages.errorsMetric)}
          value={intl.formatNumber(summary.errors)}
          tone={summary.errors > 0 ? "critical" : undefined}
          {...qaCountChange(intl, summary.errorsChange)}
          chart={<QaTopBars rows={byProject("errors")} tone="critical" />}
        />
        <Stat
          label={intl.formatMessage(overviewMessages.warningsMetric)}
          value={intl.formatNumber(summary.warnings)}
          tone={summary.warnings > 0 ? "warning" : undefined}
          {...qaCountChange(intl, summary.warningsChange)}
          chart={<QaTopBars rows={byProject("warnings")} tone="warning" />}
        />
        <Stat
          label={intl.formatMessage(overviewMessages.segmentsMetric)}
          value={intl.formatNumber(summary.segments)}
          detail={acrossProjects}
          chart={<QaTopBars rows={byProject("segments")} tone="primary" />}
        />
        <Stat
          label={intl.formatMessage(messages.projectsMetric)}
          value={intl.formatMessage(messages.projectsScannedValue, {
            scanned: stateCounts.scanned,
            total: summary.projectCount,
          })}
          detail={intl.formatMessage(messages.latestScansDetail)}
          chart={
            <QaSplitBar
              parts={[
                {
                  id: "scanned",
                  label: intl.formatMessage(messages.statusScanned),
                  count: stateCounts.scanned,
                  tone: "positive" as const,
                },
                {
                  id: "failed",
                  label: intl.formatMessage(messages.scanFailed),
                  count: stateCounts.failed,
                  tone: "critical" as const,
                },
                {
                  id: "running",
                  label: intl.formatMessage(messages.statusRunning),
                  count: stateCounts.running,
                  tone: "primary" as const,
                },
                {
                  id: "not_scanned",
                  label: intl.formatMessage(messages.statusNotScanned),
                  count: stateCounts.not_scanned,
                  tone: "neutral" as const,
                },
              ].filter((part) => part.count > 0)}
            />
          }
        />
      </StatGroup>
    </QaMeshTray>
  );
}
