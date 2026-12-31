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
import { useSyncExternalStore, type ReactNode } from "react";

import { Box } from "@/components/ui/layout/box";
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsPhone } from "@/components/ui/use-is-phone";

// Tailwind's `lg` starts at 1024px.
const ROOM = "(min-width: 64rem)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(ROOM);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Whether a panel fits beside the page, from `lg` up. True on the server. */
export function useRoomBeside() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(ROOM).matches,
    () => true,
  );
}

type SidePanelSheetProps = {
  /** Names the panel, and is its title. */
  label: string;
  open: boolean;
  onClose: () => void;
  /** The content has a title and a close button of its own, and scrolls by itself. */
  ownHeader?: boolean;
  children: ReactNode;
};

/** The panel where there is no room beside the page: from the side, or from the bottom on a phone. */
export function SidePanelSheet({
  label,
  open,
  onClose,
  ownHeader = false,
  children,
}: SidePanelSheetProps) {
  const isPhone = useIsPhone();
  return (
    <Sheet
      open={open}
      side={isPhone ? "bottom" : "end"}
      onOpenChange={(next) => (next ? undefined : onClose())}
    >
      <SheetContent size="md" showCloseButton={!ownHeader}>
        {ownHeader ? (
          <>
            <SheetTitle visuallyHidden>{label}</SheetTitle>
            {children}
          </>
        ) : (
          <>
            <SheetHeader>
              <SheetTitle>{label}</SheetTitle>
            </SheetHeader>
            <SheetBody>{children}</SheetBody>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

/**
 * More about what is on the page, or one record of a list. It is beside the page on a computer. With
 * less room it slides over the page, so it never lands under a list, where nobody finds it. To write
 * or work in it on a phone, open it as a page of its own instead.
 */
export function SidePanel({
  layout = "column",
  glides = false,
  id,
  ...sheet
}: SidePanelSheetProps & {
  id?: string;
  /** `column` is as high as the page, behind a line. `card` has a frame and stays in view. */
  layout?: "column" | "card";
  /** Slides in beside the page, when a pointer opened it. */
  glides?: boolean;
}) {
  const room = useRoomBeside();
  if (!room) return <SidePanelSheet {...sheet} />;
  if (!sheet.open) return null;
  return (
    <Box
      tagName="aside"
      id={id}
      aria-label={sheet.label}
      entrance={glides ? "slide" : undefined}
      display="flex"
      flexDirection="column"
      minWidth="0"
      minHeight="0"
      {...(layout === "card"
        ? {
            position: "sticky",
            overflow: "hidden",
            borderRadius: "panel",
            border: "standard",
            background: "surface",
          }
        : { border: "start" })}
    >
      {sheet.children}
    </Box>
  );
}
