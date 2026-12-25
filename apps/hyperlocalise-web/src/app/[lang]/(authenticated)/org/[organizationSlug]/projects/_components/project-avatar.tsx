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
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";
import { resolveProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import { TmsProviderBrandMark } from "@/lib/providers/shared/tms-provider-brand-mark";

import type { ProjectListRow } from "./project-list";

export function ProjectAvatar({
  project,
  className,
  compact = false,
}: {
  project: Pick<ProjectListRow, "id" | "name" | "logoUrl" | "source" | "icon"> & {
    externalProviderKind: string | null;
  };
  className?: string;
  compact?: boolean;
}) {
  const icon = resolveProjectIcon(project.icon, project.id);
  const size = compact ? "xs" : "sm";
  const showProviderMark =
    !compact && project.source === "external_tms" && Boolean(project.externalProviderKind);

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            data-slot="project-avatar"
            className={cn("relative inline-flex shrink-0", className)}
          />
        }
      >
        {project.logoUrl ? (
          <Avatar size={compact ? "xs" : "default"} shape="square">
            <AvatarImage src={project.logoUrl} alt="" referrerPolicy="no-referrer" fit="contain" />
            <AvatarFallback tone="transparent">
              <ProjectIconTile icon={icon} size={size} />
            </AvatarFallback>
          </Avatar>
        ) : (
          <ProjectIconTile icon={icon} size={size} />
        )}
        {showProviderMark ? (
          <span className="absolute -right-1 -bottom-1 rounded-md border border-border bg-background p-0.5 shadow-resting">
            <TmsProviderBrandMark
              providerKind={project.externalProviderKind}
              compact
              colored
              className="size-4 rounded-md border-0 bg-transparent p-0"
            />
          </span>
        ) : null}
      </TooltipTrigger>
      <TooltipContent>{project.name}</TooltipContent>
    </Tooltip>
  );
}
