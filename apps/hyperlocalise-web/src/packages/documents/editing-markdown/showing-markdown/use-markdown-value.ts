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
import { useEffect } from "react";
import type { Editor } from "@tiptap/core";

/** Shows a new `value` from the app, without reporting it as an edit. */
export function useMarkdownValue(editor: Editor | null, value: string) {
  useEffect(() => {
    // In a panel that was hidden and shows again, the old editor is gone and a new one is on its way.
    if (!editor || editor.isDestroyed || editor.getMarkdown() === value) {
      return;
    }

    editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
  }, [editor, value]);
}
