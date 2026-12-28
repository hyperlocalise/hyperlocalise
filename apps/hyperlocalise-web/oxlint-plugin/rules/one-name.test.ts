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

import { lint } from "../test/lint.ts";

const RULE = "one-name";
const text = (message: string) =>
  `export const messages = defineMessages({ a: { defaultMessage: ${JSON.stringify(message)} } });`;
const QUERIES = "src/packages/queries/answering-queries/a.messages.ts";

describe("hyperlocalise/one-name", () => {
  it("reports words that were replaced", () => {
    expect(lint(RULE, text("Ask a question"))).toHaveLength(1);
    expect(lint(RULE, text("Open Editor"))).toHaveLength(1);
    expect(lint(RULE, text("Upgrade your plan to add more seats"))).toHaveLength(1);
    expect(lint(RULE, text("Loading issue…"), undefined, QUERIES)).toHaveLength(1);
  });

  it("allows the right names", () => {
    expect(lint(RULE, text("New query"))).toEqual([]);
    expect(lint(RULE, text("Open editor"))).toEqual([]);
    expect(lint(RULE, text("Change plan"))).toEqual([]);
  });

  it("reports locale and segment, except where they mean something else", () => {
    expect(lint(RULE, text("Target locales"))).toHaveLength(1);
    expect(lint(RULE, text("{count, plural, one {# segment} other {# segments}}"))).toHaveLength(1);
    expect(lint(RULE, text("Add {locale} to {locales, plural, other {#}}"))).toEqual([]);
    expect(lint(RULE, text("Such as locales/en"))).toEqual([]);
    expect(lint(RULE, text("Loops locales"), undefined, "loops-push-ui.messages.ts")).toEqual([]);
  });

  it("allows issues that are not queries", () => {
    expect(lint(RULE, text("3 QA issues"))).toEqual([]);
    expect(lint(RULE, text("Create a Linear issue"), undefined, QUERIES)).toEqual([]);
    expect(lint(RULE, text("{issue} is a duplicate"), undefined, QUERIES)).toEqual([]);
  });

  it.each([
    "Search memories",
    "Edit TM segment",
    "3 findings",
    "AI recommendations",
    "Waiting for review",
    "Not translated",
    "Succeeded",
    "Invite a teammate",
    "Leave organization",
    "Set a deadline",
    "Confirm exact matches",
    "Ingest",
    "Pick a language",
    "Enable merging",
    "Log out",
  ])("reports %s", (message) => {
    expect(lint(RULE, text(message))).toHaveLength(1);
  });

  it.each([
    "Search translation memories",
    "Delete {memory}?",
    "Finding context…",
    "3 to review",
    "Pull translations",
    "This turns on the check",
    "{enabled, select, true {On} other {Off}}",
  ])("allows %s", (message) => {
    expect(lint(RULE, text(message))).toEqual([]);
  });
});
