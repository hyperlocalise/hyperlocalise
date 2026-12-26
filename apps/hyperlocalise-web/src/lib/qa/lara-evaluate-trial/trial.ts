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
import { createHash } from "node:crypto";

import { z } from "zod";

import { parseCsvRows } from "@/lib/csv/parse-csv-rows";
import { serializeCsvRows } from "@/lib/csv/serialize-csv-rows";
import type { LaraReasoningEffort } from "@/lib/providers/lara/lara-engines";
import { countRunes } from "@/lib/qa/count-runes";
import type { QeEstimate } from "@/lib/qa/quality-estimation";

/**
 * Where a translation came from. `planted` is a translation with one mistake added on purpose:
 * good engines make too few mistakes to show whether a judge would notice one.
 */
export const trialEngines = ["lara", "lara-think-low", "llm", "planted"] as const;
export type TrialEngine = (typeof trialEngines)[number];

const candidateSchema = z.object({
  /** A letter that says nothing about the engine, for reviewers and judges. */
  name: z.string(),
  text: z.string(),
  /** Every engine that gave this exact translation, so it is reviewed and judged once. */
  engines: z.array(z.enum(trialEngines)).min(1),
});
const itemSchema = z.object({
  /** `vi-VN/ui-01` */
  id: z.string(),
  targetLocale: z.string(),
  source: z.string(),
  candidates: z.array(candidateSchema),
});
export const trialSchema = z.object({
  sourceLocale: z.string(),
  locales: z.array(z.string()),
  llmModel: z.string(),
  /** What Lara's translations cost at list price. */
  translateEur: z.number(),
  items: z.array(itemSchema),
});
export type TrialItem = z.infer<typeof itemSchema>;
export type Trial = z.infer<typeof trialSchema>;

/**
 * Lara's published list prices per million source characters, on 2026-12-23:
 * https://developers.laratranslate.com/docs/pricing-page. The quality estimation call has none.
 */
const EVALUATE_EUR_PER_MILLION: Record<LaraReasoningEffort, number> = {
  low: 100,
  medium: 500,
  high: 1_000,
};
const TRANSLATE_EUR_PER_MILLION = { lara: 20, "lara-think-low": 50 };

export function evaluateEur(characters: number, effort: LaraReasoningEffort) {
  return (characters * EVALUATE_EUR_PER_MILLION[effort]) / 1_000_000;
}

export function translateEur(texts: readonly string[], localeCount: number) {
  const characters = texts.reduce((total, text) => total + countRunes(text), 0) * localeCount;
  const rate = TRANSLATE_EUR_PER_MILLION.lara + TRANSLATE_EUR_PER_MILLION["lara-think-low"];
  return (characters * rate) / 1_000_000;
}

const NAMES = ["A", "B", "C", "D"];

/** Merges equal translations and names them in an order that doesn't give the engine away. */
export function nameCandidates(
  itemId: string,
  translations: Partial<Record<TrialEngine, string>>,
): TrialItem["candidates"] {
  const enginesByText = new Map<string, TrialEngine[]>();
  for (const engine of trialEngines) {
    const text = translations[engine]?.trim();
    if (text) enginesByText.set(text, [...(enginesByText.get(text) ?? []), engine]);
  }
  const order = (text: string) => createHash("sha256").update(`${itemId}\n${text}`).digest("hex");
  return [...enginesByText]
    .sort(([left], [right]) => (order(left) < order(right) ? -1 : 1))
    .map(([text, engines], index) => ({ name: NAMES[index]!, text, engines }));
}

export function candidateId(item: Pick<TrialItem, "id">, candidate: { name: string }) {
  return `${item.id}/${candidate.name}`;
}

const SHEET_HEADER = ["id", "source", "translation", "verdict (PASS or FAIL)", "note"];

/** The sheet a reviewer fills in for one language. It doesn't say which engine wrote what. */
export function reviewSheet(trial: Trial, locale: string): string {
  const rows = trial.items
    .filter((item) => item.targetLocale === locale)
    .flatMap((item) =>
      item.candidates.map((candidate) => [
        candidateId(item, candidate),
        item.source,
        candidate.text,
        "",
        "",
      ]),
    );
  // The mark at the start makes Excel read the file as UTF-8.
  return `\uFEFF${serializeCsvRows([SHEET_HEADER, ...rows])}\n`;
}

/** Human verdicts by candidate id: true for PASS. Rows left empty are skipped. */
export function readReviewSheet(csv: string, trial: Trial): Map<string, boolean> {
  const known = new Map(
    trial.items.flatMap((item) =>
      item.candidates.map((candidate) => [candidateId(item, candidate), candidate.text]),
    ),
  );
  const verdicts = new Map<string, boolean>();
  for (const [id = "", , translation = "", verdict = ""] of parseCsvRows(
    csv.replace(/^\uFEFF/, ""),
  ).slice(1)) {
    const text = known.get(id);
    if (text === undefined) throw new Error(`"${id}" is not a translation of this trial`);
    if (text !== translation) throw new Error(`the translation of ${id} was changed in the sheet`);
    if (!verdict) continue;
    const answer = verdict.toUpperCase();
    if (answer !== "PASS" && answer !== "FAIL") {
      throw new Error(`the verdict of ${id} is "${verdict}", not PASS or FAIL`);
    }
    verdicts.set(id, answer === "PASS");
  }
  return verdicts;
}

/** Our QA passes a translation it scores at the threshold or above with no serious error. */
export function qaPasses(estimate: QeEstimate, threshold: number) {
  return (
    estimate.score >= threshold &&
    !estimate.errors.some(({ severity }) => severity === "major" || severity === "critical")
  );
}
