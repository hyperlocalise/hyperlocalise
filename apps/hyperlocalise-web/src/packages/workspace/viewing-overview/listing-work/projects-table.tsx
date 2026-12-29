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
import { useTableLayout } from "@/components/ui/use-table-layout";
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { DueDate } from "@/components/ui/due-date";
import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { LanguageList } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { NoValue } from "@/components/ui/no-value";
import { RowName } from "@/components/ui/row-name";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { LANGUAGES_COLUMN_SIZE, TIME_COLUMN_SIZE } from "@/components/ui/table-column-layout";

import type { OverviewProjectItem } from "../overview";
import { overviewProjectDueAt } from "../overview-format";
import type { OverviewLinkRenderer } from "../overview-links";
import type { OverviewProgressState } from "../overview-mode";
import { overviewPageMessages as messages } from "../overview-page.messages";
import { overviewStateMessages as stateMessages } from "../overview-state.messages";
import { OverviewProjectProgress } from "./project-progress";

const PROGRESS_UNAVAILABLE: OverviewProgressState = { status: "unavailable" };

/** The projects people worked in last: their languages, how far they are, and what is due. */
export function OverviewProjectsTable({
  projects,
  progressByProjectId,
  assignedCountOf,
  renderAvatar,
  now,
  onOpen,
  renderLink,
}: {
  projects: readonly OverviewProjectItem[];
  progressByProjectId: ReadonlyMap<string, OverviewProgressState>;
  /** How many of the project's jobs are the reader's own. */
  assignedCountOf: (projectId: string) => number;
  renderAvatar: (project: OverviewProjectItem) => ReactNode;
  now: number;
  onOpen?: (projectId: string) => void;
  renderLink: OverviewLinkRenderer;
}) {
  const intl = useIntl();
  const table = useTableLayout("overview-projects");
  const progressOf = ({ id }: OverviewProjectItem) =>
    progressByProjectId.get(id) ?? PROGRESS_UNAVAILABLE;

  function jobsBadge(project: OverviewProjectItem): { status: StatusKind; label: string } {
    const failedCount = Math.max(project.failedCount, project.deliveryFailed ? 1 : 0);
    if (failedCount > 0) {
      return {
        status: "failed",
        label: intl.formatMessage(messages.projectFailedCount, { count: failedCount }),
      };
    }
    const assignedCount = assignedCountOf(project.id);
    if (assignedCount > 0) {
      return {
        status: "running",
        label: intl.formatMessage(stateMessages.projectAssigned, { count: assignedCount }),
      };
    }
    const progress = progressOf(project);
    if (progress.status === "ready" && progress.progress.isComplete && project.openCount === 0) {
      return { status: "done", label: intl.formatMessage(stateMessages.projectReviewed) };
    }
    return {
      status: project.openCount > 0 ? "running" : "stopped",
      label: intl.formatMessage(messages.projectOpenCount, { count: project.openCount }),
    };
  }

  const columns: GroupedTableColumn<OverviewProjectItem>[] = [
    {
      id: "name",
      label: intl.formatMessage(messages.projectColumn),
      primary: true,
      cell: (project) => (
        <RowName
          leading={renderAvatar(project)}
          name={renderLink({
            href: project.href,
            onClick: () => onOpen?.(project.id),
            children: project.name,
          })}
          fullName={project.name}
          detail={project.description}
        />
      ),
    },
    {
      ...LANGUAGES_COLUMN_SIZE,
      id: "languages",
      label: intl.formatMessage(messages.languagesColumn),
      cell: ({ targetLocales }) => (
        <>
          <Box hideBelow="small">
            <LanguageList locales={targetLocales} collapses empty={<NoValue />} />
          </Box>
          {/* Chips that fold together need a column's width. */}
          <Box hideAbove="small">
            <LanguageList locales={targetLocales} show="code" limit={3} />
          </Box>
        </>
      ),
    },
    {
      id: "progress",
      label: intl.formatMessage(messages.approvedColumn),
      width: "medium",
      minRem: 9,
      cell: (project) => <OverviewProjectProgress state={progressOf(project)} />,
    },
    {
      id: "jobs",
      label: intl.formatMessage(messages.jobsColumn),
      kind: "status",
      width: "compact",
      minRem: 7,
      cell: (project) => {
        const { status, label } = jobsBadge(project);
        return <StatusBadge status={status}>{label}</StatusBadge>;
      },
    },
    {
      id: "due",
      label: intl.formatMessage(messages.dueColumn),
      kind: "date",
      ...TIME_COLUMN_SIZE,
      cell: (project) => <DueDate value={overviewProjectDueAt(project, now)} now={now} />,
    },
  ];

  return (
    <ListTable
      ariaLabel={intl.formatMessage(messages.projectsLabel)}
      columns={columns}
      table={table}
      rows={projects}
      getRowId={({ id }) => id}
    />
  );
}
