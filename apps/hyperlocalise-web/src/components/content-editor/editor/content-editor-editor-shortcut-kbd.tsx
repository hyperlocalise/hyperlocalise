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
import { Kbd, KbdGroup, type KbdTone } from "@/components/ui/kbd";

import {
  getCatShortcutKeys,
  type ContentEditorShortcutId,
} from "./content-editor-keyboard-shortcuts";

export function ContentEditorEditorShortcutKbd({
  shortcut,
  isMac,
  tone,
}: {
  shortcut: ContentEditorShortcutId;
  isMac: boolean;
  tone?: KbdTone;
}) {
  const keys = getCatShortcutKeys(isMac, shortcut);

  return (
    <KbdGroup aria-hidden="true" hideBelow="large">
      {keys.map((key) => (
        <Kbd key={key} tone={tone}>
          {key}
        </Kbd>
      ))}
    </KbdGroup>
  );
}
