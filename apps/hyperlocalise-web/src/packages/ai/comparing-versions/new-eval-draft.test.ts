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
  emptyVersion,
  expectedCalls,
  isSameVersion,
  newEvalFrom,
  versionProblems,
  type EvalDraft,
} from "./new-eval-draft";
import { testSet } from "./comparing-versions.fixture";

const luna = emptyVersion("openai/gpt-6-luna");
const draft: EvalDraft = {
  projectId: "project_1",
  testSetId: null,
  targetLocale: "de-DE",
  size: "100",
  baseline: luna,
  candidate: { ...luna, exampleCount: "3" },
};
const names = { testSet: "Set", version: () => "Generated" };

describe("a new eval", () => {
  it("is missing something without a project or a language", () => {
    expect(newEvalFrom({ ...draft, projectId: null }, names)).toBeNull();
    expect(newEvalFrom({ ...draft, targetLocale: null }, names)).toBeNull();
    expect(
      newEvalFrom({ ...draft, targetLocale: null, testSetId: "set_1" }, names)?.testSet,
    ).toEqual({ id: "set_1" });
  });

  it("uses a typed name, and a prompt only while people write their own", () => {
    const candidate = { ...luna, name: " Mine ", basePrompt: " Be brief. " };
    expect(newEvalFrom({ ...draft, candidate }, names)?.candidate).toMatchObject({
      name: "Mine",
      basePrompt: null,
    });
    expect(
      newEvalFrom({ ...draft, candidate: { ...candidate, hasOwnPrompt: true } }, names)?.candidate,
    ).toMatchObject({ basePrompt: "Be brief." });
    expect(newEvalFrom(draft, names)?.baseline).toMatchObject({ name: "Generated" });
  });

  it("knows how many calls to expect", () => {
    expect(expectedCalls(draft, [testSet])).toBe(400);
    expect(expectedCalls({ ...draft, testSetId: testSet.id }, [testSet])).toBe(1200);
  });
});

describe("versions", () => {
  it("are the same when only the name differs", () => {
    expect(isSameVersion(luna, { ...luna, name: "Other" })).toBe(true);
    expect(isSameVersion(luna, { ...luna, exampleCount: "3" })).toBe(false);
    expect(isSameVersion({ ...luna, savedId: "a" }, { ...luna, savedId: "a" })).toBe(true);
    expect(isSameVersion({ ...luna, savedId: "a" }, luna)).toBe(false);
  });

  it("need a prompt when people write their own, and short texts", () => {
    expect([...versionProblems({ ...luna, hasOwnPrompt: true })]).toEqual(["noPrompt"]);
    expect([...versionProblems({ ...luna, name: "x".repeat(121) })]).toEqual(["nameTooLong"]);
    expect(versionProblems({ ...luna, savedId: "a", name: "x".repeat(121) }).size).toBe(0);
  });
});
