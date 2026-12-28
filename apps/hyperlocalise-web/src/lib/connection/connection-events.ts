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
const REQUEST_FAILED = "hyperlocalise:request-failed";
const PAGE_OPENING = "hyperlocalise:page-opening";

function send(event: Event) {
  if (typeof window !== "undefined") window.dispatchEvent(event);
}

/** A request got no answer, or an answer that says our servers are down. */
export function requestFailed() {
  send(new Event(REQUEST_FAILED));
}

export function onRequestFailed(listener: () => void) {
  window.addEventListener(REQUEST_FAILED, listener);
  return () => window.removeEventListener(REQUEST_FAILED, listener);
}

/** The app starts to open another page. `address` can be a path or a whole address. */
export function pageOpening(address: string) {
  send(new CustomEvent(PAGE_OPENING, { detail: address }));
}

export function onPageOpening(listener: (path: string) => void) {
  const handle = (event: Event) => {
    const { pathname } = new URL((event as CustomEvent<string>).detail, window.location.href);
    listener(pathname);
  };
  window.addEventListener(PAGE_OPENING, handle);
  return () => window.removeEventListener(PAGE_OPENING, handle);
}
