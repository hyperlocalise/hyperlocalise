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

import { readableReplyParts, replySize, type AssistantReplyPart } from "./assistant-conversation";

const text = (value: string): AssistantReplyPart => ({ kind: "text", text: value });
const call: AssistantReplyPart = { kind: "call", call: { state: "done", changes: [] } };

describe("readableReplyParts", () => {
  it("joins neighbouring text without changing the parts it was given", () => {
    const parts = [text("Let "), text("me"), call];

    expect(readableReplyParts(parts)).toEqual([text("Let me"), call]);
    expect(parts[0]).toEqual(text("Let "));
  });

  it("leaves out text before the last call only once there is text after it", () => {
    expect(readableReplyParts([text("I will name it."), call, text("Named it.")])).toEqual([
      call,
      text("Named it."),
    ]);
    expect(readableReplyParts([text("I will name it."), call, text("  ")])).toHaveLength(3);
  });
});

describe("replySize", () => {
  it("treats growing text in the same part as a larger reply", () => {
    expect(replySize(null)).toBe(0);
    expect(replySize([text("Let me")])).toBeLessThan(replySize([text("Let me set this up.")]));
  });
});
