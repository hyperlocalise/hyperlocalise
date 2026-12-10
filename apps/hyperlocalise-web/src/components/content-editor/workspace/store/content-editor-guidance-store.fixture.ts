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
import {
  CONTENT_EDITOR_TIPS,
  createContentEditorTipStorage,
} from "./content-editor-guidance-store";

/**
 * Marks the first-run card (and so the tour after it) as seen in this browser, for tests
 * and stories about the workspace behind them.
 */
export function markContentEditorFirstRunSeen() {
  const storage = createContentEditorTipStorage();
  storage.markSeen(CONTENT_EDITOR_TIPS.firstRun);
  storage.markSeen(CONTENT_EDITOR_TIPS.tour);
}
