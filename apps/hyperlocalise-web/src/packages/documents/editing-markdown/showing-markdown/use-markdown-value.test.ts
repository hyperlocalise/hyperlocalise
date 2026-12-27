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
// @vitest-environment happy-dom

import { renderHook } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vite-plus/test";

import { markdownBaseExtensions } from "./markdown-extensions";
import { useMarkdownValue } from "./use-markdown-value";

function createEditor() {
  return new Editor({
    element: document.createElement("div"),
    extensions: markdownBaseExtensions,
    content: "First",
    contentType: "markdown",
  });
}

describe("useMarkdownValue", () => {
  it("shows the app's text", () => {
    const editor = createEditor();
    renderHook(() => useMarkdownValue(editor, "Second"));
    expect(editor.getMarkdown()).toBe("Second");
    editor.destroy();
  });

  it("leaves an editor alone that is gone, as when a hidden panel shows again", () => {
    const editor = createEditor();
    editor.destroy();
    expect(() => renderHook(() => useMarkdownValue(editor, "Second"))).not.toThrow();
  });
});
