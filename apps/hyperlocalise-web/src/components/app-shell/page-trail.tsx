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
import { useLayoutEffect, useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

import { returnToPlace } from "./return-to-place";
import { useAppShellStore } from "./store/app-shell-store-context";

const STORAGE_KEY = "hyperlocalise.app-shell.trail";

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Whether the browser reopened this page itself, by a reload or its own back button. */
function isReopened() {
  const [entry] = performance.getEntriesByType?.("navigation") ?? [];
  const type = (entry as PerformanceNavigationTiming | undefined)?.type;
  return type === "reload" || type === "back_forward";
}

function referrerPath() {
  const referrer = URL.parse(document.referrer);
  return referrer?.origin === window.location.origin ? referrer.pathname : undefined;
}

/**
 * Keeps the trail of this tab in step with the address, and puts people back where they were on a
 * page when they return to it. The page's scroll area carries `data-page-scroll`.
 */
export function PageTrail({ userId }: { userId: string }) {
  const { trail } = useAppShellStore();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const storageKey = `${STORAGE_KEY}:${userId}`;
  const isFirstRef = useRef(true);
  const poppedToRef = useRef<string | null>(null);
  const stopReturningRef = useRef<(() => void) | null>(null);

  // In the same commit as the new page: a later effect would save the new page's scroll as the old
  // one's, and the header would show the old way back for a moment.
  useLayoutEffect(() => {
    let isHistoryMove = poppedToRef.current === pathname;
    poppedToRef.current = null;
    if (isFirstRef.current) {
      isFirstRef.current = false;
      const saved = storage()?.getItem(storageKey);
      isHistoryMove = isReopened();
      if (saved) trail.restore(saved, isHistoryMove ? undefined : referrerPath());
    }

    const place = trail.arrive(pathname, search, isHistoryMove);
    // Null as well for a new filter on the open page, which must not stop a return.
    if (place) {
      stopReturningRef.current?.();
      stopReturningRef.current = returnToPlace(place, () => {
        stopReturningRef.current = null;
      });
    }
  }, [pathname, search, storageKey, trail]);

  useEffect(() => {
    const onPopState = () => {
      poppedToRef.current = window.location.pathname;
    };
    const onScroll = ({ target }: Event) => {
      if (stopReturningRef.current) return;
      if (target instanceof HTMLElement && target.hasAttribute("data-page-scroll")) {
        trail.setScrollTop(target.scrollTop);
      }
    };
    const save = () => {
      try {
        storage()?.setItem(storageKey, trail.serialize());
      } catch {
        // Storage is full or closed. The trail still works until the page is reloaded.
      }
    };
    window.addEventListener("popstate", onPopState);
    window.addEventListener("pagehide", save);
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => {
      save();
      stopReturningRef.current?.();
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("pagehide", save);
      document.removeEventListener("scroll", onScroll, { capture: true });
    };
  }, [storageKey, trail]);

  return null;
}
