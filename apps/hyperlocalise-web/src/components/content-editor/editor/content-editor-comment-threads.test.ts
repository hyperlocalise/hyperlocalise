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

import type { ContentEditorSegmentComment } from "@/packages/strings/describing-strings/string-types";

import { groupCommentThreads } from "./content-editor-editor-comments-section";

function comment(id: string, parentId: string | null = null): ContentEditorSegmentComment {
  return { id, parentId, type: "comment", status: null, text: id, createdAt: null, locale: "fr" };
}

describe("groupCommentThreads", () => {
  it("puts replies under their root in order", () => {
    const threads = groupCommentThreads([
      comment("a"),
      comment("b"),
      comment("a1", "a"),
      comment("b1", "b"),
      comment("a2", "a"),
    ]);
    expect(
      threads.map((thread) => [thread.root.id, thread.replies.map((reply) => reply.id)]),
    ).toEqual([
      ["a", ["a1", "a2"]],
      ["b", ["b1"]],
    ]);
  });

  it("shows a reply whose root is missing on its own", () => {
    const threads = groupCommentThreads([comment("orphan", "gone")]);
    expect(threads).toHaveLength(1);
    expect(threads[0]?.root.id).toBe("orphan");
  });
});
