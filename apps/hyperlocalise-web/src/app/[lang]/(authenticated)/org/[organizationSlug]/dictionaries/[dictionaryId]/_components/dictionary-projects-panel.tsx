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
import { useState, type ReactNode } from "react";
import { CaretDownIcon, FolderSimpleIcon, PlusCircleIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { ProjectIconTile } from "@/components/project-icon/project-icon-tile";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Title, TypographyP } from "@/components/ui/typography";
import { resolveProjectIcon } from "@/lib/projects/project-icon";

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
      <div className="grid gap-1">
        <Title tagName="h2" typographyRole="section-title" tone="content">
          <FormattedMessage {...messages.title} />
        </Title>
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.help} />
        </TypographyP>
      </div>

      {loading ? (
        <div className="grid divide-y divide-border rounded-lg border border-border">
          {[0, 1].map((index) => (
            <div key={index} className="flex items-center gap-2 px-3 py-2.5">
              <Skeleton shape="tile" size={5} />
              <Skeleton height={3.5} width={28} />
            </div>
          ))}
        </div>
      ) : projects.length > 0 ? (
        <ul className="grid divide-y divide-border rounded-lg border border-border">
          {projects.map((project) => (
            <li key={project.id} className="flex min-w-0 items-center gap-2 px-3 py-2 text-sm">
              <ProjectIconTile icon={resolveProjectIcon(project.icon, project.id)} size="xs" />
              <span className="grid min-w-0 flex-1">
                <OrgNavLink
                  href={`/org/${organizationSlug}/projects/${project.id}`}
                  className="font-medium wrap-break-word text-foreground hover:underline"
                >
                  {project.name}
                </OrgNavLink>
                {showPriority && project.rank && project.dictionaryCount ? (
                  <span className="text-xs text-muted-foreground">
                    <FormattedMessage
                      {...messages.priority}
                      values={{ rank: project.rank, count: project.dictionaryCount }}
                    />
                  </span>
                ) : null}
              </span>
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
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">
          <FormattedMessage {...messages.empty} />
        </p>
      )}

      {showPriority ? (
        <p className="text-xs leading-5 text-muted-foreground">
          <FormattedMessage {...messages.priorityHelp} />
        </p>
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

      <AlertDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open && !removing) setConfirming(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...messages.confirmTitle} values={{ name: confirming?.name }} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage
                {...messages.confirmDescription}
                values={{ project: confirming?.name, count: wordCount, dictionary: dictionaryName }}
              />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removing}>
              <FormattedMessage {...messages.cancel} />
            </AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={removing}
              onClick={() => {
                if (!confirming) return;
                void onRemove(confirming.id).then(() => setConfirming(null));
              }}
            >
              {removing ? <Spinner data-icon="inline-start" /> : null}
              <FormattedMessage {...messages.confirm} />
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
          <div className="grid justify-items-center gap-1 px-4 py-6 text-center">
            <FolderSimpleIcon aria-hidden className="mb-1 size-5 text-muted-foreground" />
            <p className="text-sm font-semibold">
              <FormattedMessage {...messages.noOtherProjects} />
            </p>
            <p className="text-xs text-muted-foreground">
              <FormattedMessage
                {...(workspaceHasProjects ? messages.noOtherProjectsHelp : messages.noProjectsHelp)}
              />
            </p>
            <OrgNavLink
              href={`/org/${organizationSlug}/projects`}
              className="mt-1 text-sm font-semibold text-primary hover:underline"
            >
              <FormattedMessage {...messages.createProject} />
            </OrgNavLink>
          </div>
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
                      <span className="min-w-0 flex-1 truncate font-medium">{project.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {intl.formatMessage(messages.localeCount, { count: project.localeCount })}
                      </span>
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
