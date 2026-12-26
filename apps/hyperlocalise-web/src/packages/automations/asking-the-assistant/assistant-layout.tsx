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
import { useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";

import { askingTheAssistantMessages as messages } from "./asking-the-assistant.messages";

/** Below this much room the form would be too narrow beside the panel, so the panel is a sheet. */
const FORM_SIDE_BY_SIDE_MIN_WIDTH_PX = 960;

/**
 * The assistant attached to the right edge of the row it is placed in, at full height while it
 * is open. Where the row has less room than `minRowWidth`, the panel is a sheet from the right
 * edge instead. Renders nothing where the assistant is not offered.
 */
export function AssistantSidePanel({
  minRowWidth,
  open,
  panel,
  onOpenChange,
}: {
  minRowWidth: number;
  open: boolean;
  /** Left out where the assistant is not offered. */
  panel?: ReactNode;
  onOpenChange: (open: boolean) => void;
}) {
  const intl = useIntl();
  // Always in the row, so the row can be measured whether or not the panel is shown.
  const markerRef = useRef<HTMLSpanElement>(null);
  // Decided from the room the row really has, which the sidebar changes, not from the window.
  const [roomBeside, setRoomBeside] = useState(true);

  useLayoutEffect(() => {
    const row = markerRef.current?.parentElement;
    if (!row) {
      return;
    }
    // A width of nothing means no layout has happened, as in a test; the default stands.
    const measure = () => {
      if (row.clientWidth > 0) {
        setRoomBeside(row.clientWidth >= minRowWidth);
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [minRowWidth]);

  const inSheet = !roomBeside;
  return (
    <>
      <span ref={markerRef} hidden />
      {panel && open && !inSheet ? (
        <aside className="w-[380px] max-w-full shrink-0 border-s border-border">{panel}</aside>
      ) : null}
      {panel && inSheet ? (
        <Sheet open={open} onOpenChange={onOpenChange}>
          {/* The panel has its own close button. */}
          <SheetContent showCloseButton={false} size="md">
            <SheetTitle visuallyHidden>{intl.formatMessage(messages.title)}</SheetTitle>
            <Box display="flex" flexDirection="column" flexSize="grow" minHeight="0" padding="1u">
              <Box
                display="flex"
                flexSize="grow"
                minHeight="0"
                borderRadius="panel"
                overflow="hidden"
              >
                {panel}
              </Box>
            </Box>
          </SheetContent>
        </Sheet>
      ) : null}
    </>
  );
}

/**
 * Lays an automation page out as two panes: the form, which scrolls by itself, and the assistant
 * attached to the right edge at full height while it is open. Where the page has no room for
 * both, the panel is a sheet from the right edge. It goes in a
 * `PageShell layout="panes"`.
 */
export function AssistantLayout({
  children,
  ...sidePanel
}: {
  children: ReactNode;
} & Omit<ComponentProps<typeof AssistantSidePanel>, "minRowWidth">) {
  return (
    <Box display="flex" minHeight="0" flexSize="grow">
      <Box
        minWidth="0"
        flexSize="grow"
        overflow="scrollY"
        paddingX={{ base: "2u", small: "3u", large: "4u" }}
        paddingY="2u"
      >
        <Box display="flex" maxWidth="wide" flexDirection="column" spacing="2u">
          {children}
        </Box>
      </Box>
      <AssistantSidePanel minRowWidth={FORM_SIDE_BY_SIDE_MIN_WIDTH_PX} {...sidePanel} />
    </Box>
  );
}
