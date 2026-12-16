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
import type { ReactNode } from "react";

import { Box } from "@/components/ui/layout/box";

export function SettingsPageHeader({
  title,
  description,
  visible = false,
}: {
  title: string;
  description?: string;
  visible?: boolean;
}) {
  if (!visible) {
    return <h1 className="sr-only">{title}</h1>;
  }

  return (
    <header className="flex w-full flex-col items-start gap-2">
      <h1 className="text-[28px] leading-9 font-semibold tracking-[-0.02em] text-foreground">
        {title}
      </h1>
      {description ? (
        <p className="text-[15px] leading-snug text-muted-foreground">{description}</p>
      ) : null}
    </header>
  );
}

export function SettingsPageBody({
  children,
  width = "form",
  "data-testid": testId,
}: {
  children: ReactNode;
  width?: "form" | "wide" | "settings";
  "data-testid"?: string;
}) {
  if (width === "settings") {
    return (
      <div className="w-full max-w-[860px]" data-testid={testId}>
        {children}
      </div>
    );
  }

  return (
    <Box width="full" maxWidth={width} data-testid={testId}>
      {children}
    </Box>
  );
}

export function SettingsLayoutFrame({ nav, children }: { nav: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:flex-row">
      <div className="w-full shrink-0 md:h-full md:w-auto">{nav}</div>
      <Box flexSize="fill" overflow="scrollY">
        <Box paddingTop="4u" paddingBottom="6u" paddingStart="4u" paddingEnd="6u">
          {children}
        </Box>
      </Box>
    </div>
  );
}
