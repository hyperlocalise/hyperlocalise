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
import { usePathname } from "next/navigation";
import { useEffect, useState, ViewTransition, type ReactNode } from "react";

import { parseContentEditorRoute } from "./navigation-config";

/**
 * Fades from one page to the next, while the header, rail and footer around it stay as they are.
 *
 * Wrap the element that scrolls, not what is in it: the browser draws a moving element without the
 * edges of its scroll area, so a long page would cover the header and footer.
 *
 * Only a new address fades. Filters, tabs in the query string and refreshed data change at once, and
 * so does the content editor, which people open and leave all day.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [settledPathname, setSettledPathname] = useState(pathname);
  const fades =
    pathname !== settledPathname &&
    !parseContentEditorRoute(pathname) &&
    !parseContentEditorRoute(settledPathname);

  // React reads the class while it commits the new page. Later changes to that page must not fade.
  useEffect(() => setSettledPathname(pathname), [pathname]);

  return (
    <ViewTransition default="none" update={fades ? "page-fade" : "none"}>
      {children}
    </ViewTransition>
  );
}

/** How long a page may load before its skeletons show. Most pages are ready by then. */
const SKELETON_DELAY_MS = 200;

/**
 * Whether a page was opened just now. Its skeletons stay hidden meanwhile (`globals.css`), so that a
 * page that is ready soon does not flash grey. Its title, buttons and frame show at once.
 */
export function useIsJustOpened() {
  const pathname = usePathname();
  const [settledPathname, setSettledPathname] = useState(pathname);
  useEffect(() => {
    const timer = setTimeout(() => setSettledPathname(pathname), SKELETON_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pathname]);
  return pathname !== settledPathname;
}

/** Fades a loading skeleton out over the page that replaces it, which can be used at once. */
export function SkeletonTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition default="none" exit="skeleton-fade">
      {children}
    </ViewTransition>
  );
}
