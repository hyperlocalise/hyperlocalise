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
import type { Editor } from "@tiptap/core";

/**
 * Where the slash and mention lists render: the popup around the editor, or the page. An open dialog
 * covers the page and makes it inert, so a list in the page could not be seen or clicked.
 */
export function markdownEditorFloatingHost(editor: Editor): HTMLElement {
  const element = editor.view.dom;
  return (
    element.closest<HTMLElement>('[role="dialog"], [role="alertdialog"]') ??
    element.ownerDocument.body
  );
}
