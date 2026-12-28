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
import { aiChecksSpelling } from "@/packages/qa/setting-checks/qa-policy";
import { describe, expect, it, vi } from "vite-plus/test";

import type { QeAnnotatedError } from "@/packages/qa/setting-checks/mqm";

import {
  buildGrammarPrompt,
  findGrammarMistakes,
  grammarCheckVersion,
  grammarMistakes,
  isGrammarCheckable,
  planGrammarBatches,
  repeatsGrammar,
  repeatsSpelling,
  type GrammarGenerate,
} from "./grammar-check";
import { type GrammarMistake } from "./grammar-mistake";

const segment = (id: string, targetText: string, targetLocale = "de-DE") => ({
  id,
  targetLocale,
  sourceText: `Source ${id}`,
  targetText,
});

const reported = (
  text: string,
  suggestion: string,
  explanation = "Wrong article.",
  kind: "grammar" | "spelling" = "grammar",
) => ({
  kind,
  text,
  suggestion,
  explanation,
});

const german = (targetText: string) => ({ targetText, targetLocale: "de-DE" });

function mistake(targetText: string, text: string, suggestion: string): GrammarMistake {
  return grammarMistakes(german(targetText), [reported(text, suggestion)])[0]!;
}

describe("isGrammarCheckable", () => {
  it.each([
    ["Speichern", false],
    ["{name}: Speichern", false],
    ["12 %", false],
    ["Das Haus", true],
    ["設定を保存しました", true],
    ["บันทึกการตั้งค่าแล้ว", true],
  ])("%s: %s", (targetText, expected) => {
    expect(isGrammarCheckable({ sourceText: "Save it", targetText })).toBe(expected);
  });

  it("leaves out untranslated and very long strings", () => {
    expect(isGrammarCheckable({ sourceText: "Save it", targetText: "Save it " })).toBe(false);
    expect(isGrammarCheckable({ sourceText: "Go", targetText: "Das Haus ".repeat(500) })).toBe(
      false,
    );
  });
});

describe("planGrammarBatches", () => {
  it("shares a call between languages, up to 50 strings", () => {
    const segments = Array.from({ length: 60 }, (_, index) =>
      segment(String(index), "Das Haus", index % 2 ? "fr-FR" : "de-DE"),
    );
    expect(planGrammarBatches(segments).map((batch) => batch.length)).toEqual([50, 10]);
  });

  it("starts another call when the strings are long", () => {
    const long = "Das Haus ".repeat(400);
    const segments = Array.from({ length: 5 }, (_, index) => segment(String(index), long));
    expect(planGrammarBatches(segments).map((batch) => batch.length)).toEqual([3, 2]);
  });
});

describe("grammarMistakes", () => {
  it("finds the words and keeps the fix", () => {
    expect(
      grammarMistakes(german("Ich sehe der Hund."), [reported("der Hund", "den Hund")]),
    ).toEqual([
      {
        text: "der Hund",
        spanStart: 9,
        spanEnd: 17,
        suggestion: "den Hund",
        explanation: "Wrong article.",
      },
    ]);
  });

  it("takes in the words before a match that is also part of an earlier word", () => {
    const text = "Wieder sehe ich der Hund.";
    const [found] = grammarMistakes(german(text), [reported("der", "den")]);
    expect(found).toMatchObject({ text: "ich der", suggestion: "ich den" });
    expect(text.slice(found!.spanStart, found!.spanEnd)).toBe("ich der");
    expect(text.indexOf(found!.text)).toBe(found!.spanStart);
  });

  it.each([
    ["words the translation does not have", "die Katze", "der Katze"],
    ["words that are there twice", "der", "den"],
    ["part of a word", "Hun", "Hund"],
    ["a fix that changes nothing but case or outer punctuation", "der Hund", "Der Hund."],
    ["a fix that is empty", "der Hund", " "],
    ["a fix that loses a placeholder", "und {name}", "und"],
  ])("leaves out %s", (_name, text, suggestion) => {
    expect(
      grammarMistakes(german("Ich sehe der Hund und {name} der Katzen"), [
        reported(text, suggestion),
      ]),
    ).toEqual([]);
  });

  it("keeps an apostrophe that changes the word", () => {
    expect(mistake("Its a new file", "Its", "It's")).toMatchObject({ suggestion: "It's" });
  });

  it("reports overlapping words once", () => {
    const found = grammarMistakes(german("Ich sehe der Hund."), [
      reported("der Hund", "den Hund"),
      reported("sehe der", "sehe den"),
    ]);
    expect(found).toHaveLength(1);
  });
});

