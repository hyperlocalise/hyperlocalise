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
import { FormattedMessage, useIntl } from "react-intl";

import { DueDate } from "@/components/ui/due-date";
import { LanguageList } from "@/components/ui/language";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { NO_CUSTOM_FIELD_VALUES } from "@/packages/custom-fields/defining-fields/custom-field";
import {
  FieldTable,
  type FieldTableColumn,
} from "@/packages/custom-fields/listing-by-fields/field-table";
import type {
  FieldTableData,
  FieldTableRow,
} from "@/packages/custom-fields/listing-by-fields/field-table-view";

import { ProjectAvatar } from "./project-avatar";
import { ProjectDueDate } from "./project-due-date";
import { ProjectPinButton, type ProjectPinning } from "./project-pin-button";
import type { ProjectListLinks, ProjectListRow } from "./project-list";
import { projectsPageViewMessages } from "./projects-page-view.messages";
import { projectsTableMessages as messages } from "./projects-table.messages";

type ProjectTableRow = FieldTableRow & { project: ProjectListRow };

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
}: {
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
}) {
  const intl = useIntl();
  const columns: FieldTableColumn<ProjectTableRow>[] = [
    {
      id: "languages",
      heading: <FormattedMessage {...messages.localesLabel} />,
      width: "medium",
      render: ({ project }) => (
        <LanguageList locales={project.targetLocales} show="code" limit={2} />
      ),
    },
    {
      id: "due",
      heading: <FormattedMessage {...messages.dueLabel} />,
      width: "medium",
      render: ({ project }) =>
        project.dueAt ? <ProjectDueDate project={project} /> : <DueDate value={null} />,
    },
  ];
  return (
    <FieldTable
      label={intl.formatMessage(projectsPageViewMessages.pageTitle)}
      nameHeading={<FormattedMessage {...messages.projectLabel} />}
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
      renderName={({ project }) => (
        <Row spacing="1u" alignY="center" width="auto" minWidth="0">
          <ProjectAvatar project={project} compact />
          <Text
            tagName="span"
            size="small"
            weight="medium"
            lineClamp={1}
            minWidth="0"
            dir="auto"
            lang=""
          >
            {links.project({
              projectId: project.id,
              prefetch: true,
              onClick: () => onOpenProject(project.id),
              className: "text-foreground hover:underline",
              children: project.name,
            })}
          </Text>
          {pinning ? <ProjectPinButton project={project} pinning={pinning} /> : null}
        </Row>
      )}
    />
  );
}
