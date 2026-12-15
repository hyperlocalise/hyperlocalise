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
import { describe, expect, it } from "vite-plus/test";

import {
  contentEditorCommentAuthorInitials,
  contentEditorCommentAuthorTint,
} from "./content-editor-comment-avatar";

describe("comment avatars", () => {
  it("uses up to two initials", () => {
    expect(contentEditorCommentAuthorInitials("Linh Tran")).toBe("LT");
    expect(contentEditorCommentAuthorInitials("sam")).toBe("S");
    expect(contentEditorCommentAuthorInitials("  Ana  María  López ")).toBe("AM");
  });

  it("gives a person the same colour every time and others different ones", () => {
    expect(contentEditorCommentAuthorTint("user-linh")).toBe(
      contentEditorCommentAuthorTint("user-linh"),
    );
    expect(contentEditorCommentAuthorTint("user-linh")).not.toBe(
      contentEditorCommentAuthorTint("user-sam"),
    );
  });
});
