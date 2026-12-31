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
import { TIME_COLUMN_SIZE, LANGUAGES_COLUMN_SIZE } from "@/components/ui/table-column-layout";
import { useIntl } from "react-intl";

import { DueDate } from "@/components/ui/due-date";
import { LanguageList } from "@/components/ui/language";
import { RelativeTime } from "@/components/ui/relative-time";
import { RowName } from "@/components/ui/row-name";
import { SearchMatch } from "@/components/ui/search-match";
import { NO_CUSTOM_FIELD_VALUES } from "@/packages/custom-fields/defining-fields/custom-field";
import { FieldTable } from "@/packages/custom-fields/listing-by-fields/field-table";
import type { FieldTableColumn } from "@/packages/custom-fields/listing-by-fields/field-table-columns";
import type {
  FieldTableData,
  FieldTableRow,
} from "@/packages/custom-fields/listing-by-fields/field-table-view";

import { ProjectAvatar } from "./project-avatar";
import { ProjectDueDate } from "./project-due-date";
import { ProjectMenuItems, type ProjectMenuActions } from "./project-menu-items";
import { ProjectPinButton, type ProjectPinning } from "./project-pin-button";
import type { ProjectListLinks, ProjectListRow } from "./project-list";
import { projectsPageViewMessages } from "./projects-page-view.messages";
import { projectsTableMessages as messages } from "./projects-table.messages";

type ProjectTableRow = FieldTableRow & { project: ProjectListRow };

/** The columns that are not fields, for the table and for the menu above it. */
export function useProjectFieldTableColumns(
  links: ProjectListLinks,
): FieldTableColumn<ProjectTableRow>[] {
  const intl = useIntl();
  return [
    {
      id: "languages",
      label: intl.formatMessage(messages.localesLabel),
      kind: "number",
      ...LANGUAGES_COLUMN_SIZE,
      sortable: true,
      render: ({ project }) => (
        <LanguageList locales={project.targetLocales} collapses empty={<NoValue />} />
      ),
    },
    {
      id: "openJobs",
      label: intl.formatMessage(messages.openJobsLabel),
      kind: "number",
      numeric: true,
      width: "narrow",
      sortable: true,
      render: ({ project }) =>
        project.openJobCount > 0
          ? links.jobs({
              projectId: project.id,
              className: "font-medium text-primary hover:underline",
              "aria-label": intl.formatMessage(messages.openJobsCount, {
                count: project.openJobCount,
              }),
              children: intl.formatNumber(project.openJobCount),
            })
          : intl.formatNumber(0),
    },
    {
      id: "due",
      label: intl.formatMessage(messages.dueLabel),
      kind: "date",
      width: "compact",
      sortable: true,
      render: ({ project }) =>
        project.dueAt ? <ProjectDueDate project={project} /> : <DueDate value={null} />,
    },
    {
      id: "updated",
      label: intl.formatMessage(messages.updatedLabel),
      kind: "date",
      ...TIME_COLUMN_SIZE,
      sortable: true,
      render: ({ project }) => <RelativeTime value={project.lastActivityAt} />,
    },
  ];
}

/** Our own projects with a column for each of the workspace's fields, in the order they come in. */
export function ProjectFieldTable({
  projects,
  fields,
  links,
  canEdit,
  isLoading,
  isNew,
  onOpenProject,
  pinning,
  menuDisabled = false,
  ...menuActions
}: ProjectMenuActions & {
  projects: readonly ProjectListRow[];
  /** The fields, and what the app does with them. */
  fields: FieldTableData;
  links: ProjectListLinks;
  canEdit: boolean;
  isLoading: boolean;
  /** Tints the row. */
  isNew: (projectId: string) => boolean;
  onOpenProject: (projectId: string) => void;
  /** Lets people pin projects. */
  pinning?: ProjectPinning;
  /** A project is being saved or deleted, so the menus don't open. */
  menuDisabled?: boolean;
}) {
  const intl = useIntl();
  const columns = useProjectFieldTableColumns(links);
  return (
    <FieldTable
      label={intl.formatMessage(projectsPageViewMessages.pageTitle)}
      nameLabel={intl.formatMessage(messages.projectLabel)}
      nameSortable
      rows={projects.map((project) => ({
        id: project.id,
        name: project.name,
        values: project.customFieldValues ?? NO_CUSTOM_FIELD_VALUES,
        editable: canEdit,
        project,
      }))}
      columns={columns}
      data={fields}
      highlightedIds={new Set(projects.map(({ id }) => id).filter(isNew))}
      isLoading={isLoading}
      emptyLabel={intl.formatMessage(projectsPageViewMessages.noProjectsInTable)}
      rowMenu={({ project }) => ({
        label: intl.formatMessage(messages.actionsForProject, { projectName: project.name }),
        items: (
          <ProjectMenuItems project={project} links={links} pinning={pinning} {...menuActions} />
        ),
        disabled: menuDisabled,
      })}
      renderName={({ project }) => (
        <RowName
          fullName={project.name}
          leading={<ProjectAvatar project={project} compact />}
          name={links.project({
            projectId: project.id,
            prefetch: true,
            onClick: () => onOpenProject(project.id),
            children: <SearchMatch text={project.name} />,
          })}
          mark={pinning ? <ProjectPinButton project={project} pinning={pinning} /> : null}
          detail={project.descriptionValue}
        />
      )}
    />
  );
}
