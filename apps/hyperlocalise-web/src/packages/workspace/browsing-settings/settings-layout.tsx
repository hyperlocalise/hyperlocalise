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

/** The `main` element of a settings page. */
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
      <main className="w-full max-w-[860px]" data-testid={testId}>
        {children}
      </main>
    );
  }

  return (
    <Box tagName="main" width="full" maxWidth={width} data-testid={testId}>
      {children}
    </Box>
  );
}

export function SettingsLayoutFrame({ nav, children }: { nav: ReactNode; children: ReactNode }) {
  return (
    <Box display="flex" flexSize="fill" overflow="hidden" collapseBelow="medium">
      <div className="w-full shrink-0 md:h-full md:w-auto">{nav}</div>
      {/* The app shell brings people back to where they were in it. */}
      <Box flexSize="fill" overflow="scrollY" data-page-scroll="">
        <Box paddingTop="4u" paddingBottom="6u" paddingStart="4u" paddingEnd="6u">
          {children}
        </Box>
      </Box>
    </Box>
  );
}
