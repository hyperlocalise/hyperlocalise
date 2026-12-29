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
import type { ModelGroup } from "@/packages/ai/choosing-models/model-picker";

import type {
  BlindPair,
  EvalJudgeCheck,
  EvalRun,
  EvalStringResult,
  EvalSummary,
  EvalTestSet,
  EvalVersion,
  NamedEvalRun,
} from "./eval";

export const baselineVersion: EvalVersion = {
  id: "00000000-0000-4000-8000-0000000000b1",
  name: "GPT-6 Luna",
  model: "openai/gpt-6-luna",
  basePrompt: null,
  instructions: "",
  exampleCount: 0,
  createdAt: "2026-12-20T09:00:00Z",
};

export const candidateVersion: EvalVersion = {
  id: "00000000-0000-4000-8000-0000000000c1",
  name: "Claude Sonnet 4.6, 3 examples",
  model: "anthropic/claude-sonnet-4.6",
  basePrompt: null,
  instructions: "Address the reader informally.",
  exampleCount: 3,
  createdAt: "2026-12-24T09:00:00Z",
};

export const testSet: EvalTestSet = {
  id: "00000000-0000-4000-8000-0000000000d1",
  projectId: "project_website",
  projectName: "Website",
  name: "Website, German, Dec 24, 2026",
  sourceLocale: "en-US",
  targetLocale: "de-DE",
  stringCount: 300,
  estimatedCalls: 1200,
  createdAt: "2026-12-24T09:00:00Z",
};

export const betterSummary: EvalSummary = {
  outcome: "better",
  strings: 300,
  compared: 296,
  ties: 118,
  references: 214,
  baseline: {
    wins: 62,
    broken: 9,
    similarity: 71.4,
    editEffort: 31.2,
    unedited: 74,
    problems: { terminology: 48, style: 39, fluency: 17, meaning: 6 },
    usage: { calls: 304, inputTokens: 482_100, outputTokens: 9_830, milliseconds: 1_276_800 },
  },
  candidate: {
    wins: 116,
    broken: 3,
    similarity: 83.9,
    editEffort: 17.5,
    unedited: 121,
    problems: { style: 31, fluency: 14, meaning: 9 },
    usage: { calls: 303, inputTokens: 914_500, outputTokens: 9_610, milliseconds: 1_848_300 },
  },
  judge: { calls: 560, inputTokens: 288_000, outputTokens: 6_100, milliseconds: 1_910_000 },
  winRate: 0.652,
  passMark: 0.573,
  failureCodes: { no_answer: 4 },
};

export const doneRun: EvalRun = {
  id: "00000000-0000-4000-8000-0000000000e1",
  projectId: testSet.projectId,
  testSetId: testSet.id,
  baselineVersionId: baselineVersion.id,
  candidateVersionId: candidateVersion.id,
  judgeModel: "google/gemini-3.8-flash",
  status: "done",
  failureCode: null,
  callLimit: 1800,
  callsUsed: 1167,
  chunksTotal: 12,
  chunksSettled: 12,
  summary: betterSummary,
  createdAt: "2026-12-24T09:00:00Z",
  completedAt: "2026-12-24T09:06:00Z",
};

/** An eval with some of its run changed. */
export function namedRun(changes: Partial<EvalRun> = {}): NamedEvalRun {
  return {
    run: { ...doneRun, ...changes },
    baseline: baselineVersion,
    candidate: candidateVersion,
    testSet,
    costs: { baseline: 0.084, candidate: null },
  };
}

export const unchecked: EvalJudgeCheck = {
  status: "unchecked",
  choices: 12,
  agreement: 0.83,
  choicesNeeded: 50,
  possible: true,
  people: 2,
};

const answer = (text: string, similarity: number, status = "accepted") => ({
  text,
  status,
  similarity,
});

export const stringResults: EvalStringResult[] = [
  {
    stringId: "00000000-0000-4000-8000-000000000001",
    key: "checkout.cta",
    sourceText: "Complete your purchase",
    referenceText: "Kauf abschließen",
    baseline: answer("Kauf abschließen", 100),
    candidate: answer("Schließe deinen Einkauf ab", 48),
    winner: "baseline",
    decidedBy: "judge",
    problem: "terminology",
    reason: '"Einkauf" is not the glossary\'s term for "purchase", which is "Kauf".',
    failureCode: null,
  },
  {
    stringId: "00000000-0000-4000-8000-000000000002",
    key: "cart.items_left",
    sourceText: "Only {count} left in stock",
    referenceText: "Nur noch {count} auf Lager",
    baseline: answer("Nur noch wenige auf Lager", 84, "review"),
    candidate: answer("Nur noch {count} auf Lager", 100),
    winner: "candidate",
    decidedBy: "checks",
    failureCode: null,
  },
  {
    stringId: "00000000-0000-4000-8000-000000000003",
    key: "account.welcome_back",
    sourceText: "Welcome back, {name}! Your saved items are waiting for you.",
    referenceText: "Willkommen zurück, {name}! Deine gemerkten Artikel warten auf dich.",
    baseline: answer("Willkommen zurück, {name}! Ihre gespeicherten Artikel warten auf Sie.", 78),
    candidate: answer("Willkommen zurück, {name}! Deine gemerkten Artikel warten auf dich.", 100),
    winner: "candidate",
    decidedBy: "judge",
    problem: "style",
    reason: 'Uses the formal "Ihre" and "Sie", but the guidelines ask for "du".',
    failureCode: null,
  },
  {
    stringId: "00000000-0000-4000-8000-000000000004",
    key: "footer.imprint",
    sourceText: "Legal notice",
    referenceText: "Impressum",
    referenceFromAI: true,
    baseline: answer("Impressum", 100),
    candidate: answer("Impressum", 100),
    winner: "tie",
    decidedBy: "identical",
    failureCode: null,
  },
  {
    stringId: "00000000-0000-4000-8000-000000000005",
    key: "returns.policy_summary",
    sourceText: "Free returns within 30 days",
    referenceText: "Kostenlose Rückgabe innerhalb von 30 Tagen",
    baseline: answer("Kostenlose Rücksendung innerhalb von 30 Tagen", 88),
    candidate: null,
    winner: null,
    decidedBy: null,
    failureCode: "no_answer",
  },
];

export const blindPairs: BlindPair[] = [
  {
    stringId: "00000000-0000-4000-8000-000000000003",
    key: "account.welcome_back",
    sourceText: "Welcome back, {name}! Your saved items are waiting for you.",
    first: "Willkommen zurück, {name}! Deine gemerkten Artikel warten auf dich.",
    second: "Willkommen zurück, {name}! Ihre gespeicherten Artikel warten auf Sie.",
  },
  {
    stringId: "00000000-0000-4000-8000-000000000001",
    key: "checkout.cta",
    sourceText: "Complete your purchase",
    first: "Kauf abschließen",
    second: "Schließe deinen Einkauf ab",
  },
];

export const evalModels: ModelGroup[] = [
  {
    key: "openai",
    label: "OpenAI",
    models: [
      { key: "openai/gpt-6-luna", name: "GPT-6 Luna", provider: "openai", source: "managed" },
      { key: "openai/gpt-6-astra", name: "GPT-6 Astra", provider: "openai", source: "managed" },
    ],
  },
  {
    key: "anthropic",
    label: "Anthropic",
    models: [
      {
        key: "anthropic/claude-sonnet-4.6",
        name: "Claude Sonnet 4.6",
        provider: "anthropic",
        source: "managed",
      },
    ],
  },
];
