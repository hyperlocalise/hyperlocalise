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
"use client";

import { createContext, type ReactNode, useContext, useState } from "react";
import { createPortal } from "react-dom";

import { useIsPhone } from "@/components/ui/use-is-phone";
import { cn } from "@/lib/primitives/cn";

/** The bar's element, `null` until it is on the page. `undefined` outside `PageActionsArea`. */
const PageActionsBarContext = createContext<HTMLElement | null | undefined>(undefined);

const IsInertContext = createContext(false);

/** Keeps the buttons of a page that can't be used yet out of reach, also in the bar of a phone. */
export function InertPageActions({ children }: { children: ReactNode }) {
  return <IsInertContext value={true}>{children}</IsInertContext>;
}

/**
 * For a part of a page that stays mounted while it is hidden, such as a section of settings. Its
 * buttons leave the bar of a phone meanwhile, which `hidden` on the part itself can't do.
 */
export function PageActionsWhileShown({
  shown,
  children,
}: {
  shown: boolean;
  children: ReactNode;
}) {
  const bar = useContext(PageActionsBarContext);
  return <PageActionsBarContext value={shown ? bar : undefined}>{children}</PageActionsBarContext>;
}

/** Gives the page inside it a bar at the bottom of a phone, which `PageActions` fills. */
export function PageActionsArea({ children }: { children: ReactNode }) {
  const [bar, setBar] = useState<HTMLElement | null>(null);
  return (
    <PageActionsBarContext value={bar}>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {children}
        {/* A bar for selected rows or for unsaved changes takes its place. */}
        <div
          ref={setBar}
          data-slot="page-actions-bar"
          className="shrink-0 border-t border-border bg-background px-4 py-2.5 sm:hidden not-has-data-main-action:hidden [:has([data-slot=selection-bar],[data-slot=save-bar])~&]:hidden"
        />
      </div>
    </PageActionsBarContext>
  );
}

/**
 * What people can do with the whole page. The main button goes last. On a computer the buttons sit
 * where you put them. On a phone they move to a bar at the bottom, so that the list starts higher
 * and the main button stays under the thumb.
 */
export function PageActions({ children }: { children: ReactNode }) {
  const bar = useContext(PageActionsBarContext);
  const isPhone = useIsPhone();
  const isInert = useContext(IsInertContext);
  if (isPhone && bar) {
    return createPortal(
      <div
        data-slot="page-actions"
        data-main-action
        inert={isInert}
        className="flex flex-wrap items-center gap-2 *:h-11 *:min-w-11 *:max-w-full *:justify-center *:w-auto *:rounded-lg *:text-sm *:last:grow empty:hidden"
      >
        {children}
      </div>,
      bar,
    );
  }
  return (
    <div
      data-slot="page-actions"
      // Without a bar the buttons stay on a phone too, and the line they are in makes room.
      data-no-bar={bar === undefined || undefined}
      className={cn(
        "flex max-w-full flex-wrap items-center gap-2 empty:hidden",
        // On the server nobody knows the width yet, so don't show them here first.
        bar !== undefined && "max-sm:hidden",
      )}
    >
      {children}
    </div>
  );
}
