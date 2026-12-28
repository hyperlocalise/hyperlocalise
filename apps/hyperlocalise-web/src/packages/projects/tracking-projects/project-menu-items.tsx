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
import {
  ArrowSquareOutIcon,
  CopyIcon,
  FilePlusIcon,
  FolderOpenIcon,
  PencilSimpleIcon,
  PushPinIcon,
  PushPinSlashIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { RowMenuLinkItems } from "@/components/ui/row-menu";

import type { ProjectPinning } from "./project-pin-button";
import { projectPinButtonMessages } from "./project-pin-button.messages";
import type { ProjectListLinks, ProjectListRow } from "./project-list";
import { projectsTableMessages as messages } from "./projects-table.messages";

/** What the person may do with projects. Leave out what they may not. */
export type ProjectMenuActions = {
  onEditProject?: (project: ProjectListRow) => void;
  onDeleteProject?: (project: ProjectListRow) => void;
  onCopyProject?: (project: ProjectListRow) => void;
  onSaveAsTemplate?: (project: ProjectListRow) => void;
};

/** The items of a project's `RowMenu`, in every list of projects. */
export function ProjectMenuItems({
  project,
  links,
  providerName,
  pinning,
  onEditProject,
  onDeleteProject,
  onCopyProject,
  onSaveAsTemplate,
}: ProjectMenuActions & {
  project: ProjectListRow;
  links: ProjectListLinks;
  /** The TMS that a project comes from. */
  providerName?: string;
  pinning?: ProjectPinning;
}) {
  const canChange = project.source === "native" && onEditProject && onDeleteProject;
  return (
    <>
      <RowMenuLinkItems
        link={links.project({ projectId: project.id, prefetch: true })}
        icon={<FolderOpenIcon />}
      >
        <FormattedMessage {...messages.openProject} />
      </RowMenuLinkItems>
      {project.externalProjectUrl ? (
        <DropdownMenuItem
          render={<a href={project.externalProjectUrl} target="_blank" rel="noopener noreferrer" />}
        >
          <ArrowSquareOutIcon />
          <FormattedMessage {...messages.openInProvider} values={{ providerName }} />
        </DropdownMenuItem>
      ) : null}
      {pinning || canChange ? <DropdownMenuSeparator /> : null}
      {pinning ? (
        <DropdownMenuItem onClick={() => pinning.onPin(project, !project.isPinned)}>
          {project.isPinned ? <PushPinSlashIcon /> : <PushPinIcon />}
          <FormattedMessage
            {...(project.isPinned
              ? projectPinButtonMessages.unpin
              : projectPinButtonMessages.pinToTop)}
          />
        </DropdownMenuItem>
      ) : null}
      {canChange ? (
        <>
          <DropdownMenuItem onClick={() => onEditProject(project)}>
            <PencilSimpleIcon />
            <FormattedMessage {...messages.editProject} />
          </DropdownMenuItem>
          {onCopyProject ? (
            <DropdownMenuItem onClick={() => onCopyProject(project)}>
              <CopyIcon />
              <FormattedMessage {...messages.copyProject} />
            </DropdownMenuItem>
          ) : null}
          {onSaveAsTemplate ? (
            <DropdownMenuItem onClick={() => onSaveAsTemplate(project)}>
              <FilePlusIcon />
              <FormattedMessage {...messages.saveAsTemplate} />
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => onDeleteProject(project)}>
            <TrashIcon />
            <FormattedMessage {...messages.deleteProject} />
          </DropdownMenuItem>
        </>
      ) : null}
    </>
  );
}
