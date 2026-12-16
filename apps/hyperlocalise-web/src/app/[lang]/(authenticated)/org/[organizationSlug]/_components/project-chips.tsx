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
import { CaretDownIcon, PlusIcon, XIcon } from "@phosphor-icons/react";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { ProjectIconTile } from "@/components/project-icon/project-icon-tile";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/primitives/cn";
import { resolveProjectIcon } from "@/lib/projects/project-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type ProjectChip = {
  id: string;
  name: string;
  href?: string | null;
  external?: boolean;
  /** The project's stored icon; null or missing shows the one picked from its ID. */
  icon?: unknown;
};

/**
 * "Used in" row for a glossary or dictionary header: the projects it is
 * assigned to as removable chips, plus an "Assign project" menu.
 */
export function ProjectChips({
  projects,
  assignable,
  loaded,
  canManage,
  assigning,
  removing,
  onAssign,
  onRemove,
  labels,
  layout = "chips",
}: {
  projects: ProjectChip[];
  assignable: ProjectChip[];
  loaded: boolean;
  canManage: boolean;
  assigning?: boolean;
  removing?: boolean;
  onAssign: (projectId: string) => void;
  onRemove: (projectId: string) => void;
  layout?: "chips" | "list";
  labels: {
    usedIn: string;
    empty: string;
    assign: string;
    noAssignable: string;
    remove: (name: string) => string;
  };
}) {
  const isList = layout === "list";

  return (
    <div className={isList ? "grid gap-3" : "flex flex-wrap items-center gap-1.5"}>
      {isList ? null : <span className="me-1 text-xs text-muted-foreground">{labels.usedIn}</span>}
      <div
        className={cn(
          isList && projects.length > 0
            ? "grid divide-y divide-border rounded-lg border border-border"
            : "contents",
        )}
      >
        {projects.map((project) => (
          <span
            key={project.id}
            className={cn(
              "font-medium text-foreground",
              isList
                ? "flex min-w-0 items-center gap-2 px-3 py-2 text-sm"
                : "inline-flex h-7 items-center gap-1 rounded-full border border-border bg-muted/30 ps-2.5 pe-1 text-xs",
            )}
          >
            {isList ? (
              <ProjectIconTile icon={resolveProjectIcon(project.icon, project.id)} size="xs" />
            ) : null}
            <span className={isList ? "min-w-0 flex-1 wrap-break-word" : "contents"}>
              {project.href ? (
                project.external ? (
                  <a
                    href={project.href}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:underline"
                  >
                    {project.name}
                  </a>
                ) : (
                  <OrgNavLink href={project.href} className="hover:underline">
                    {project.name}
                  </OrgNavLink>
                )
              ) : (
                project.name
              )}
            </span>
            {canManage ? (
              <Button
                variant="quiet"
                size="icon-xs"
                aria-label={labels.remove(project.name)}
                disabled={removing}
                onClick={() => onRemove(project.id)}
                className={isList ? "size-7 shrink-0" : "size-5 rounded-full"}
              >
                <XIcon weight="bold" />
              </Button>
            ) : isList ? null : (
              <span className="pe-1.5" />
            )}
          </span>
        ))}
      </div>
      {loaded && projects.length === 0 ? (
        <span className="text-xs text-muted-foreground">{labels.empty}</span>
      ) : null}
      {canManage ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={assigning}
            className={cn(
              "inline-flex w-fit items-center gap-1.5 border border-border hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50",
              isList
                ? "min-h-9 rounded-lg px-3 text-sm font-medium"
                : "h-7 rounded-full border-dashed px-2.5 text-xs text-muted-foreground hover:text-foreground",
            )}
          >
            {assigning ? (
              <Spinner className="size-3" />
            ) : (
              <PlusIcon className="size-3" weight="bold" />
            )}
            {labels.assign}
            {isList ? <CaretDownIcon aria-hidden className="size-3.5" /> : null}
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {assignable.length > 0 ? (
              assignable.map((project) => (
                <DropdownMenuItem key={project.id} onClick={() => onAssign(project.id)}>
                  {isList ? (
                    <ProjectIconTile
                      icon={resolveProjectIcon(project.icon, project.id)}
                      size="xs"
                    />
                  ) : null}
                  {project.name}
                </DropdownMenuItem>
              ))
            ) : (
              <DropdownMenuItem disabled>{labels.noAssignable}</DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}
