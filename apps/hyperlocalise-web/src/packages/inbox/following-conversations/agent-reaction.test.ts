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
import type { UIMessage } from "ai";
import { describe, expect, it } from "vite-plus/test";

import { agentReaction, isReactionOnly } from "./agent-reaction";

type Parts = UIMessage["parts"];

const job = (output: unknown, targetLocales = ["fr-FR", "de-DE"]) =>
  ({
    type: "tool-createTranslationJob",
    toolCallId: `job-${targetLocales.join()}`,
    state: "output-available",
    input: { targetLocales },
    output,
  }) as Parts[number];
const react = (emoji: string) =>
  ({
    type: "tool-react",
    toolCallId: "react",
    state: "output-available",
    input: { emoji },
    output: {},
  }) as Parts[number];
const status = { type: "data-status", data: { message: "Thinking…" } } as Parts[number];
const text = (value: string) => ({ type: "text", text: value }) as Parts[number];
const done = { isAnswering: false };
const answering = { isAnswering: true };

describe("agentReaction", () => {
  it("shows the eyes from the server's first sign until the reply starts", () => {
    expect(agentReaction([], answering)).toBeNull();
    expect(agentReaction([status], answering)).toEqual({ emoji: "👀" });
    expect(agentReaction([status, text("On")], answering)).toBeNull();
    expect(agentReaction([status], done)).toBeNull();
  });

  it("shows the languages of every job that was created", () => {
    const parts = [job({ success: true }), job({ success: true }, ["de-DE", "ja-JP"])];
    expect(agentReaction(parts, done)).toEqual({ locales: ["fr-FR", "de-DE", "ja-JP"] });
  });

  it("leaves out languages that were not taken on", () => {
    expect(agentReaction([job({ success: false, error: "No project" })], done)).toBeNull();
    const translated = {
      ...job({ translations: [], failures: [{ locale: "de-DE", reason: "No" }] }),
      type: "tool-translate_string",
    } as Parts[number];
    expect(agentReaction([translated], done)).toEqual({ locales: ["fr-FR"] });
  });

  it("shows only the emoji the agent may use", () => {
    expect(agentReaction([react("❤️")], done)).toEqual({ emoji: "❤️" });
    expect(agentReaction([react("👍")], done)).toBeNull();
  });
});

describe("isReactionOnly", () => {
  it("is true only when there is nothing else to read", () => {
    expect(isReactionOnly([status, react("❤️"), text("")])).toBe(true);
    expect(isReactionOnly([react("🎉"), text("Congratulations!")])).toBe(false);
    expect(isReactionOnly([react("👍")])).toBe(false);
    expect(isReactionOnly([text("Hello")])).toBe(false);
    expect(isReactionOnly(null)).toBe(false);
  });
});
