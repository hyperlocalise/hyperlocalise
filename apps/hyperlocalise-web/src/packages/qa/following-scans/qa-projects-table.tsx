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
import { ListToolbar } from "@/components/ui/list-toolbar";
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { ClipboardTextIcon, GearIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { TIME_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { NoValue } from "@/components/ui/no-value";
import { RelativeTime } from "@/components/ui/relative-time";
import { RowMenuButton, RowMenuLinkItems } from "@/components/ui/row-menu";
import { RowName, RowProblem } from "@/components/ui/row-name";
import { StatusBadge, statusSortValue, type StatusKind } from "@/components/ui/status-badge";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { Text } from "@/components/ui/typography";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { qaMessages as m } from "@/packages/qa/reviewing-findings/qa.messages";

import { qaOverviewMessages } from "./qa-overview.messages";
import { qaProjectsTableMessages } from "./qa-projects-table.messages";
import type { WorkspaceQaReportRow } from "./qa-report";
import { QaFailureBadge, qaFailureKind, QaFailureReason } from "./qa-run-status";
import type { QaWorkspaceSummary } from "./qa-workspace-summary";

type QaProject = QaWorkspaceSummary["projects"][number];
type QaProjectRow = { id: string; project: QaProject; row: WorkspaceQaReportRow };

const STATE_KINDS = {
  failed: "failed",
  scanned: "done",
  running: "running",
  not_scanned: "queued",
} as const satisfies Record<QaProject["state"], StatusKind>;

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
  renderProjectLink: (projectId: string) => ReactElement<{ children?: ReactNode }>;
  renderSettingsLink: (projectId: string) => ReactElement;
}) {
  const intl = useIntl();
  const table = useTableLayout("qa-projects");
  const reportsByProject = new Map(reports.map((row) => [row.projectId, row]));
  const rows = projects.flatMap((project) => {
    const row = reportsByProject.get(project.projectId);
    return row ? [{ id: project.projectId, project, row }] : [];
  });

  const findingsCount = (project: QaProject, count: number, tone: "critical" | "warn") =>
    project.state === "scanned" ? (
      <Text
        tagName="span"
        size="inherit"
        weight={count > 0 ? "medium" : "regular"}
        tone={count > 0 ? tone : "subtle"}
      >
        {intl.formatNumber(count)}
      </Text>
    ) : (
      <NoValue label={intl.formatMessage(qaProjectsTableMessages.noResult)} />
    );
  const columns: GroupedTableColumn<QaProjectRow>[] = [
    {
      id: "name",
      label: intl.formatMessage(m.projects),
      primary: true,
      sortValue: ({ row }) => row.projectName,
      cell: ({ id, project, row }) => (
        <RowName
          name={cloneElement(renderProjectLink(id), undefined, row.projectName)}
          fullName={row.projectName}
          detail={
            project.state === "failed" && row.report ? (
              <RowProblem tone={qaFailureKind(row.report) === "stopped" ? "warning" : "critical"}>
                <QaFailureReason report={row.report} />
              </RowProblem>
            ) : null
          }
        />
      ),
    },
    {
      id: "status",
      label: intl.formatMessage(m.status),
      kind: "status",
      width: "medium",
      sortValue: ({ project, row }) =>
        statusSortValue(
          project.state === "failed" && row.report
            ? qaFailureKind(row.report)
            : STATE_KINDS[project.state],
        ),
      cell: ({ project, row }) =>
        project.state === "failed" && row.report ? (
          <QaFailureBadge report={row.report} />
        ) : (
          <StatusBadge status={STATE_KINDS[project.state]}>
            {intl.formatMessage(
              project.state === "scanned"
                ? qaOverviewMessages.statusScanned
                : project.state === "running"
                  ? qaOverviewMessages.statusRunning
                  : qaOverviewMessages.statusNotScanned,
            )}
          </StatusBadge>
        ),
    },
    {
      id: "errors",
      label: intl.formatMessage(qaProjectsTableMessages.errorsColumn),
      numeric: true,
      width: "narrow",
      sortValue: ({ project }) => (project.state === "scanned" ? project.errors : null),
      cell: ({ project }) => findingsCount(project, project.errors, "critical"),
    },
    {
      id: "warnings",
      label: intl.formatMessage(qaProjectsTableMessages.warningsColumn),
      numeric: true,
      width: "narrow",
      sortValue: ({ project }) => (project.state === "scanned" ? project.warnings : null),
      cell: ({ project }) => findingsCount(project, project.warnings, "warn"),
    },
    {
      id: "schedule",
      label: intl.formatMessage(qaProjectsTableMessages.scheduleColumn),
      width: "narrow",
      sortValue: ({ row }) => row.cadence,
      cell: ({ row }) =>
        intl.formatMessage(
          row.cadence === "daily" ? qaProjectsTableMessages.daily : qaProjectsTableMessages.manual,
        ),
    },
    {
      id: "last-scan",
      label: intl.formatMessage(qaProjectsTableMessages.lastScanColumn),
      kind: "date",
      ...TIME_COLUMN_SIZE,
      sortValue: ({ row }) => (row.lastSuccessfulAt ? Date.parse(row.lastSuccessfulAt) : null),
      cell: ({ row }) => (
        <RelativeTime
          value={row.lastSuccessfulAt}
          fallback={intl.formatMessage(qaProjectsTableMessages.never)}
        />
      ),
    },
    {
      id: "actions",
      label: intl.formatMessage(qaProjectsTableMessages.actionsColumn),
      hideLabel: true,
      actions: true,
      width: "medium",
      align: "end",
      cell: ({ id, project, row }) => (
        <Row spacing="0.5u" alignX="end" alignY="center" constrainChildren={false}>
          {project.state === "not_scanned" ? (
            <Button render={renderProjectLink(id)} variant="outline" size="xs">
              {intl.formatMessage(qaProjectsTableMessages.openProjectToScan)}
            </Button>
          ) : row.lastSuccessfulAt ? (
            <Button variant="outline" size="xs" onClick={() => onShowFindings(id)}>
              {intl.formatMessage(qaProjectsTableMessages.viewFindings)}
            </Button>
          ) : null}
          <RowMenuButton />
        </Row>
      ),
    },
  ];

  return (
    <Rows spacing="1u">
      <ListToolbar controls={<TableColumnsMenu columns={columns} table={table} />} />
      <ListTable
        ariaLabel={intl.formatMessage(m.projects)}
        columns={columns}
        table={table}
        things="projects"
        rows={rows}
        getRowId={({ id }) => id}
        rowMenu={({ id, row }) => ({
          label: intl.formatMessage(qaProjectsTableMessages.actionsForProject, {
            name: row.projectName,
          }),
          items: (
            <>
              <RowMenuLinkItems link={renderProjectLink(id)} icon={<ClipboardTextIcon />}>
                {intl.formatMessage(qaProjectsTableMessages.openProject)}
              </RowMenuLinkItems>
              <DropdownMenuSeparator />
              <DropdownMenuItem render={renderSettingsLink(id)}>
                <GearIcon />
                {intl.formatMessage(qaProjectsTableMessages.projectSettings)}
              </DropdownMenuItem>
            </>
          ),
        })}
      />
    </Rows>
  );
}
