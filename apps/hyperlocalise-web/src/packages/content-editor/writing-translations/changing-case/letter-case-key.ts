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

import { CONTENT_EDITOR_SHORTCUTS } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";

const KEYS = CONTENT_EDITOR_SHORTCUTS.switchLetterCase.hotkey.replaceAll(",", "");

export function isLetterCaseKey(event: KeyboardEvent) {
  return !isComposing(event) && matchesShortcut(event, KEYS);
}
