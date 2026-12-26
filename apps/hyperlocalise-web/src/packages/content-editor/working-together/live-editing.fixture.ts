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
import type { ContentEditorCellNotice } from "./conflicts-store";
import { ContentEditorConflictsStore } from "./conflicts-store";
import type { ContentEditorLiveEditing } from "./live-editing";
import { ContentEditorPresenceStore, presenceFileKey } from "./presence-store";

/** Grace is writing in one string of `guide.md` in German, and Ada has another one open. */
export function liveEditingFixture(notice?: ContentEditorCellNotice): ContentEditorLiveEditing {
  const presence = new ContentEditorPresenceStore();
  presence.setPeers(presenceFileKey("guide.md", "de"), "de", [
    { userId: "grace", userName: "Grace Hopper", keyId: "title", editing: true },
    { userId: "ada", userName: "Ada Lovelace", keyId: "intro", editing: false },
  ]);
  const conflicts = new ContentEditorConflictsStore();
  conflicts.setDrafts({
    isDirty: () => true,
    subscribe: () => () => undefined,
    unsavedText: () => "Willkommen zurück",
  });
  if (notice) conflicts.show(notice);
  return {
    presence,
    edits: { conflicts, isKeptHere: () => false },
    focusString: () => undefined,
    leaveString: () => undefined,
    keepMine: () => Promise.resolve(true),
    takeTheirs: () => undefined,
    keepOverSource: () => Promise.resolve(true),
    showLocales: () => undefined,
  };
}
