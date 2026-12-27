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
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { TypographyP } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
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
  children,
}: {
  id: string;
  kind: keyof typeof RESOURCE_IDENTITY_ICONS;
  /** Its own icon, for a kind that has one to pick. Without it, the icon of its kind. */
  icon?: ProjectIcon;
  name: ReactNode;
  description?: string | null;
  children?: ReactNode;
}) {
  const ResourceIcon = RESOURCE_IDENTITY_ICONS[kind];
  const { color } = defaultProjectIcon(id);

  return (
    <Row spacing="1u" alignY="center">
      {icon ? (
        <ProjectIconTile icon={icon} />
      ) : (
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-lg",
            PROJECT_ICON_TILE_CLASS,
          )}
          style={projectIconSwatchStyle(color)}
          aria-hidden
        >
          <ResourceIcon className="size-4" />
        </span>
      )}
      <Box minWidth="0">
        <Rows spacing="0">
          <div
            className={cn(
              "truncate font-medium text-foreground [&_a]:underline-offset-2 [&_a:hover]:underline",
              // As tall as a name with a description, so that all rows of a list are the same height.
              !description && !children && "py-2",
            )}
          >
            {name}
          </div>
          {description ? (
            <Tooltip whenTruncated>
              <TooltipTrigger render={<TypographyP size="xsmall" tone="subtle" lineClamp={1} />}>
                {description}
              </TooltipTrigger>
              <TooltipContent>{description}</TooltipContent>
            </Tooltip>
          ) : null}
          {children}
        </Rows>
      </Box>
    </Row>
  );
}
