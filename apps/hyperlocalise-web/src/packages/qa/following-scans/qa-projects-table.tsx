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
import { NoValue } from "@/components/ui/no-value";
import type { ReactElement } from "react";
import { GearIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { qaMessages as m } from "@/packages/qa/reviewing-findings/qa.messages";

import { qaOverviewMessages } from "./qa-overview.messages";
import { qaProjectsTableMessages } from "./qa-projects-table.messages";
import type { WorkspaceQaReportRow } from "./qa-report";
import { QaRunStatus } from "./qa-run-status";
import type { QaWorkspaceSummary } from "./qa-workspace-summary";

/** Every project with what its latest scan found, and the ways to its findings and settings. */
export function QaProjectsTable({
  projects,
  reports,
  onShowFindings,
  renderProjectLink,
  renderSettingsLink,
}: {
  projects: QaWorkspaceSummary["projects"];
  reports: readonly WorkspaceQaReportRow[];
  onShowFindings: (projectId: string) => void;
  /** The link to the project's QA page. Its label is added to it. */
  renderProjectLink: (projectId: string) => ReactElement;
  renderSettingsLink: (projectId: string) => ReactElement;
}) {
  const intl = useIntl();
  const reportsByProject = new Map(reports.map((row) => [row.projectId, row]));
  return (
    <Table aria-label={intl.formatMessage(m.projects)} frame="outline" stackBelow="medium" rowHover>
      <TableHeader>
        <TableRow>
          <TableHead>{intl.formatMessage(m.projects)}</TableHead>
          <TableHead numeric>{intl.formatMessage(qaProjectsTableMessages.errorsColumn)}</TableHead>
          <TableHead numeric>
            {intl.formatMessage(qaProjectsTableMessages.warningsColumn)}
          </TableHead>
          <TableHead>{intl.formatMessage(m.status)}</TableHead>
          <TableHead>{intl.formatMessage(qaProjectsTableMessages.lastScanColumn)}</TableHead>
          <TableHead hideLabel>
            {intl.formatMessage(qaProjectsTableMessages.actionsColumn)}
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {projects.flatMap((project) => {
          const row = reportsByProject.get(project.projectId);
          if (!row) return [];
          const scanned = project.state === "scanned";
          return [
            <TableRow key={row.projectId}>
              <TableCell weight="medium" overflow="anywhere">
                <Rows spacing="0.5u" alignX="start">
                  <Text tagName="span" size="small" weight="medium" breakBehavior="anywhere">
                    {row.projectName}
                  </Text>
                  <Badge variant="outline">
                    {intl.formatMessage(
                      row.cadence === "daily"
                        ? qaProjectsTableMessages.daily
                        : qaProjectsTableMessages.manual,
                    )}
                  </Badge>
                </Rows>
              </TableCell>
              <TableCell numeric label={intl.formatMessage(qaProjectsTableMessages.errorsColumn)}>
                <Text
                  tagName="span"
                  size="small"
                  weight={project.errors > 0 ? "medium" : "regular"}
                  tone={scanned && project.errors > 0 ? "critical" : "subtle"}
                >
                  {scanned ? (
                    intl.formatNumber(project.errors)
                  ) : (
                    <NoValue label={intl.formatMessage(qaProjectsTableMessages.noResult)} />
                  )}
                </Text>
              </TableCell>
              <TableCell numeric label={intl.formatMessage(qaProjectsTableMessages.warningsColumn)}>
                <Text
                  tagName="span"
                  size="small"
                  weight={project.warnings > 0 ? "medium" : "regular"}
                  tone={scanned && project.warnings > 0 ? "warn" : "subtle"}
                >
                  {scanned ? (
                    intl.formatNumber(project.warnings)
                  ) : (
                    <NoValue label={intl.formatMessage(qaProjectsTableMessages.noResult)} />
                  )}
                </Text>
              </TableCell>
              <TableCell label={intl.formatMessage(m.status)}>
                {project.state === "failed" ? (
                  <QaRunStatus report={row.report ?? undefined} compact />
                ) : (
                  <StatusBadge
                    status={scanned ? "done" : project.state === "running" ? "running" : "queued"}
                  >
                    {intl.formatMessage(
                      scanned
                        ? qaOverviewMessages.statusScanned
                        : project.state === "running"
                          ? qaOverviewMessages.statusRunning
                          : qaOverviewMessages.statusNotScanned,
                    )}
                  </StatusBadge>
                )}
              </TableCell>
              <TableCell label={intl.formatMessage(qaProjectsTableMessages.lastScanColumn)}>
                {row.lastSuccessfulAt
                  ? intl.formatDate(row.lastSuccessfulAt, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })
                  : intl.formatMessage(qaProjectsTableMessages.never)}
              </TableCell>
              <TableCell align="end">
                <Row spacing="1u" alignX="end" constrainChildren={false}>
                  {row.lastSuccessfulAt ? (
                    <Button variant="ghost" size="sm" onClick={() => onShowFindings(row.projectId)}>
                      {intl.formatMessage(qaProjectsTableMessages.viewFindings)}
                    </Button>
                  ) : null}
                  <Button render={renderSettingsLink(row.projectId)} variant="ghost" size="sm">
                    <GearIcon data-icon="inline-start" />
                    {intl.formatMessage(qaProjectsTableMessages.projectSettings)}
                  </Button>
                  <Button render={renderProjectLink(row.projectId)} variant="outline" size="sm">
                    {intl.formatMessage(
                      project.state === "not_scanned"
                        ? qaProjectsTableMessages.openProjectToScan
                        : qaProjectsTableMessages.openProject,
                    )}
                  </Button>
                </Row>
              </TableCell>
            </TableRow>,
          ];
        })}
      </TableBody>
    </Table>
  );
}
