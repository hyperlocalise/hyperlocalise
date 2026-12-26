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
import { ArrowClockwiseIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { ProjectsIcon } from "@/components/ui/app-icons";
import { NameSummary } from "@/components/ui/name-summary";
import { PropertyMenu } from "@/components/ui/property-menu";
import {
  resolveProjectIcon,
  type ProjectIcon,
} from "@/packages/projects/choosing-project-icons/project-icon";
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";

import { projectsMenuMessages as messages } from "./projects-menu.messages";

export type ProjectsMenuProject = {
  id: string;
  name: string;
  /** Without one, the project has the icon that its ID gives it. */
  icon?: ProjectIcon | null;
};

function projectIconTile({ id, icon }: ProjectsMenuProject) {
  return <ProjectIconTile icon={resolveProjectIcon(icon, id)} size="2xs" />;
}

/** Pick projects by name, each with its icon. The list stays open for more. */
export function ProjectsMenu({
  name,
  placeholder,
  projects,
  value,
  onValueChange,
  emptyMessage,
  loading,
  onRetry,
  disabled,
}: {
  /** What the projects are for, such as "Use in projects". */
  name: string;
  /** Says what to do while none is chosen, such as "Assign to projects". */
  placeholder: string;
  projects: readonly ProjectsMenuProject[];
  /** The IDs of the projects that are chosen. One that is not in `projects` is not shown. */
  value: readonly string[];
  onValueChange: (projectIds: string[]) => void;
  /** Says why there is no project to choose. */
  emptyMessage?: string;
  loading?: boolean;
  /** Set when the projects didn't load. The list says so, and tries again. */
  onRetry?: () => void;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const chosen = projects.filter(({ id }) => value.includes(id));
  return (
    <PropertyMenu
      multiple
      name={name}
      icon={chosen.length > 0 ? projectIconTile(chosen[0]!) : <ProjectsIcon />}
      empty={chosen.length === 0}
      value={
        chosen.length > 0 ? (
          <NameSummary names={chosen.map((project) => project.name)} />
        ) : (
          placeholder
        )
      }
      searchPlaceholder={intl.formatMessage(messages.search)}
      emptyMessage={emptyMessage}
      loading={loading}
      disabled={disabled}
      groups={[
        {
          id: "retry",
          options: onRetry
            ? [
                {
                  value: "retry",
                  label: intl.formatMessage(messages.retry),
                  icon: <ArrowClockwiseIcon />,
                  onSelect: onRetry,
                },
              ]
            : [],
        },
        {
          id: "projects",
          options: projects.map((project) => {
            const checked = value.includes(project.id);
            return {
              value: project.id,
              label: project.name,
              icon: projectIconTile(project),
              checked,
              onSelect: () =>
                onValueChange(
                  checked ? value.filter((id) => id !== project.id) : [...value, project.id],
                ),
            };
          }),
        },
      ]}
    />
  );
}
