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
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { useIssueCommentDraft } from "./issue-comment-draft";

type Box = Parameters<typeof useIssueCommentDraft>[0];

const box: Box = { userId: "user_1", issueId: "issue_1", parentId: null };
const open = (changes: Partial<Box> = {}) =>
  renderHook((props: Box) => useIssueCommentDraft(props), { initialProps: { ...box, ...changes } });

function write(text: string) {
  const { result, unmount } = open();
  act(() => result.current.setText(text));
  unmount();
}

describe("the draft of a comment", () => {
  afterEach(() => window.sessionStorage.clear());

  it("comes back in the same box", () => {
    write("Is this the header?");
    const { result } = open();
    expect(result.current.text).toBe("Is this the header?");
    expect(result.current.restored).toBe(1);
  });

  it("stays out of other boxes, queries and accounts", () => {
    write("Is this the header?");
    for (const other of [{ parentId: "comment_1" }, { issueId: "issue_2" }, { userId: "user_2" }]) {
      expect(open(other).result.current.text).toBe("");
    }
  });

  it("is forgotten once the box is empty", () => {
    write("Is this the header?");
    write("");
    expect(open().result.current.text).toBe("");
  });

  it("comes back when the account is known only after the box is shown", () => {
    write("Is this the header?");
    const { result, rerender } = open({ userId: undefined });
    expect(result.current.text).toBe("");
    rerender(box);
    expect(result.current.text).toBe("Is this the header?");
  });
});
