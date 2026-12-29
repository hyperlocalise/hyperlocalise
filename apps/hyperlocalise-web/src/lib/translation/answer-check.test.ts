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
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";

import { findAnswerProblem, hashStringKey } from "./answer-check";

/** The Go services run the same cases, so both sides reject the same answers. */
const cases = JSON.parse(
  readFileSync(
    new URL("../../../../../internal/i18n/answercheck/testdata/cases.json", import.meta.url),
    "utf8",
  ),
) as Array<{
  name: string;
  locale: string;
  source: string;
  text: string;
  terms?: string[];
  reason: string | null;
}>;

describe("findAnswerProblem", () => {
  it.each(cases)("$name", ({ locale, source, text, terms, reason }) => {
    const problem = findAnswerProblem({ locale, source, text, allowedTerms: terms });
    expect(problem?.reason ?? null).toBe(reason);
  });

  it("accepts a writing system the customer's instructions use", () => {
    const answer = { locale: "fr-FR", source: "Load", text: "Charger 加载" };
    expect(findAnswerProblem(answer)?.correction).toContain("Han characters");
    expect(findAnswerProblem({ ...answer, instructions: "Always add 加载." })).toBeNull();
  });
});

it("hashes keys as the Go services do", () => {
  expect(hashStringKey("Hello there")).toBe("4e47826698bb4630");
});
