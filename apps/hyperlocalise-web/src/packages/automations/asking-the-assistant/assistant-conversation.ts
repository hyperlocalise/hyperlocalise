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
/** Which page the assistant is on, for the wording. */
export type AssistantMode = "create" | "detail" | "visual_workflow";

/** One thing a call did, in words, or something it left out. */
export type AssistantChange = { text: string; leftOut?: boolean };

/** One call of the assistant's tool, which changes the page. */
export type AssistantCall =
  | { state: "running" }
  | { state: "failed" }
  /** `changes` is null for a call that did not record what it did. */
  | { state: "done"; changes: AssistantChange[] | null };

export type AssistantReplyPart =
  | { kind: "text"; text: string }
  | { kind: "call"; call: AssistantCall };

export type AssistantConversationMessage =
  | {
      id: string;
      from: "person";
      text: string;
      /** What the person changed on the page themselves before sending it, in words. */
      ownEdits: string[];
      /** Why it got no reply, in words. */
      failure?: string;
    }
  | { id: string; from: "assistant"; parts: AssistantReplyPart[] };

/**
 * The parts of a reply that are worth reading, with neighbouring text joined. The text after the
 * last call says what was done. Text before a call announced it, and can promise what the call then
 * refused, so once the reply has text after its last call, the earlier text is left out.
 */
export function readableReplyParts(parts: readonly AssistantReplyPart[]): AssistantReplyPart[] {
  const joined: AssistantReplyPart[] = [];
  for (const part of parts) {
    const last = joined.at(-1);
    if (part.kind === "text" && last?.kind === "text") {
      joined[joined.length - 1] = { kind: "text", text: last.text + part.text };
    } else {
      joined.push(part);
    }
  }
  const lastCall = joined.findLastIndex((part) => part.kind === "call");
  const answered = joined
    .slice(lastCall + 1)
    .some((part) => part.kind === "text" && part.text.trim() !== "");
  return lastCall >= 0 && answered
    ? joined.filter((part, index) => part.kind === "call" || index > lastCall)
    : joined;
}

/** Grows with every streamed word, which the number of parts does not. */
export function replySize(parts: readonly AssistantReplyPart[] | null): number {
  return (parts ?? []).reduce(
    (size, part) => size + (part.kind === "text" ? part.text.length : 1),
    0,
  );
}
