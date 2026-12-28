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
import { useHotkeys } from "@/hooks/use-hotkeys";
import { getCatShortcutHotkey } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { useContentEditorSegmentEditing } from "./split-and-join";

const OUTSIDE_TEXT_OPTIONS = {
  enableOnFormTags: false,
  preventDefault: true,
} as const;

/** Split and join the open segment, outside its text so typing is untouched. */
export function useSplitAndJoinShortcuts(
  segment: ContentEditorSegment | null,
  /** Opens the first of the new strings. */
  onSelectString?: (segmentId: string) => void,
) {
  const segmentEditing = useContentEditorSegmentEditing();
  const enabled = Boolean(segment && segmentEditing?.canEdit(segment) && !segmentEditing.isPending);
  useHotkeys(
    getCatShortcutHotkey("splitSegment"),
    () => {
      if (segment) {
        segmentEditing?.requestSplit(segment, onSelectString);
      }
    },
    { ...OUTSIDE_TEXT_OPTIONS, enabled },
    [segment, segmentEditing, onSelectString],
  );
  useHotkeys(
    getCatShortcutHotkey("joinSegmentWithNext"),
    () => {
      if (segment) {
        segmentEditing?.requestJoinNext(segment, onSelectString);
      }
    },
    { ...OUTSIDE_TEXT_OPTIONS, enabled },
    [segment, segmentEditing, onSelectString],
  );
}
