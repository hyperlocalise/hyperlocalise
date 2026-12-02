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

export const CANVA_OAUTH_CONSENT_WINDOW_NAME = "hyperlocalise-canva-oauth-consent";
export const CANVA_OAUTH_CONSENT_POPUP_PARAM = "popup";

export function openCenteredOAuthWindow(
  url: string,
  windowName: string,
  width: number,
  height: number,
): Window | null {
  const left = Math.round(window.screenX + (window.outerWidth - width) / 2);
  const top = Math.round(window.screenY + (window.outerHeight - height) / 2);
  const popup = window.open(
    url,
    windowName,
    `popup=yes,width=${width},height=${height},left=${left},top=${top},screenX=${left},screenY=${top},scrollbars=yes,resizable=yes`,
  );
  if (!popup) {
    return null;
  }
  try {
    popup.moveTo(left, top);
  } catch {
    // Cross-origin pages can reject moveTo; left/top are already in the feature string.
  }
  return popup;
}
