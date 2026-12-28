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
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { QaMeshTray, QaSplitBar, QaTopBars } from "./graphing-results/qa-graph-cards";
import { qaCountChange } from "./graphing-results/qa-count-change";
import { Stat, StatGroup } from "@/components/ui/stat";

import type { QaWorkspaceSummary } from "./qa-workspace-summary";
import { qaOverviewMessages } from "./qa-overview.messages";

type QaWorkspaceOverviewProps = {
  summary: QaWorkspaceSummary;
  isLoading: boolean;
  /** The picture behind the figures. It fills the box they are in. */
  backdrop: ReactNode;
};

/** The figures with small graphs by project. The column beside the findings has the rest. */
export function QaWorkspaceOverview({ summary, isLoading, backdrop }: QaWorkspaceOverviewProps) {
  const intl = useIntl();
  const { stateCounts } = summary;
  const acrossProjects = intl.formatMessage(qaOverviewMessages.acrossProjects, {
    count: stateCounts.scanned,
  });
  const byProject = (key: "errors" | "warnings" | "segments") =>
    summary.projects.map((project) => ({
      id: project.projectId,
      label: project.projectName,
      count: project[key],
    }));
  return (
    <QaMeshTray backdrop={backdrop} isLoading={isLoading}>
      <StatGroup variant="cards">
        <Stat
          label={intl.formatMessage(qaOverviewMessages.errorsMetric)}
          value={intl.formatNumber(summary.errors)}
          tone={summary.errors > 0 ? "critical" : undefined}
          {...qaCountChange(intl, summary.errorsChange)}
          chart={<QaTopBars rows={byProject("errors")} tone="critical" />}
        />
        <Stat
          label={intl.formatMessage(qaOverviewMessages.warningsMetric)}
          value={intl.formatNumber(summary.warnings)}
          tone={summary.warnings > 0 ? "warning" : undefined}
          {...qaCountChange(intl, summary.warningsChange)}
          chart={<QaTopBars rows={byProject("warnings")} tone="warning" />}
        />
        <Stat
          label={intl.formatMessage(qaOverviewMessages.segmentsMetric)}
          value={intl.formatNumber(summary.segments)}
          detail={acrossProjects}
          chart={<QaTopBars rows={byProject("segments")} tone="primary" />}
        />
        <Stat
          label={intl.formatMessage(qaOverviewMessages.projectsMetric)}
          value={intl.formatMessage(qaOverviewMessages.projectsScannedValue, {
            scanned: stateCounts.scanned,
            total: summary.projectCount,
          })}
          detail={intl.formatMessage(qaOverviewMessages.latestScansDetail)}
          chart={
            <QaSplitBar
              parts={[
                {
                  id: "scanned",
                  label: intl.formatMessage(qaOverviewMessages.statusScanned),
                  count: stateCounts.scanned,
                  tone: "positive" as const,
                },
                {
                  id: "failed",
                  label: intl.formatMessage(qaOverviewMessages.scanFailed),
                  count: stateCounts.failed,
                  tone: "critical" as const,
                },
                {
                  id: "running",
                  label: intl.formatMessage(qaOverviewMessages.statusRunning),
                  count: stateCounts.running,
                  tone: "primary" as const,
                },
                {
                  id: "not_scanned",
                  label: intl.formatMessage(qaOverviewMessages.statusNotScanned),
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
