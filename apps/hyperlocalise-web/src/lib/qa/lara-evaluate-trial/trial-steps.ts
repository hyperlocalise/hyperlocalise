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
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import type { LaraClient } from "@/lib/providers/lara/lara-client";
import type { LaraReasoningEffort } from "@/lib/providers/lara/lara-engines";
import { LaraError } from "@/lib/providers/lara/lara-error";
import { laraLanguageFor } from "@/lib/providers/lara/lara-languages";
import { countRunes } from "@/lib/qa/count-runes";

import type { LaraJudgeClient, LaraVerdict } from "./lara-judge-client";
import {
  candidateId,
  evaluateEur,
  nameCandidates,
  translateEur,
  trialEngines,
  type Trial,
  type TrialEngine,
  type TrialItem,
} from "./trial";

const CONCURRENCY = 4;

export class SpendingLimitError extends Error {
  constructor(neededEur: number, maxEur: number) {
    super(
      `this would bring the trial to €${neededEur.toFixed(2)} at list price, over the limit of €${maxEur.toFixed(2)}`,
    );
    this.name = "SpendingLimitError";
  }
}

function assertWithinLimit(neededEur: number, maxEur: number) {
  if (neededEur > maxEur) throw new SpendingLimitError(neededEur, maxEur);
}

function errorCode(error: unknown) {
  return error instanceof LaraError ? error.code : error instanceof Error ? error.name : "unknown";
}

async function laraLanguages(
  client: Pick<LaraClient, "languages">,
  sourceLocale: string,
  locales: readonly string[],
) {
  const listed = await client.languages();
  const code = (locale: string) => {
    const language = laraLanguageFor(locale, listed);
    if (!language) throw new Error(`Lara does not translate ${locale}`);
    return language;
  };
  return { source: code(sourceLocale), targets: new Map(locales.map((l) => [l, code(l)])) };
}

export type MissingTranslation = { itemId: string; engine: TrialEngine; code: string };

/** Translates every source with each engine, and plants a mistake in a copy of the LLM's. */
export async function translateTrial(input: {
  client: Pick<LaraClient, "translate" | "languages">;
  sourceLocale: string;
  sources: ReadonlyArray<{ id: string; text: string }>;
  locales: readonly string[];
  maxEur: number;
  llmModel: string;
  translateWithLlm: (text: string, locale: string) => Promise<string>;
  plantMistake: (source: string, translation: string, locale: string) => Promise<string>;
}): Promise<{ trial: Trial; missing: MissingTranslation[] }> {
  const { client, sources, locales, sourceLocale } = input;
  const eur = translateEur(
    sources.map(({ text }) => text),
    locales.length,
  );
  assertWithinLimit(eur, input.maxEur);
  const languages = await laraLanguages(client, sourceLocale, locales);

  const missing: MissingTranslation[] = [];
  const work = locales.flatMap((locale) => sources.map((source) => ({ locale, source })));
  const items = await mapWithConcurrency(work, CONCURRENCY, async ({ locale, source }) => {
    const id = `${locale}/${source.id}`;
    const attempt = async (engine: TrialEngine, translate: () => Promise<string | undefined>) => {
      try {
        const text = await translate();
        if (text?.trim()) return text;
        missing.push({ itemId: id, engine, code: "empty_answer" });
      } catch (error) {
        missing.push({ itemId: id, engine, code: errorCode(error) });
      }
      return undefined;
    };
    const viaLara = async (reasoningEffort: LaraReasoningEffort | null) => {
      const [text] = await client.translate({
        texts: [source.text],
        source: languages.source,
        target: languages.targets.get(locale)!,
        reasoningEffort,
      });
      return text;
    };
    const [lara, think, llm] = await Promise.all([
      attempt("lara", () => viaLara(null)),
      attempt("lara-think-low", () => viaLara("low")),
      attempt("llm", () => input.translateWithLlm(source.text, locale)),
    ]);
    const planted = llm
      ? await attempt("planted", async () => {
          const text = await input.plantMistake(source.text, llm, locale);
          return text.trim() === llm.trim() ? undefined : text;
        })
      : undefined;
    return {
      id,
      targetLocale: locale,
      source: source.text,
      candidates: nameCandidates(id, { lara, "lara-think-low": think, llm, planted }),
    };
  });

  for (const engine of trialEngines) {
    if (items.some(({ candidates }) => candidates.some((c) => c.engines.includes(engine))))
      continue;
    const code = missing.find((entry) => entry.engine === engine)?.code ?? "unknown";
    throw new Error(`${engine} gave no translation at all (${code})`);
  }
  return {
    trial: {
      sourceLocale,
      locales: [...locales],
      llmModel: input.llmModel,
      translateEur: eur,
      items,
    },
    missing,
  };
}

