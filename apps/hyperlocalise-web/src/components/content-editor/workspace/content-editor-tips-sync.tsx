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
import { observer } from "mobx-react-lite";
import { useEffect, useRef } from "react";

import { useOptionalUserPreferences } from "@/components/user-preferences/user-preferences-provider";

import { useContentEditorWorkspace } from "./content-editor-workspace-context";

/** What the account accepts as a tip id: the editor's own slugs, such as `nudge:grid+qa`. */
const ACCOUNT_TIP_ID = /^[a-z0-9_:+.-]{1,64}$/;

/**
 * Keeps the editor's tips seen in step with the account, so a tip shown in one browser
 * doesn't show again in another. Tips the account has count as seen here; tips seen here
 * (this visit, or saved in this browser before) are added to the account. Outside the
 * preferences provider (Storybook, tests) tips stay in this browser.
 */
export const ContentEditorTipsSync = observer(function ContentEditorTipsSync() {
  const guidance = useContentEditorWorkspace().guidance;
  const preferences = useOptionalUserPreferences();
  const ready = Boolean(preferences && !preferences.isLoading && !preferences.isError);
  const accountTips = ready ? preferences!.preferences.editorTipsSeen : null;
  const update = ready ? preferences!.update : undefined;
  // Read here so a tip seen during the visit re-runs the effect below.
  const sessionSeen = guidance.sessionSeenTips;
  // Each tip is sent once a visit: a failed save rolls back and mustn't retry in a loop.
  const sent = useRef(new Set<string>());

  useEffect(() => {
    if (accountTips) {
      guidance.syncSeen(accountTips);
    }
  }, [accountTips, guidance]);

  useEffect(() => {
    if (!accountTips || !update) {
      return;
    }
    const known = new Set(accountTips);
    const missing = guidance
      .listSeenTips()
      .filter((tip) => !known.has(tip) && !sent.current.has(tip) && ACCOUNT_TIP_ID.test(tip));
    if (missing.length === 0) {
      return;
    }
    for (const tip of missing) sent.current.add(tip);
    // The provider shows a toast and rolls back when the save fails.
    void update({ editorTipsSeen: [...accountTips, ...missing] }).catch(() => undefined);
  }, [accountTips, guidance, sessionSeen, update]);

  return null;
});
