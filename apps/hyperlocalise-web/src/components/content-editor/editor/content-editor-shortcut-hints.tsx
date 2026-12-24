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
import type { ComponentProps } from "react";

import { ShortcutHint } from "@/components/ui/shortcuts/shortcut";

import {
  getCatShortcutBinding,
  type ContentEditorShortcutId,
} from "./content-editor-keyboard-shortcuts";

/** Badge pinned to a `relative` parent while ⌘ or Ctrl is held. */
export function ContentEditorShortcutHint({
  shortcut,
  ...props
}: Omit<ComponentProps<typeof ShortcutHint>, "keys"> & { shortcut: ContentEditorShortcutId }) {
  return (
    <ShortcutHint
      keys={getCatShortcutBinding(shortcut)}
      data-content-editor-shortcut-hint={shortcut}
      {...props}
    />
  );
}
