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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useState, type ReactNode } from "react";
import { CaretDownIcon, FolderSimpleIcon, PlusCircleIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { ProjectIconTile } from "@/packages/choosing-project-icons/project-icon-tile";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { resolveProjectIcon } from "@/packages/choosing-project-icons/project-icon";

import { dictionaryProjectsPanelMessages as messages } from "./dictionary-projects-panel.messages";

export type DictionaryPanelProject = {
  id: string;
  name: string;
  icon?: unknown;
  rank?: number;
  dictionaryCount?: number;
};

export type DictionaryAssignableProject = {
  id: string;
  name: string;
  icon?: unknown;
  localeCount: number;
};

export function DictionaryProjectsPanel({
  organizationSlug,
  dictionaryName,
  wordCount,
  projects,
  assignable,
  workspaceHasProjects,
  loading,
  canManage,
  assigning,
  removing,
  onAssign,
  onRemove,
  children,
}: {
  organizationSlug: string;
  dictionaryName: string;
  wordCount: number;
  projects: readonly DictionaryPanelProject[];
  assignable: readonly DictionaryAssignableProject[];
  workspaceHasProjects: boolean;
  loading: boolean;
  canManage: boolean;
  assigning: boolean;
  removing: boolean;
  onAssign: (projectId: string) => void;
  onRemove: (projectId: string) => Promise<void>;
  /** More settings below the project list. */
  children?: ReactNode;
}) {
  const intl = useIntl();
  const [confirming, setConfirming] = useState<DictionaryPanelProject | null>(null);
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
                paddingY="1.25u"
              >
                <Skeleton shape="tile" size={5} />
                <Skeleton height={3.5} width={28} />
              </Box>
            ))}
          </Rows>
        </Box>
      ) : projects.length > 0 ? (
        <List variant="divided" frame="outline">
          {projects.map((project) => (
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
                <OrgNavLink
                  href={`/org/${organizationSlug}/projects/${project.id}`}
                  className="font-medium wrap-break-word text-foreground hover:underline"
                >
                  {project.name}
                </OrgNavLink>
                {showPriority && project.rank && project.dictionaryCount ? (
                  <Text tagName="span" size="xsmall" tone="subtle">
                    <FormattedMessage
                      {...messages.priority}
                      values={{ rank: project.rank, count: project.dictionaryCount }}
                    />
                  </Text>
                ) : null}
              </Box>
              {canManage ? (
                <Button
                  type="button"
                  variant="quiet"
                  size="icon-xs"
                  aria-label={intl.formatMessage(messages.remove, { name: project.name })}
                  disabled={removing}
                  onClick={() => setConfirming(project)}
                  className="size-7"
                >
                  <XIcon weight="bold" />
                </Button>
              ) : null}
            </Box>
          ))}
        </List>
      ) : (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.empty} />
        </Text>
      )}

      {showPriority ? (
        <Text lineHeight="loose" size="xsmall" tone="subtle">
          <FormattedMessage {...messages.priorityHelp} />
        </Text>
      ) : null}

      {canManage ? (
        <AssignProjectPicker
          organizationSlug={organizationSlug}
          assignable={assignable}
          workspaceHasProjects={workspaceHasProjects}
          assigning={assigning}
          onAssign={onAssign}
        />
      ) : null}

      {children}

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) setConfirming(null);
        }}
        title={<FormattedMessage {...messages.confirmTitle} values={{ name: confirming?.name }} />}
        description={
          <FormattedMessage
            {...messages.confirmDescription}
            values={{ project: confirming?.name, count: wordCount, dictionary: dictionaryName }}
          />
        }
        cancelLabel={<FormattedMessage {...messages.cancel} />}
        confirmLabel={<FormattedMessage {...messages.confirm} />}
        destructive
        pending={removing}
        onConfirm={() => {
          if (!confirming) return;
          void onRemove(confirming.id).then(() => setConfirming(null));
        }}
      />
    </aside>
  );
}

function AssignProjectPicker({
  organizationSlug,
  assignable,
  workspaceHasProjects,
  assigning,
  onAssign,
}: {
  organizationSlug: string;
  assignable: readonly DictionaryAssignableProject[];
  workspaceHasProjects: boolean;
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
        {assignable.length === 0 ? (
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
              <FormattedMessage {...messages.noOtherProjects} />
            </Text>
            <Text size="xsmall" tone="subtle">
              <FormattedMessage
                {...(workspaceHasProjects ? messages.noOtherProjectsHelp : messages.noProjectsHelp)}
              />
            </Text>
            <OrgNavLink
              href={`/org/${organizationSlug}/projects`}
              className="mt-1 text-sm font-semibold text-primary hover:underline"
            >
              <FormattedMessage {...messages.createProject} />
            </OrgNavLink>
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
                      className="gap-2.5"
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
