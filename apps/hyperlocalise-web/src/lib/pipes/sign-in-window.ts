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
const WINDOW_WIDTH = 520;
const WINDOW_HEIGHT = 720;
const CLOSED_POLL_MS = 500;

/** go-svc returns the sign-in window to Integrations with the provider in this parameter. */
const CALLBACK_PARAM = "pipesCallback";

/**
 * Opens an empty window for a provider's sign-in page, or returns null when the browser blocks it.
 * Call it directly in the click handler: after a request, the browser counts it as a pop-up.
 */
export function openPipesSignInWindow(provider: string): Window | null {
  const left = Math.round(window.screenX + (window.outerWidth - WINDOW_WIDTH) / 2);
  const top = Math.round(window.screenY + (window.outerHeight - WINDOW_HEIGHT) / 2);
  return window.open(
    "about:blank",
    `hyperlocalise-${provider}-oauth`,
    `popup=yes,width=${WINDOW_WIDTH},height=${WINDOW_HEIGHT},left=${left},top=${top},scrollbars=yes,resizable=yes`,
  );
}

/** Waits until the person finishes signing in, or closes the window themselves. */
export async function waitForSignInWindowToClose(signInWindow: Window) {
  while (!signInWindow.closed) {
    await new Promise((resolve) => setTimeout(resolve, CLOSED_POLL_MS));
  }
}

/** Closes this window if it is a sign-in window that the provider has sent back to the app. */
export function closeReturnedSignInWindow(provider: string) {
  const returned = new URLSearchParams(window.location.search).get(CALLBACK_PARAM) === provider;
  if (returned && window.opener) window.close();
}
