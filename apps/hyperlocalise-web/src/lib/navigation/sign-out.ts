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
import { clearSavedDataForSignOut, hasSavedEdits } from "@/lib/harmonia/saved-rows";

const SIGN_OUT_PATH = "/auth/sign-out";
export const SIGN_OUT_HREF = `${SIGN_OUT_PATH}?returnTo=/`;

/** Whether the browser would ask before leaving, because the page has unsaved work. */
function wouldAskBeforeLeaving() {
  const attempt = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(attempt);
  return attempt.defaultPrevented;
}

/**
 * Drops what this browser saved of the project, then signs out. Live sync ends for good, and edits
 * that were not sent or were refused are deleted, in every file and workspace. So `confirmLeave` asks
 * first when there are any, or when the page has unsaved work. The browser does not ask again.
 */
export async function signOut(confirmLeave: () => boolean) {
  if ((wouldAskBeforeLeaving() || (await hasSavedEdits())) && !confirmLeave()) return;
  await clearSavedDataForSignOut();
  window.addEventListener("beforeunload", (event) => event.stopImmediatePropagation(), {
    capture: true,
  });
  window.location.assign(SIGN_OUT_HREF);
}

/** Signs out if that is where the person, who has already chosen to leave the page, is going. */
export function signOutIfLeadsThere(href: string) {
  if (new URL(href, window.location.href).pathname !== SIGN_OUT_PATH) return false;
  void signOut(() => true);
  return true;
}
