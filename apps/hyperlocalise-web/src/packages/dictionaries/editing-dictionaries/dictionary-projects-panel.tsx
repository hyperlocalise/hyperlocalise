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
import { Rows } from "@/components/ui/layout/rows";
import { List } from "@/components/ui/list";
import type { DoneMarkState } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import type { RemovedRowState } from "@/hooks/use-removed-row";
import { useState, type ReactNode } from "react";
import {
  ArrowCounterClockwiseIcon,
  CaretDownIcon,
  FolderSimpleIcon,
  PlusCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
} from "@/components/ui/command";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { resolveProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";

import { dictionaryProjectsPanelMessages as messages } from "./dictionary-projects-panel.messages";

export type DictionaryPanelProject = {
  id: string;
  name: string;
  icon?: unknown;
  /** Where the dictionary stands in the project's order, kept for Undo. */
  priority?: number;
  rank?: number;
  dictionaryCount?: number;
};

export type DictionaryAssignableProject = {
  id: string;
  name: string;
  icon?: unknown;
  localeCount: number;
};

/** The app makes the links, because it knows its addresses. */
export type DictionaryProjectLinks = {
  project: (props: { projectId: string; className: string; children: ReactNode }) => ReactNode;
  /** To the workspace's projects, where people make one. */
  allProjects: (props: { className: string; children: ReactNode }) => ReactNode;
};

/** A list that failed to load, and how to load it again. */
type PanelLoadError = { retrying: boolean; onRetry: () => void };

/** The projects that use a dictionary, where people assign it to more. */
export function DictionaryProjectsPanel({
  links,
  wordCount,
  removed,
  done,
  assignable,
  workspaceHasProjects,
  loading,
  loadError,
  assignableLoading,
  assignableLoadError,
  canManage,
  assigning,
  removing,
  restoring,
  failure,
  onAssign,
  onRemove,
  onRestore,
  children,
}: {
  links: DictionaryProjectLinks;
  wordCount: number;
  /** The dictionary's projects. A removed one keeps its place, with Undo. */
  removed: RemovedRowState<DictionaryPanelProject>;
  /** Marks a project that was just put back, by its ID. */
  done: DoneMarkState;
  assignable: readonly DictionaryAssignableProject[];
  workspaceHasProjects: boolean;
  loading: boolean;
  /** The dictionary's projects failed to load, so nothing can be assigned either. */
  loadError: PanelLoadError | null;
  assignableLoading: boolean;
  /** The workspace's projects failed to load. */
  assignableLoadError: PanelLoadError | null;
  canManage: boolean;
  assigning: boolean;
  removing: boolean;
  /** An undo is running. */
  restoring: boolean;
  /** The `notice` of `useFailureNotice`, shown under the button that assigns a project. */
  failure?: ReactNode;
  onAssign: (projectId: string) => void;
  onRemove: (project: DictionaryPanelProject) => void;
  onRestore: (project: DictionaryPanelProject) => void;
  /** More settings below the project list. */
  children?: ReactNode;
}) {
  const intl = useIntl();
  const projects = removed.rows;
  const showPriority = projects.some((project) => (project.dictionaryCount ?? 0) > 1);

  return (
    <aside className="grid min-w-0 content-start gap-3 border-t border-border pt-5 xl:border-s xl:border-t-0 xl:ps-6 xl:pt-0">
      <Box display="grid" spacing="0.5u">
        <Title tagName="h2" typographyRole="section-title" tone="content">
          <FormattedMessage {...messages.title} />
        </Title>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.help} />
        </TypographyP>
      </Box>

      {loading ? (
        <Box borderRadius="medium" border="standard">
          <Rows spacing="0" dividers>
            {[0, 1].map((index) => (
              <Box
                key={index}
                display="flex"
                alignY="center"
                spacing="1u"
                paddingX="1.5u"
                paddingY="1u"
              >
                <Skeleton shape="tile" size={5} />
                <Skeleton height={3.5} width={28} />
              </Box>
            ))}
          </Rows>
        </Box>
      ) : projects.length > 0 ? (
        <List variant="divided" frame="outline">
          {projects.map((project) => {
            const removedMark = removed.markAt(project.id);
            return (
              <Box
                tagName="li"
                key={project.id}
                display="flex"
                minWidth="0"
                alignY="center"
                spacing="1u"
                paddingX="1.5u"
                paddingY="1u"
                textSize="small"
              >
                <ProjectIconTile icon={resolveProjectIcon(project.icon, project.id)} size="xs" />
                <Box tagName="span" display="grid" minWidth="0" flexSize="grow">
                  {links.project({
                    projectId: project.id,
                    className: "font-medium wrap-break-word text-foreground hover:underline",
                    children: project.name,
                  })}
                  {removedMark ?? done.markAt(project.id)}
                  {removedMark && wordCount > 0 ? (
                    <Text tagName="span" size="xsmall" tone="subtle">
                      <FormattedMessage {...messages.removedEffect} values={{ count: wordCount }} />
                    </Text>
                  ) : showPriority && project.rank && project.dictionaryCount ? (
                    <Text tagName="span" size="xsmall" tone="subtle">
                      <FormattedMessage
                        {...messages.priority}
                        values={{ rank: project.rank, count: project.dictionaryCount }}
                      />
                    </Text>
                  ) : null}
                </Box>
                {canManage && removedMark ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    pending={restoring}
                    aria-label={intl.formatMessage(messages.undoRemove, { name: project.name })}
                    onClick={() => onRestore(project)}
                  >
                    <ArrowCounterClockwiseIcon />
                    <FormattedMessage {...doneMarkMessages.undo} />
                  </Button>
                ) : canManage ? (
                  <Button
                    type="button"
                    variant="quiet"
                    size="icon-compact"
                    aria-label={intl.formatMessage(messages.remove, { name: project.name })}
                    disabled={removing}
                    onClick={() => onRemove(project)}
                  >
                    <XIcon weight="bold" />
                  </Button>
                ) : null}
              </Box>
            );
          })}
        </List>
      ) : loadError ? null : (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.empty} />
        </Text>
      )}
      {loadError ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          retrying={loadError.retrying}
          onRetry={loadError.onRetry}
        />
      ) : null}

      {showPriority ? (
        <Text lineHeight="loose" size="small" tone="subtle">
          <FormattedMessage {...messages.priorityHelp} />
        </Text>
      ) : null}

      {/* Without the dictionary's own projects, the menu would offer ones that already use it. */}
      {!canManage || loadError ? null : assignableLoadError ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.assignableLoadFailed} />}
          retrying={assignableLoadError.retrying}
          onRetry={assignableLoadError.onRetry}
        />
      ) : (
        <AssignProjectPicker
          links={links}
          assignable={assignable}
          workspaceHasProjects={workspaceHasProjects}
          loading={loading || assignableLoading}
          assigning={assigning}
          onAssign={onAssign}
        />
      )}
      {failure}

      {children}
    </aside>
  );
}

