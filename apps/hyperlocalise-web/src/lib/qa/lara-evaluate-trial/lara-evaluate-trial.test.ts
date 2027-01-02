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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { startLaraServer } from "@/lib/providers/lara/lara-server.fixture";
import { LaraError } from "@/lib/providers/lara/lara-error";

import { LaraJudgeClient } from "./lara-judge-client";
import {
  candidateId,
  nameCandidates,
  qaPasses,
  readReviewSheet,
  reviewSheet,
  type Trial,
} from "./trial";
import { rankingQuality, trialReport, wilson } from "./trial-report";
import { TRIAL_SOURCES } from "./trial-sources";
import {
  evaluateTrial,
  scoreTrial,
  SpendingLimitError,
  translateTrial,
  type EvaluateEntry,
} from "./trial-steps";

type EvaluateBody = {
  source: string;
  translations: Record<string, { translation: string }>;
  adapt_to?: string[];
  glossaries?: string[];
};

function trialOf(count: number): Trial {
  return {
    sourceLocale: "en-US",
    locales: ["fr-FR"],
    llmModel: "openai/test",
    translateEur: 0,
    items: Array.from({ length: count }, (_, index) => ({
      id: `fr-FR/s${index}`,
      targetLocale: "fr-FR",
      source: "x".repeat(1_000),
      candidates: [
        { name: "A", text: `bon ${index}`, engines: ["lara" as const] },
        { name: "B", text: `mauvais, "${index}"`, engines: ["llm" as const, "planted" as const] },
      ],
    })),
  };
}

let server: Awaited<ReturnType<typeof startLaraServer>>;
let calls: Array<{ url: URL; body: EvaluateBody }>;

beforeEach(async () => {
  server = await startLaraServer();
  calls = [];
  server.answerPath = (url, body) => {
    if (url.pathname === "/v2/detect/quality-estimation") {
      return (body as { translation: string[] }).translation.map((text) => ({
        score: text.length / 100,
      }));
    }
    if (url.pathname !== "/v2/evaluate") return undefined;
    calls.push({ url, body: body as EvaluateBody });
    return evaluation(body as EvaluateBody);
  };
});
afterEach(() => server.close());

function evaluation({ translations }: EvaluateBody) {
  return {
    results: [
      {
        id: "1",
        status: "completed",
        explanation: "why",
        translations: Object.fromEntries(
          Object.entries(translations).map(([name, value]) => [
            name,
            { ...value, verdict: name === "A" ? "PASS" : "UNKNOWN" },
          ]),
        ),
      },
    ],
  };
}

const client = () => new LaraJudgeClient(server.options);

function evaluate(options: Partial<Parameters<typeof evaluateTrial>[0]> = {}) {
  const recorded: EvaluateEntry[] = [];
  const run = evaluateTrial({
    client: client(),
    trial: trialOf(3),
    effort: "low",
    maxEur: 1,
    previous: [],
    record: async (entry) => void recorded.push(entry),
    ...options,
  });
  return { run, recorded };
}

describe("LaraJudgeClient", () => {
  const request = { text: "Hello", source: "en-US", target: "fr-FR" };

  it("asks for the effort, with memories and glossaries off", async () => {
    await expect(
      client().evaluate({ ...request, translations: { A: "Salut", B: "Bon" }, effort: "medium" }),
    ).resolves.toEqual({ verdicts: { A: "PASS", B: "UNKNOWN" }, explanation: "why" });
    expect(calls[0]!.url.search).toBe("?reasoning_effort=medium");
    expect(calls[0]!.body).toEqual({
      source: "Hello",
      source_language: "en-US",
      target_language: "fr-FR",
      translations: { A: { translation: "Salut" }, B: { translation: "Bon" } },
      adapt_to: [],
      glossaries: [],
    });
  });

  it("tells a text Lara could not judge from a FAIL, and an incomplete answer from both", async () => {
    server.answerPath = () => ({ results: [{ id: "1", status: "fail" }] });
    const ask = () =>
      client().evaluate({ ...request, translations: { A: "Salut" }, effort: "low" });
    await expect(ask()).resolves.toBeNull();
    server.answerPath = () => evaluation({ source: "Hello", translations: {} });
    await expect(ask()).rejects.toMatchObject({ code: "mt_upstream_error" });
  });
});

