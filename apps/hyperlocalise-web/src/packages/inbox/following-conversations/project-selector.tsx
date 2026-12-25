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
import { ProjectsIcon } from "@/components/ui/app-icons";
import { CaretDownIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { PromptInputButton } from "@/packages/ai/chatting-with-ai/prompt-input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Text } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";

import { resolveChatProjectLabel, type ChatProjectOption } from "./project-selector-model";
import { projectSelectorMessages as messages } from "./project-selector.messages";

export function ProjectSelector({
  locked = false,
  lockedProjectName = null,
  onSelectProject,
  projects,
  projectsIsError,
  projectsIsLoading,
  selectedProjectId,
}: {
  locked?: boolean;
  lockedProjectName?: string | null;
  onSelectProject: (projectId: string) => void;
  projects: ChatProjectOption[];
  projectsIsError: boolean;
  projectsIsLoading: boolean;
  selectedProjectId: string;
}) {
  const intl = useIntl();
  const selectedLabel = resolveChatProjectLabel({
    projects,
    projectId: selectedProjectId,
    fallbackName: lockedProjectName,
    placeholder: intl.formatMessage(messages.projectPlaceholder),
  });

  if (projectsIsLoading) {
    return (
      <PromptInputButton
        size="sm"
        aria-label={intl.formatMessage(messages.projectPlaceholder)}
        disabled
      >
        <ProjectsIcon className="size-4" />
        <Skeleton shape="round" height={3.5} width={24} />
      </PromptInputButton>
    );
  }

  if (projectsIsError) {
    return (
      <PromptInputButton size="sm" disabled>
        <ProjectsIcon className="size-4" />
        <FormattedMessage {...messages.projectsUnavailable} />
      </PromptInputButton>
    );
  }

  if (projects.length === 0 && !selectedProjectId) {
    return (
      <PromptInputButton size="sm" disabled>
        <ProjectsIcon className="size-4" />
        <FormattedMessage {...messages.noProjects} />
      </PromptInputButton>
    );
  }

  if (locked || projects.length === 1) {
    return (
      <PromptInputButton size="sm" disabled>
        <ProjectsIcon className="size-4 shrink-0" />
        <Text tagName="span" maxWidth="11rem" lineClamp={1} size="inherit">
          {selectedLabel}
        </Text>
      </PromptInputButton>
    );
  }

  const tmsProjects = projects.filter((project) => project.source === "external_tms");
  const nativeProjects = projects.filter((project) => project.source === "native");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <PromptInputButton size="sm">
            <ProjectsIcon className="size-4 shrink-0" />
            <Text tagName="span" maxWidth="11rem" lineClamp={1} size="inherit">
              {selectedLabel}
            </Text>
            <CaretDownIcon className="size-3.5 shrink-0" />
          </PromptInputButton>
        }
      />
      <DropdownMenuContent minWidth="sm" align="end">
        {tmsProjects.length > 0 ? (
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              <FormattedMessage {...messages.tmsGroup} />
            </DropdownMenuLabel>
            {tmsProjects.map((project) => (
              <DropdownMenuItem key={project.id} onClick={() => onSelectProject(project.id)}>
                <ProjectsIcon className="size-4" />
                <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
                  {project.name}
                </Text>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        ) : null}
        {nativeProjects.length > 0 ? (
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              <FormattedMessage {...messages.nativeGroup} />
            </DropdownMenuLabel>
            {nativeProjects.map((project) => (
              <DropdownMenuItem key={project.id} onClick={() => onSelectProject(project.id)}>
                <ProjectsIcon className="size-4" />
                <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
                  {project.name}
                </Text>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
