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
  earlierPrompts,
  EMPTY_PROMPT,
  expectedCalls,
  isSameVersion,
  languagesOf,
  modelsOf,
  newEvalFrom,
  promptFrom,
  promptProblems,
  sharedModelInUse,
  type EvalDraft,
} from "./new-eval-draft";
import { baselineVersion, candidateVersion, testSet } from "./comparing-versions.fixture";

const LUNA = "openai/gpt-6-luna";
const ASTRA = "openai/gpt-6-astra";
const SONNET = "anthropic/claude-sonnet-4.6";
const threeExamples = { ...EMPTY_PROMPT, exampleCount: "3" as const };
const models: EvalDraft = {
  projectId: "project_1",
  testSetId: null,
  targetLocales: ["de-DE"],
  size: "100",
  subject: "models",
  models: { baseline: LUNA, candidate: ASTRA },
  prompts: { baseline: threeExamples, candidate: { ...EMPTY_PROMPT, instructions: "Be brief" } },
};
const prompts: EvalDraft = { ...models, subject: "prompts" };
const names = {
  testSet: (locale: string) => `Set ${locale}`,
  version: ({ model }: { model: string }) => model,
  second: (name: string) => `${name}, new`,
};

describe("a new eval", () => {
  it("starts from the model that translates the language today", () => {
    const start = { baseline: LUNA, candidate: ASTRA };
    expect(modelsOf({}, start, undefined)).toEqual(start);
    expect(modelsOf({}, start, SONNET)).toEqual({ baseline: SONNET, candidate: ASTRA });
    expect(modelsOf({}, start, ASTRA)).toEqual({ baseline: ASTRA, candidate: LUNA });
    // What people picked stays, whatever loads or changes later.
    expect(modelsOf({ baseline: LUNA, candidate: SONNET }, start, ASTRA)).toEqual({
      baseline: LUNA,
      candidate: SONNET,
    });
  });

  it("takes its language from a test set", () => {
    const french = ["fr-FR"];
    expect(languagesOf({ testSetId: testSet.id, targetLocales: french }, [testSet])).toEqual([
      "de-DE",
    ]);
    expect(languagesOf({ testSetId: null, targetLocales: french }, [testSet])).toEqual(french);
    expect(languagesOf({ testSetId: "gone", targetLocales: french }, [testSet])).toEqual([]);
  });

  it("starts from the model in use only when all languages share it", () => {
    const inUse = (locale: string) => (locale === "ja-JP" ? SONNET : LUNA);
    expect(sharedModelInUse(["de-DE", "fr-FR"], inUse)).toBe(LUNA);
    expect(sharedModelInUse(["de-DE", "ja-JP"], inUse)).toBeUndefined();
    expect(sharedModelInUse([], inUse)).toBeUndefined();
  });

  it("has a test set for each language", () => {
    expect(
      newEvalFrom({ ...models, targetLocales: ["de-DE", "fr-FR"] }, names, [])?.testSet,
    ).toEqual({
      id: null,
      projectId: "project_1",
      languages: [
        { targetLocale: "de-DE", name: "Set de-DE" },
        { targetLocale: "fr-FR", name: "Set fr-FR" },
      ],
      size: 100,
    });
  });

  it("is missing something without a project or a language", () => {
    expect(newEvalFrom({ ...models, projectId: null }, names, [])).toBeNull();
    expect(newEvalFrom({ ...models, targetLocales: [] }, names, [])).toBeNull();
    expect(
      newEvalFrom({ ...models, targetLocales: [], testSetId: "set_1" }, names, [])?.testSet,
    ).toEqual({ id: "set_1" });
  });

  it("of models gives both the same prompt", () => {
    const shared = { basePrompt: null, instructions: "", exampleCount: 3 };
    expect(newEvalFrom(models, names, [])).toMatchObject({
      baseline: { id: null, name: LUNA, model: LUNA, ...shared },
      candidate: { id: null, name: ASTRA, model: ASTRA, ...shared },
    });
  });

  it("sends a translation engine no prompt", () => {
    const engine = { ...models, models: { baseline: LUNA, candidate: "deepl/deepl" } };
    expect(newEvalFrom(engine, names, [])).toMatchObject({
      baseline: { exampleCount: 3 },
      candidate: { model: "deepl/deepl", instructions: "", exampleCount: 0 },
    });
  });

  it("of prompts runs both on the same model, under different names", () => {
    expect(newEvalFrom(prompts, names, [])).toMatchObject({
      baseline: { name: LUNA, model: LUNA, instructions: "", exampleCount: 3 },
      candidate: { name: `${LUNA}, new`, model: LUNA, instructions: "Be brief", exampleCount: 0 },
    });
    const long = newEvalFrom(prompts, { ...names, version: () => "x".repeat(200) }, []);
    expect(long?.candidate).toMatchObject({ name: `${"x".repeat(115)}, new` });
  });

  it("uses typed names only for prompts, and never replaces our prompt", () => {
    const mine = { ...EMPTY_PROMPT, name: " Mine " };
    const withPrompt = (draft: EvalDraft, prompt: typeof mine) =>
      newEvalFrom({ ...draft, prompts: { ...draft.prompts, baseline: prompt } }, names, [])
        ?.baseline;
    expect(withPrompt(prompts, mine)).toMatchObject({ name: "Mine", basePrompt: null });
    expect(withPrompt(models, mine)).toMatchObject({ name: LUNA });
  });

  it("uses a version again that exists already", () => {
    const plain = { ...models, prompts: { ...models.prompts, baseline: EMPTY_PROMPT } };
    const named = { ...names, version: () => baselineVersion.name };
    expect(newEvalFrom(plain, named, [baselineVersion])?.baseline).toEqual({
      id: baselineVersion.id,
    });
    expect(newEvalFrom(models, named, [baselineVersion])?.baseline.id).toBeNull();
    expect(newEvalFrom(plain, names, [baselineVersion])?.baseline.id).toBeNull();
  });

  it("knows how many calls to expect", () => {
    expect(expectedCalls(models, [testSet])).toBe(400);
    expect(expectedCalls({ ...models, targetLocales: ["de-DE", "fr-FR"] }, [])).toBe(800);
    expect(expectedCalls({ ...models, testSetId: testSet.id }, [testSet])).toBe(1200);
  });

  it("must change what it compares", () => {
    expect(isSameVersion(models)).toBe(false);
    expect(isSameVersion({ ...models, models: { baseline: LUNA, candidate: LUNA } })).toBe(true);
    expect(isSameVersion(prompts)).toBe(false);
    const renamed = { ...threeExamples, name: "Other" };
    expect(
      isSameVersion({ ...prompts, prompts: { baseline: threeExamples, candidate: renamed } }),
    ).toBe(true);
  });
});

describe("prompts", () => {
  it("need short texts", () => {
    expect([...promptProblems({ ...EMPTY_PROMPT, name: "x".repeat(121) })]).toEqual([
      "nameTooLong",
    ]);
  });

  it("of earlier evals are listed once, without the plain one", () => {
    const again = { ...candidateVersion, id: "again", model: LUNA };
    const replaced = { ...candidateVersion, basePrompt: "Translate." };
    expect(earlierPrompts([baselineVersion, replaced, candidateVersion, again])).toEqual([
      candidateVersion,
    ]);
    expect(promptFrom(candidateVersion)).toEqual({
      exampleCount: "3",
      instructions: "Address the reader informally.",
    });
  });
});