describe("translateTrial", () => {
  const input = () => ({
    client: client(),
    sourceLocale: "en-US",
    sources: [{ id: "s1", text: "Hello" }],
    locales: ["fr-FR", "de-DE"],
    maxEur: 1,
    llmModel: "openai/test",
    translateWithLlm: vi.fn(async (text: string, locale: string) => `${text} llm ${locale}`),
    plantMistake: vi.fn(async (_source: string, translation: string) => `not ${translation}`),
  });

  it("keeps one entry for engines that agree, and plants a mistake in the LLM's", async () => {
    const { trial, missing } = await translateTrial(input());
    expect(missing).toEqual([]);
    expect(trial.items.map(({ id }) => id)).toEqual(["fr-FR/s1", "de-DE/s1"]);
    // The stand-in answers Lara and Lara Think alike.
    expect(trial.items[0]!.candidates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ text: "Hello [fr-FR]", engines: ["lara", "lara-think-low"] }),
        expect.objectContaining({ text: "Hello llm fr-FR", engines: ["llm"] }),
        expect.objectContaining({ text: "not Hello llm fr-FR", engines: ["planted"] }),
      ]),
    );
  });

  it("reports one engine's failed text, and stops when an engine gave nothing at all", async () => {
    const once = input();
    once.translateWithLlm.mockRejectedValueOnce(new LaraError("mt_timeout", "slow"));
    const { missing } = await translateTrial(once);
    expect(missing).toEqual([{ itemId: "fr-FR/s1", engine: "llm", code: "mt_timeout" }]);

    const never = input();
    never.translateWithLlm.mockRejectedValue(new LaraError("mt_timeout", "slow"));
    await expect(translateTrial(never)).rejects.toThrow("llm gave no translation at all");
  });

  it("sends nothing over the spending limit", async () => {
    await expect(translateTrial({ ...input(), maxEur: 0.0001 })).rejects.toThrow(
      SpendingLimitError,
    );
    expect(server.requests).toHaveLength(0);
  });
});

describe("evaluateTrial", () => {
  it("judges each text once and goes on where an earlier run stopped", async () => {
    const first = evaluate();
    await expect(first.run).resolves.toEqual({ completed: 3, failed: 0 });
    expect(first.recorded[0]).toMatchObject({ status: "completed", eur: 0.1, effort: "low" });

    const again = evaluate({ previous: first.recorded.slice(0, 2) });
    await expect(again.run).resolves.toEqual({ completed: 1, failed: 0 });
    expect(calls).toHaveLength(4);
  });

  it("counts earlier requests against the limit, failed ones too", async () => {
    const failed: EvaluateEntry = {
      itemId: "fr-FR/s0",
      effort: "low",
      eur: 0.8,
      seconds: 1,
      status: "failed",
      code: "mt_timeout",
    };
    await expect(evaluate({ previous: [failed] }).run).rejects.toThrow(SpendingLimitError);
    expect(calls).toHaveLength(0);
  });

  it("stops after a first request that failed, without repeating it", async () => {
    let requests = 0;
    server.answerPath = () => {
      requests += 1;
      return { unexpected: true };
    };
    const { run, recorded } = evaluate();
    await expect(run).rejects.toThrow("no other was sent");
    expect(requests).toBe(1);
    expect(recorded).toMatchObject([{ status: "failed", code: "mt_upstream_error" }]);
  });

  it("says what to check when Lara refuses the account", async () => {
    server.refuseKey = true;
    const judge = client();
    judge.languages = async () => ["en-US", "fr-FR"];
    const { run, recorded } = evaluate({ client: judge });
    await expect(run).rejects.toThrow("plan includes Lara Think");
    expect(recorded).toEqual([]);
  });
});

it("keeps each quality score with its own translation", async () => {
  const trial = trialOf(1);
  await expect(scoreTrial({ client: client(), trial })).resolves.toEqual({
    "fr-FR/s0/A": 0.05,
    "fr-FR/s0/B": 0.12,
  });
});

