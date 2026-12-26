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
import { CaretDownIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { ComponentProps } from "react";
import { Box } from "@/components/ui/layout/box";
import { TypographyP } from "@/components/ui/typography";

export type TaskProps = ComponentProps<typeof Collapsible>;

export const Task = ({ defaultOpen = true, ...props }: TaskProps) => (
  <Box width="full" paddingBottom="0.5u">
    <Collapsible defaultOpen={defaultOpen} {...props} />
  </Box>
);

export type TaskTriggerProps = ComponentProps<typeof CollapsibleTrigger> & {
  title: string;
};

export const TaskTrigger = ({ children, title, ...props }: TaskTriggerProps) => (
  <CollapsibleTrigger variant="text" width="full" {...props}>
    {children ?? (
      <>
        <MagnifyingGlassIcon className="size-4" />
        <TypographyP size="small">{title}</TypographyP>
        <CaretDownIcon className="size-4 transition-transform group-aria-expanded:rotate-180" />
      </>
    )}
  </CollapsibleTrigger>
);

export type TaskContentProps = ComponentProps<typeof CollapsibleContent>;

export const TaskContent = ({ children, ...props }: TaskContentProps) => (
  <CollapsibleContent paddingTop="1u" {...props}>
    <div className="border-muted border-s-2 ps-4 text-sm text-foreground">{children}</div>
  </CollapsibleContent>
);
