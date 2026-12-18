// @vitest-environment happy-dom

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
import { afterEach, describe, expect, it } from "vite-plus/test";

import { isCommentInputFocused } from "./content-editor-editor-hotkeys";

describe("isCommentInputFocused", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("is true in the plain comment box, which carries the mark itself", () => {
    document.body.innerHTML = '<textarea data-cat-comment-input="true"></textarea>';
    document.querySelector("textarea")!.focus();
    expect(isCommentInputFocused()).toBe(true);
  });

  it("is true in the mention composer's editor, inside the marked wrapper", () => {
    document.body.innerHTML =
      '<div data-cat-comment-input="true"><div contenteditable="true" tabindex="0"></div></div>';
    document.querySelector<HTMLElement>("[contenteditable]")!.focus();
    expect(isCommentInputFocused()).toBe(true);
  });

  it("is false in the translation box", () => {
    document.body.innerHTML = '<textarea aria-label="Target translation"></textarea>';
    document.querySelector("textarea")!.focus();
    expect(isCommentInputFocused()).toBe(false);
  });
});
