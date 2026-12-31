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
import {
  DictionariesIcon,
  GlossariesIcon,
  GuidelineIcon,
  TranslationMemoriesIcon,
} from "@/components/ui/app-icons";
import type { ReactNode } from "react";

import {
  PROJECT_ICON_TILE_CLASS,
  ProjectIconTile,
  projectIconSwatchStyle,
} from "./project-icon-tile";
import { RowName } from "@/components/ui/row-name";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useTableRowSize } from "@/components/ui/use-table-layout";
import { cn } from "@/lib/primitives/cn";
import { defaultProjectIcon, type ProjectIcon } from "./project-icon";

const RESOURCE_IDENTITY_ICONS = {
  glossary: GlossariesIcon,
  memory: TranslationMemoriesIcon,
  guideline: GuidelineIcon,
  dictionary: DictionariesIcon,
} as const;

/** The icon tile, name and description of a glossary, memory, guideline or dictionary in a list. */
export function ResourceIdentity({
  id,
  kind,
  icon,
  name,
  description,
  mark,
}: {
  id: string;
  kind: keyof typeof RESOURCE_IDENTITY_ICONS;
  /** Its own icon, for a kind that has one to pick. Without it, the icon of its kind. */
  icon?: ProjectIcon;
  name: ReactNode;
  /** One line, below the name or beside it. */
  description?: ReactNode;
  /** Beside the name, such as "Added". */
  mark?: ReactNode;
}) {
  const ResourceIcon = RESOURCE_IDENTITY_ICONS[kind];
  const { color } = defaultProjectIcon(id);

  const isCompact = useTableRowSize() === "compact";

  return (
    <RowName
      leading={
        icon ? (
          <ProjectIconTile icon={icon} size={isCompact ? "row" : "sm"} />
        ) : (
          <span
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg",
              isCompact && "sm:size-5 sm:rounded-md",
              PROJECT_ICON_TILE_CLASS,
            )}
            style={projectIconSwatchStyle(color)}
            aria-hidden
          >
            <ResourceIcon className={cn("size-4", isCompact && "sm:size-3")} />
          </span>
        )
      }
      name={name}
      mark={mark}
      detail={
        description ? (
          <Tooltip whenTruncated>
            <TooltipTrigger render={<Text tagName="p" size="xsmall" tone="subtle" lineClamp={1} />}>
              {description}
            </TooltipTrigger>
            <TooltipContent>{description}</TooltipContent>
          </Tooltip>
        ) : null
      }
    />
  );
}
