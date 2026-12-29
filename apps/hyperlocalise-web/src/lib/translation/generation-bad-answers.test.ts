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
import { APICallError } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { warn } = vi.hoisted(() => {
  process.env.DATABASE_URL ??= "postgres://test:test@localhost:5432/hyperlocalise_test";
  return { warn: vi.fn() };
});
vi.mock("@/lib/log", () => ({
  createLogger: () => ({ warn, info: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

import { hashStringKey } from "./answer-check";
import type { StringTranslationGeneratorInput } from "./domain";
import {
  ContentEditorRecommendationEngine,
  createStringTranslationGenerator,
  StringTranslationOutputError,
} from "./generation";
import { classifyModelFailure } from "./model-failure";

const STRAY = "Charger 加载";

/** A model that gives these answers in turn: the text it writes, or an error. */
function modelAnswering(...answers: Array<object | string | Error>) {
  const prompts: string[] = [];
  const model = new MockLanguageModelV3({
    doGenerate: async ({ prompt }) => {
      const answer = answers[prompts.length];
      prompts.push(JSON.stringify(prompt.filter(({ role }) => role === "user")));
      if (answer instanceof Error) throw answer;
      const text = typeof answer === "string" ? answer : JSON.stringify(answer);
      return {
        content: text ? [{ type: "text", text }] : [],
        finishReason: { unified: "stop", raw: "stop" },
        response: { modelId: "vendor/dated" },
        usage: {
          inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 5, text: 5, reasoning: undefined },
        },
        warnings: [],
      };
    },
  });
  return { model, prompts };
}

const answer = (texts: Record<string, string>) => ({
  translations: Object.entries(texts).map(([locale, text]) => ({ locale, text })),
});

function translate(
  model: MockLanguageModelV3,
  targetLocales = ["fr-FR", "de-DE"],
  input: Partial<StringTranslationGeneratorInput> = {},
) {
  return createStringTranslationGenerator({
    model,
    modelId: "vendor/m",
    credentialSource: "gateway",
  })({
    projectName: "Docs",
    projectTranslationContext: "",
    jobInput: { sourceText: "Load", sourceLocale: "en-US", targetLocales },
    origin: { flow: "contentful", key: "Hello there", projectId: "p1" },
    ...input,
  });
}

beforeEach(() => warn.mockReset());

describe("StringTranslationEngine", () => {
  it("asks again only for the language with a bad answer", async () => {
    const { model, prompts } = modelAnswering(
      answer({ "fr-FR": STRAY, "de-DE": "Laden" }),
      "",
      answer({ "fr-FR": "Charger" }),
    );
    await expect(translate(model)).resolves.toEqual({
      translations: [
        { locale: "fr-FR", text: "Charger" },
        { locale: "de-DE", text: "Laden" },
      ],
      tokenUsage: expect.objectContaining({ totalTokens: 45, modelId: "vendor/m" }),
    });
    expect(prompts[0]).not.toContain("could not be used");
    expect(prompts[1]).toContain("Target locales: fr-FR\\n");
    expect(prompts[1]).toContain("Han characters");
    expect(prompts[1]).not.toContain("加载");
    expect(prompts[2]).toContain("The answer was empty");
    expect(warn.mock.calls.map(([fields]) => [fields.reason, fields.attempt])).toEqual([
      ["wrong_script", 1],
      ["empty_answer", 2],
    ]);
    expect(warn).toHaveBeenLastCalledWith(
      {
        flow: "contentful",
        reason: "empty_answer",
        answer_source: "model",
        locale: "fr-FR",
        model: "vendor/m",
        response_model: "vendor/dated",
        stop_reason: "stop",
        attempt: 2,
        final: false,
        string_key_hash: hashStringKey("Hello there"),
        organization_id: undefined,
        project_id: "p1",
        job_id: undefined,
      },
      "translation.answer_rejected",
    );
  });

  it("keeps a corrected answer when the first one named the language wrongly", async () => {
    const { model, prompts } = modelAnswering(
      answer({ fr: "Charger" }),
      answer({ "fr-FR": "Charger" }),
    );
    await expect(translate(model, ["fr-FR"])).resolves.toMatchObject({
      translations: [{ locale: "fr-FR", text: "Charger" }],
      tokenUsage: { totalTokens: 30 },
    });
    expect(prompts).toHaveLength(2);
  });

  it("leaves a language untranslated after three bad answers", async () => {
    const { model, prompts } = modelAnswering(
      answer({ "fr-FR": STRAY, "de-DE": "Laden" }),
      answer({ "fr-FR": STRAY }),
      answer({ "fr-FR": STRAY }),
    );
    await expect(translate(model)).resolves.toMatchObject({
      translations: [{ locale: "de-DE", text: "Laden" }],
      failures: [{ locale: "fr-FR", cause: "validation_failed" }],
    });
    expect(prompts).toHaveLength(3);
    expect(warn.mock.calls.map(([fields]) => fields.final)).toEqual([false, false, true]);
  });

  it("throws with the tokens used when no language got a translation", async () => {
    const error = await translate(modelAnswering("", "", "").model, ["fr-FR"]).catch(
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(StringTranslationOutputError);
    expect(error).toMatchObject({
      tokenUsage: { totalTokens: 45 },
      failures: [{ locale: "fr-FR", cause: "empty_answer" }],
    });
    expect(classifyModelFailure(error)).toBe("empty_answer");
  });

  it("keeps what it has when a later call fails", async () => {
    const down = new APICallError({
      message: "down",
      url: "https://gateway.test",
      requestBodyValues: {},
      statusCode: 400,
    });
    const { model } = modelAnswering(answer({ "fr-FR": STRAY, "de-DE": "Laden" }), down);
    await expect(translate(model)).resolves.toMatchObject({
      translations: [{ locale: "de-DE", text: "Laden" }],
      failures: [{ locale: "fr-FR", cause: "model_request_rejected" }],
      tokenUsage: { totalTokens: 15 },
    });
  });

  it("accepts a glossary term in another writing system", async () => {
    const { model } = modelAnswering(answer({ "fr-FR": STRAY }));
    const glossaryTerms = [{ sourceTerm: "Load", targetTerm: "加载", targetLocale: "fr-FR" }];
    await expect(
      translate(model, ["fr-FR"], { contextSnapshot: { glossaryTerms } }),
    ).resolves.toMatchObject({ translations: [{ locale: "fr-FR", text: STRAY }] });
  });
});

describe("ContentEditorRecommendationEngine", () => {
  const recommend = (model: MockLanguageModelV3, onUsage?: (usage: unknown) => void) =>
    new ContentEditorRecommendationEngine(model).recommend(
      {
        organizationId: "o1",
        projectId: "p1",
        sourcePath: "en.json",
        filename: "en.json",
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        key: "load",
        sourceText: "Load",
      },
      {
        projectName: "Docs",
        projectTranslationContext: "",
        glossaryTerms: [],
        translationMemoryMatches: [],
      },
      { onUsage, modelId: "vendor/m" },
    );

  it("asks again for a suggestion that is not a translation", async () => {
    const { model, prompts } = modelAnswering({ suggestion: STRAY, reasoning: "r" }, "", {
      suggestion: "Charger",
      reasoning: "Short.",
    });
    const onUsage = vi.fn();
    await expect(recommend(model, onUsage)).resolves.toEqual({
      aiSuggestion: "Charger",
      aiReasoning: "Short.",
    });
    expect(prompts[1]).toContain("Han characters");
    expect(prompts[2]).toContain("The answer was empty");
    expect(onUsage).toHaveBeenCalledTimes(3);
    expect(warn.mock.calls[1]![0]).toMatchObject({
      flow: "editor_suggestion",
      reason: "empty_answer",
      model: "vendor/m",
      stop_reason: "stop",
      string_key_hash: hashStringKey("load"),
    });
  });

  it("shows no suggestion after three bad ones", async () => {
    const bad = { suggestion: "", reasoning: "r" };
    await expect(recommend(modelAnswering(bad, bad, bad).model)).rejects.toThrow(
      "no usable suggestion",
    );
  });
});