describe("review sheet", () => {
  const fill = (sheet: string, verdicts: string[]) =>
    verdicts.reduce((text, verdict) => text.replace(',"",""\n', `,"${verdict}","ok"\n`), sheet);

  it("hides the engines and reads the verdicts back", () => {
    const trial = trialOf(2);
    const sheet = reviewSheet(trial, "fr-FR");
    expect(sheet).not.toMatch(/lara|llm|planted/);
    expect(readReviewSheet(fill(sheet, ["pass", "FAIL"]), trial)).toEqual(
      new Map([
        ["fr-FR/s0/A", true],
        ["fr-FR/s0/B", false],
      ]),
    );
  });

  it("refuses a verdict or a translation it can't trust", () => {
    const trial = trialOf(1);
    const sheet = reviewSheet(trial, "fr-FR");
    expect(() => readReviewSheet(fill(sheet, ["maybe"]), trial)).toThrow("not PASS or FAIL");
    expect(() => readReviewSheet(sheet.replace("bon 0", "bien 0"), trial)).toThrow("was changed");
    expect(() => readReviewSheet(sheet.replaceAll('","', ";"), trial)).toThrow("not a translation");
  });

  it("orders translations by their text, not by engine", () => {
    const firsts = Array.from({ length: 40 }, (_, index) =>
      nameCandidates(`fr-FR/s${index}`, { lara: "un", llm: "deux" })[0]!.engines.join(),
    );
    expect(new Set(firsts)).toEqual(new Set(["lara", "llm"]));
  });
});

it("fails a translation in our QA for a low score or a serious error", () => {
  const error = { text: "", spanStart: null, spanEnd: null, subcategory: null, explanation: "" };
  const at = (score: number, severity?: "minor" | "major") => ({
    score,
    reason: "",
    errors: severity ? [{ ...error, dimension: "accuracy" as const, severity }] : [],
  });
  expect(qaPasses(at(70, "minor"), 70)).toBe(true);
  expect(qaPasses(at(69), 70)).toBe(false);
  expect(qaPasses(at(90, "major"), 70)).toBe(false);
});

describe("report", () => {
  it("counts UNKNOWN apart and compares judges on what both decided", () => {
    const trial = trialOf(2);
    const [a0, b0, a1, b1] = trial.items.flatMap((item) =>
      item.candidates.map((candidate) => candidateId(item, candidate)),
    ) as [string, string, string, string];
    const human = new Map([
      [a0, true],
      [b0, false],
      [a1, true],
      [b1, false],
    ]);
    const text = trialReport({
      trial,
      human,
      judges: [
        {
          name: "Evaluate",
          cost: "€1.00",
          time: "5 s",
          verdicts: new Map<string, boolean | null>([
            [a0, true],
            [b0, false],
            [a1, true],
            [b1, null],
          ]),
        },
        {
          name: "Ours",
          cost: "$0.01",
          time: "1 s",
          verdicts: new Map([
            [a0, false],
            [b0, false],
            [a1, true],
            [b1, true],
          ]),
        },
      ],
      scores: [],
      notes: [],
    });
    expect(text).toContain(
      "| Evaluate | 4 of 4 | 25.0% | 100.0% (44–100) | 1.00 | 100.0% | 0.0% | €1.00 | 5 s |",
    );
    expect(text).toContain("| Ours | 4 of 4 | 0.0% | 50.0% (15–85) | 0.00 | 50.0% | 50.0% |");
    expect(text).toContain("On the 3 translations every judge decided");
    expect(text).toContain("| Ours | 66.7% |");
    expect(text).toContain("| Ours | 50.0% against 100.0% (-50.0) | n/a |");
  });

  it("ranks scores without a threshold and gives an interval for small sets", () => {
    const human = new Map([
      ["a", true],
      ["b", true],
      ["c", false],
    ]);
    const scores = new Map([
      ["a", 0.9],
      ["b", 0.4],
      ["c", 0.4],
    ]);
    expect(rankingQuality(human, scores)).toBe(0.75);
    expect(rankingQuality(new Map([["a", true]]), scores)).toBeNull();
    const [low, high] = wilson(90, 100)!;
    expect(low).toBeCloseTo(0.826, 2);
    expect(high).toBeCloseTo(0.945, 2);
  });
});

it("has 30 source texts with their own ids", () => {
  expect(new Set(TRIAL_SOURCES.map(({ id }) => id)).size).toBe(30);
});
