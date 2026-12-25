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
import type { ComponentProps, ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { Box } from "@/components/ui/layout/box";
import { SelectTrigger } from "@/components/ui/select";
import { Text } from "@/components/ui/typography";

/** The words between the controls of a trigger. */
export function Prose({ children }: { children: ReactNode }) {
  return (
    <Text tagName="span" size="small" tone="content">
      {children}
    </Text>
  );
}

/** A select styled like the other inline controls, caret included. */
export function PillSelectTrigger({ children, ...props }: ComponentProps<typeof SelectTrigger>) {
  return (
    <SelectTrigger size="sm" showIcon={false} {...props}>
      {children}
      <CaretDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
    </SelectTrigger>
  );
}

/** A row under the trigger line, connected to it. */
export function TriggerDetailRow({ children }: { children: ReactNode }) {
  return (
    <Box display="flex" alignY="start" spacing="1u" paddingStart="1.5u">
      <span
        aria-hidden
        className="mt-0.5 h-4 w-3 shrink-0 rounded-es-md border-b border-s border-border"
      />
      <Box display="flex" minWidth="0" flexSize="grow" flexWrap="wrap" alignY="center" spacing="1u">
        {children}
      </Box>
    </Box>
  );
}