function AssignProjectPicker({
  links,
  assignable,
  workspaceHasProjects,
  loading,
  assigning,
  onAssign,
}: {
  links: DictionaryProjectLinks;
  assignable: readonly DictionaryAssignableProject[];
  workspaceHasProjects: boolean;
  loading: boolean;
  assigning: boolean;
  onAssign: (projectId: string) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={assigning}
        render={<Button type="button" variant="outline" width="content" />}
      >
        {assigning ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <PlusCircleIcon data-icon="inline-start" />
        )}
        <FormattedMessage {...messages.assign} />
        <CaretDownIcon data-icon="inline-end" />
      </PopoverTrigger>
      <PopoverContent align="start" padding="0" sideOffset={6}>
        {loading ? (
          <Box display="flex" alignY="center" alignX="center" spacing="1u" padding="2u">
            <Spinner size="sm" />
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.assignableLoading} />
            </Text>
          </Box>
        ) : assignable.length === 0 ? (
          <Box
            display="flex"
            flexDirection="column"
            alignY="center"
            spacing="0.5u"
            paddingX="2u"
            paddingY="3u"
            textAlign="center"
          >
            <FolderSimpleIcon aria-hidden className="mb-1 size-5 text-muted-foreground" />
            <Text size="small" weight="semibold">
              <FormattedMessage
                {...(workspaceHasProjects ? messages.noOtherProjects : messages.noProjects)}
              />
            </Text>
            <Text size="small" tone="subtle">
              <FormattedMessage
                {...(workspaceHasProjects ? messages.noOtherProjectsHelp : messages.noProjectsHelp)}
              />
            </Text>
            {links.allProjects({
              className: "mt-1 text-sm font-semibold text-primary hover:underline",
              children: <FormattedMessage {...messages.createProject} />,
            })}
          </Box>
        ) : (
          <Command>
            <CommandInput placeholder={intl.formatMessage(messages.search)} />
            <CommandList>
              <CommandGroup>
                <CommandItems items={assignable} search={(project) => ({ label: project.name })}>
                  {(project) => (
                    <CommandItem
                      key={project.id}
                      value={project.id}
                      onSelect={() => {
                        onAssign(project.id);
                        setOpen(false);
                      }}
                    >
                      <ProjectIconTile
                        icon={resolveProjectIcon(project.icon, project.id)}
                        size="xs"
                      />
                      <Text
                        tagName="span"
                        minWidth="0"
                        flexSize="grow"
                        lineClamp={1}
                        weight="medium"
                        size="inherit"
                      >
                        {project.name}
                      </Text>
                      <Text tagName="span" size="xsmall" tone="subtle">
                        {intl.formatMessage(messages.localeCount, { count: project.localeCount })}
                      </Text>
                    </CommandItem>
                  )}
                </CommandItems>
              </CommandGroup>
            </CommandList>
            <CommandEmpty>{intl.formatMessage(messages.noMatch)}</CommandEmpty>
          </Command>
        )}
      </PopoverContent>
    </Popover>
  );
}
