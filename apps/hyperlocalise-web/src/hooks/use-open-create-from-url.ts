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
import { useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent } from "react";

const CREATE_PARAM = "create";

/** A link to a list page that opens its create dialog. The page calls `useOpenCreateFromUrl`. */
export function buildCreateHref(pageHref: string) {
  return `${pageHref}?${CREATE_PARAM}=1`;
}

/**
 * Opens a page's create dialog when the address asks for it, also while the page is already open.
 * `ready` is false while the dialog cannot open yet, such as before its choices load.
 */
export function useOpenCreateFromUrl(openCreate: () => void, { ready = true } = {}) {
  const isRequested = useSearchParams()?.get(CREATE_PARAM) === "1";
  const open = useEffectEvent(openCreate);

  useEffect(() => {
    if (!isRequested || !ready) return;
    // Taken out of the address, so a reload or Back does not open the dialog again.
    const url = new URL(window.location.href);
    url.searchParams.delete(CREATE_PARAM);
    window.history.replaceState(null, "", url.toString());
    open();
  }, [isRequested, ready]);
}