/** One request to Evaluate. Kept even when it failed, because Lara may charge for it. */
export type EvaluateEntry = {
  itemId: string;
  effort: LaraReasoningEffort;
  eur: number;
  seconds: number;
} & (
  | { status: "completed"; verdicts: Record<string, LaraVerdict>; explanation: string }
  | { status: "failed"; code: string }
);

export function spentEur(trial: Trial, entries: readonly EvaluateEntry[]) {
  return entries.reduce((total, { eur }) => total + eur, trial.translateEur);
}

/**
 * Judges each item once at one effort, all of its translations in one request. Items that `previous`
 * already completed are skipped, so a run that stopped can go on without paying twice.
 */
export async function evaluateTrial(input: {
  client: Pick<LaraJudgeClient, "evaluate" | "languages">;
  trial: Trial;
  effort: LaraReasoningEffort;
  /** Limit for the whole trial, with its translations and every earlier request. */
  maxEur: number;
  previous: readonly EvaluateEntry[];
  record: (entry: EvaluateEntry) => Promise<void>;
}): Promise<{ completed: number; failed: number }> {
  const { client, trial, effort } = input;
  const done = new Set(
    input.previous
      .filter((entry) => entry.effort === effort && entry.status === "completed")
      .map(({ itemId }) => itemId),
  );
  const items = trial.items.filter(({ id, candidates }) => !done.has(id) && candidates.length > 0);
  const price = (item: TrialItem) => evaluateEur(countRunes(item.source), effort);
  const needed = items.reduce((total, item) => total + price(item), 0);
  assertWithinLimit(spentEur(trial, input.previous) + needed, input.maxEur);
  const [first, ...rest] = items;
  if (!first) return { completed: 0, failed: 0 };
  const languages = await laraLanguages(client, trial.sourceLocale, trial.locales);

  const totals = { completed: 0, failed: 0 };
  let refused: LaraError | null = null;
  const judge = async (item: TrialItem): Promise<EvaluateEntry | null> => {
    if (refused) return null;
    const started = performance.now();
    const base = () => ({
      itemId: item.id,
      effort,
      eur: price(item),
      seconds: (performance.now() - started) / 1000,
    });
    let entry: EvaluateEntry;
    try {
      const result = await client.evaluate({
        text: item.source,
        source: languages.source,
        target: languages.targets.get(item.targetLocale)!,
        translations: Object.fromEntries(item.candidates.map(({ name, text }) => [name, text])),
        effort,
      });
      entry = result
        ? { ...base(), status: "completed", ...result }
        : { ...base(), status: "failed", code: "not_judged" };
    } catch (error) {
      if (error instanceof LaraError && error.code === "mt_auth_failed") {
        refused = error;
        return null;
      }
      const limited = error instanceof LaraError && error.code === "mt_rate_limited";
      entry = {
        ...base(),
        ...(limited ? { eur: 0 } : {}),
        status: "failed",
        code: errorCode(error),
      };
    }
    totals[entry.status] += 1;
    await input.record(entry);
    return entry;
  };
  const stopIfRefused = () => {
    if (refused) {
      throw new Error(
        `Lara refused the request (status ${refused.statusCode}). Check the key, and that the plan includes Lara Think, which Evaluate needs.`,
      );
    }
  };

  // One request first: an answer we can't read should not cost the whole set.
  const trialRun = await judge(first);
  stopIfRefused();
  if (trialRun?.status === "failed") {
    throw new Error(`the first request failed (${trialRun.code}), so no other was sent`);
  }
  await mapWithConcurrency(rest, CONCURRENCY, judge);
  stopIfRefused();
  return totals;
}

/** Lara's quality estimation score for every translation, by candidate name within each item. */
export async function scoreTrial(input: {
  client: Pick<LaraJudgeClient, "qualityScores" | "languages">;
  trial: Trial;
}): Promise<Record<string, number>> {
  const { client, trial } = input;
  const languages = await laraLanguages(client, trial.sourceLocale, trial.locales);
  const scores: Record<string, number> = {};
  await mapWithConcurrency(trial.items, CONCURRENCY, async (item) => {
    if (item.candidates.length === 0) return;
    const values = await client.qualityScores({
      text: item.source,
      source: languages.source,
      target: languages.targets.get(item.targetLocale)!,
      translations: item.candidates.map(({ text }) => text),
    });
    item.candidates.forEach(({ name }, index) => {
      scores[candidateId(item, { name })] = values[index]!;
    });
  });
  return scores;
}
