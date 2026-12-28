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
import { isComposing } from "@ui-sdk/core";
import { matchesShortcut } from "@ui-sdk/core/shortcuts";

import { getCatShortcutHotkey } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";

const COMMANDS = ["insertNextTag", "insertAllTags", "removeAllTags"] as const;

export type TagCommand = (typeof COMMANDS)[number];

/** The command a key press stands for, if any. */
export function tagCommandOf(event: KeyboardEvent): TagCommand | null {
  if (isComposing(event)) return null;
  return (
    COMMANDS.find((command) =>
      matchesShortcut(event, getCatShortcutHotkey(command).replaceAll(",", "")),
    ) ?? null
  );
}