describe("spelling in Chinese and Japanese", () => {
  const wrongCharacter = reported("帐号", "账号", "Wrong character.", "spelling");

  it("keeps a wrong character inside a sentence without spaces", () => {
    const targetText = "请登录您的帐号以继续";
    expect(grammarMistakes({ targetText, targetLocale: "zh-CN" }, [wrongCharacter])).toEqual([
      {
        kind: "spelling",
        text: "帐号",
        spanStart: 5,
        spanEnd: 7,
        suggestion: "账号",
        explanation: "Wrong character.",
      },
    ]);
  });

  it("leaves the spelling of other languages to their dictionaries", () => {
    const typo = reported("Fheler", "Fehler", "Typo.", "spelling");
    expect(grammarMistakes(german("Ein Fheler hier"), [typo])).toEqual([]);
  });

  it.each([
    ["zh-Hans-CN", true],
    ["zh_TW", true],
    ["yue-HK", true],
    ["ja", true],
    ["ko-KR", false],
    ["de-DE", false],
  ])("%s: %s", (locale, expected) => {
    expect(aiChecksSpelling(locale)).toBe(expected);
    // Other languages keep the answers they have.
    expect(grammarCheckVersion(locale)).toBe(expected ? 2 : 1);
  });

  it("asks for wrong characters only when one of these languages is in the call", () => {
    const japanese = segment("a", "設定を保存しました", "ja-JP");
    expect(buildGrammarPrompt("en", [japanese])).toContain("wrong characters");
    expect(buildGrammarPrompt("en", [segment("b", "Das Haus")])).not.toContain("wrong characters");
  });
});

describe("findGrammarMistakes", () => {
  it("matches answers to strings by their short id", async () => {
    const generate = vi.fn<GrammarGenerate>(async ({ onUsage }) => {
      onUsage?.({ inputTokens: 10, outputTokens: 5, totalTokens: 15 });
      return { mistakes: [{ id: 1, ...reported("der Hund", "den Hund") }] };
    });
    const result = await findGrammarMistakes(
      {
        sourceLocale: "en",
        segments: [segment("a", "Das Haus"), segment("b", "Ich sehe der Hund.")],
      },
      { generate },
    );
    expect(result.mistakes.get("a")).toEqual([]);
    expect(result.mistakes.get("b")).toHaveLength(1);
    expect(result.tokenUsage).toMatchObject({ totalTokens: 15 });
  });

  it("tries a failed call again, and leaves its strings out when it fails twice", async () => {
    const generate = vi.fn<GrammarGenerate>().mockRejectedValueOnce(new Error("busy"));
    generate.mockResolvedValueOnce({ mistakes: [] });
    const input = { sourceLocale: "en", segments: [segment("a", "Das Haus")] };
    expect((await findGrammarMistakes(input, { generate })).mistakes.size).toBe(1);

    const down = vi.fn<GrammarGenerate>().mockRejectedValue(new Error("down"));
    expect((await findGrammarMistakes(input, { generate: down })).mistakes.size).toBe(0);
    expect(down).toHaveBeenCalledTimes(2);
  });

  it("does not try again once nobody waits for the answer", async () => {
    const controller = new AbortController();
    const generate = vi.fn<GrammarGenerate>(async () => {
      controller.abort();
      throw new Error("aborted");
    });
    const input = { sourceLocale: "en", segments: [segment("a", "Das Haus")] };
    const result = await findGrammarMistakes(input, { generate, abortSignal: controller.signal });
    expect(result.mistakes.size).toBe(0);
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("sends the strings as data, grouped by language", () => {
    const prompt = buildGrammarPrompt("en-US", [
      segment("a", "Das Haus"),
      segment("b", "La maison", "fr-FR"),
    ]);
    expect(JSON.parse(prompt.slice(prompt.lastIndexOf("\n\n")))).toEqual([
      { language: "de-DE", strings: [{ id: 0, source: "Source a", translation: "Das Haus" }] },
      { language: "fr-FR", strings: [{ id: 1, source: "Source b", translation: "La maison" }] },
    ]);
  });
});

describe("reporting a mistake once", () => {
  it("leaves a word that only the spelling is wrong of to the spelling check", () => {
    const typo = mistake("Ein großer Fheler hier", "großer Fheler", "großer Fehler");
    expect(repeatsSpelling(typo, new Set(["fheler"]))).toBe(true);
    expect(repeatsSpelling(typo, new Set(["anderes"]))).toBe(false);
    // The article is wrong too.
    const both = mistake("Eine großer Fheler hier", "Eine großer Fheler", "Ein großer Fehler");
    expect(repeatsSpelling(both, new Set(["fheler"]))).toBe(false);
  });

  it("matches the quality estimate's grammar error on the same words", () => {
    const found = [mistake("Ich sehe der Hund heute.", "der Hund", "den Hund")];
    const error = (overrides: Partial<QeAnnotatedError>): QeAnnotatedError => ({
      text: "der",
      spanStart: 9,
      spanEnd: 12,
      dimension: "linguistic_conventions",
      subcategory: "grammar",
      severity: "minor",
      explanation: "Wrong case.",
      ...overrides,
    });
    expect(repeatsGrammar(error({}), found)).toBe(true);
    expect(repeatsGrammar(error({ subcategory: null }), found)).toBe(true);
    expect(repeatsGrammar(error({ spanStart: null, spanEnd: null }), found)).toBe(true);
    expect(repeatsGrammar(error({ spanStart: 18, spanEnd: 23 }), found)).toBe(false);
    expect(repeatsGrammar(error({ subcategory: "punctuation" }), found)).toBe(false);
    expect(repeatsGrammar(error({ dimension: "accuracy", subcategory: null }), found)).toBe(false);
    expect(repeatsGrammar(error({}), [])).toBe(false);
    expect(repeatsGrammar(error({ subcategory: "spelling" }), found)).toBe(false);
    const wrongCharacter = [{ ...found[0]!, kind: "spelling" as const }];
    expect(repeatsGrammar(error({ subcategory: "spelling" }), wrongCharacter)).toBe(true);
  });
});
