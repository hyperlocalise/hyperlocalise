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
import type { LaraReasoningEffort } from "@/lib/providers/lara/lara-engines";

import type { LaraVerdict } from "./lara-judge-client";
import { candidateId, trialEngines, type Trial, type TrialEngine } from "./trial";

/** Verdicts by candidate id: null is Evaluate's `UNKNOWN`, and a missing id was not judged. */
export type JudgeVerdicts = {
  name: string;
  verdicts: ReadonlyMap<string, boolean | null>;
  /** What it cost and how long it took, as text for the table. */
  cost: string;
  time: string;
};

export type TrialReportInput = {
  trial: Trial;
  human: ReadonlyMap<string, boolean>;
  judges: JudgeVerdicts[];
  /** Scores by candidate id, compared by how well they rank translations. */
  scores: Array<{ name: string; scores: ReadonlyMap<string, number> }>;
  /** What a reader should know before trusting the numbers. */
  notes: string[];
};

export function toPass(verdict: LaraVerdict): boolean | null {
  return verdict === "UNKNOWN" ? null : verdict === "PASS";
}

export function evaluateJudgeName(effort: LaraReasoningEffort) {
  return `Lara Evaluate (${effort})`;
}

type Pair = { id: string; human: boolean; judge: boolean };

/** Cohen's kappa: agreement beyond what chance alone would give. */
function kappa(pairs: readonly Pair[]) {
  const n = pairs.length;
  if (n === 0) return null;
  const agreed = pairs.filter(({ human, judge }) => human === judge).length / n;
  const humanPass = pairs.filter(({ human }) => human).length / n;
  const judgePass = pairs.filter(({ judge }) => judge).length / n;
  const chance = humanPass * judgePass + (1 - humanPass) * (1 - judgePass);
  return chance === 1 ? null : (agreed - chance) / (1 - chance);
}

/** 95% Wilson interval of a share. */
export function wilson(hits: number, n: number): [number, number] | null {
  if (n === 0) return null;
  const z = 1.96;
  const share = hits / n;
  const middle = share + z ** 2 / (2 * n);
  const spread = z * Math.sqrt((share * (1 - share)) / n + z ** 2 / (4 * n ** 2));
  const scale = 1 + z ** 2 / n;
  return [(middle - spread) / scale, (middle + spread) / scale];
}

/**
 * The chance that a translation the reviewer passed scores above one they failed; ties count half.
 * 0.5 is a coin toss. It needs no threshold, so it compares scores on different scales.
 */
export function rankingQuality(
  human: ReadonlyMap<string, boolean>,
  scores: ReadonlyMap<string, number>,
) {
  const passed: number[] = [];
  const failed: number[] = [];
  for (const [id, score] of scores) {
    const verdict = human.get(id);
    if (verdict !== undefined) (verdict ? passed : failed).push(score);
  }
  if (passed.length === 0 || failed.length === 0) return null;
  let wins = 0;
  for (const good of passed) {
    for (const bad of failed) wins += good > bad ? 1 : good === bad ? 0.5 : 0;
  }
  return wins / (passed.length * failed.length);
}

function decidedPairs(
  human: ReadonlyMap<string, boolean>,
  judge: JudgeVerdicts,
  among?: (id: string) => boolean,
): Pair[] {
  return [...human].flatMap(([id, verdict]) => {
    const decided = judge.verdicts.get(id);
    return typeof decided === "boolean" && (!among || among(id))
      ? [{ id, human: verdict, judge: decided }]
      : [];
  });
}

function percent(hits: number, n: number) {
  return n === 0 ? "n/a" : `${((hits / n) * 100).toFixed(1)}%`;
}

function count<T>(items: readonly T[], test: (item: T) => boolean) {
  return items.filter(test).length;
}

const agrees = ({ human, judge }: Pair) => human === judge;

function table(header: string[], rows: string[][]) {
  const line = (cells: string[]) => `| ${cells.join(" | ")} |`;
  return [line(header), line(header.map(() => "---")), ...rows.map(line)].join("\n");
}

function judgeRow(human: ReadonlyMap<string, boolean>, judge: JudgeVerdicts) {
  const pairs = decidedPairs(human, judge);
  const reviewed = [...human.keys()].filter((id) => judge.verdicts.has(id));
  const unknown = count(reviewed, (id) => judge.verdicts.get(id) === null);
  const bad = pairs.filter((pair) => !pair.human);
  const good = pairs.filter((pair) => pair.human);
  const interval = wilson(count(pairs, agrees), pairs.length);
  const beyondChance = kappa(pairs);
  return [
    judge.name,
    `${reviewed.length} of ${human.size}`,
    percent(unknown, reviewed.length),
    percent(count(pairs, agrees), pairs.length) +
      (interval ? ` (${interval.map((bound) => (bound * 100).toFixed(0)).join("–")})` : ""),
    beyondChance === null ? "n/a" : beyondChance.toFixed(2),
    percent(
      count(bad, (pair) => !pair.judge),
      bad.length,
    ),
    percent(
      count(good, (pair) => !pair.judge),
      good.length,
    ),
    judge.cost,
    judge.time,
  ];
}

export function trialReport({ trial, human, judges, scores, notes }: TrialReportInput): string {
  const candidates = trial.items.flatMap((item) =>
    item.candidates.map((candidate) => ({
      id: candidateId(item, candidate),
      locale: item.targetLocale,
      engines: candidate.engines,
    })),
  );
  const localeById = new Map(candidates.map(({ id, locale }) => [id, locale]));
  const enginesById = new Map(candidates.map(({ id, engines }) => [id, engines]));
  const reviewed = human.size;
  const failed = count([...human.values()], (pass) => !pass);

  const sections = [
    "# Lara Evaluate trial",
    `${reviewed} of ${candidates.length} translations have a human verdict; the reviewers failed ${failed}. ` +
      `LLM: ${trial.llmModel}. Lara Think: low effort.`,
    ...notes,
    "## Agreement with the reviewers",
    table(
      [
        "Judge",
        "Judged",
        "UNKNOWN",
        "Agreement (95% interval)",
        "Kappa",
        "Bad ones caught",
        "Good ones failed",
        "Cost",
        "Time",
      ],
      judges.map((judge) => judgeRow(human, judge)),
    ),
    "Agreement, caught and failed leave out `UNKNOWN`.",
  ];

  // An UNKNOWN is probably a hard one, so judges are also compared on what all of them decided.
  const decidedByAll = (id: string) =>
    judges.every((judge) => typeof judge.verdicts.get(id) === "boolean");
  if (judges.length > 1) {
    const shared = count([...human.keys()], decidedByAll);
    sections.push(
      `### On the ${shared} translations every judge decided`,
      table(
        ["Judge", "Agreement"],
        judges.map((judge) => {
          const pairs = decidedPairs(human, judge, decidedByAll);
          return [judge.name, percent(count(pairs, agrees), pairs.length)];
        }),
      ),
    );
  }

  if (scores.length > 0) {
    sections.push(
      "## Ranking by score",
      table(
        ["Score", "Good above bad"],
        scores.map((entry) => {
          const quality = rankingQuality(human, entry.scores);
          return [entry.name, quality === null ? "n/a" : `${(quality * 100).toFixed(1)}%`];
        }),
      ),
      "How often a translation the reviewers passed scores above one they failed. 50% is a coin toss.",
    );
  }

  sections.push(
    "## Agreement by language",
    table(
      ["Judge", ...trial.locales],
      judges.map((judge) => [
        judge.name,
        ...trial.locales.map((locale) => {
          const pairs = decidedPairs(human, judge, (id) => localeById.get(id) === locale);
          return `${percent(count(pairs, agrees), pairs.length)} of ${pairs.length}`;
        }),
      ]),
    ),
    "## Does a judge favour an engine?",
    table(
      ["Judge", ...trialEngines],
      judges.map((judge) => [
        judge.name,
        ...trialEngines.map((engine) => engineBias(human, judge, enginesById, engine)),
      ]),
    ),
    "Share passed by the judge against the reviewers, on what the judge decided. A judge that " +
      "favours Lara has a clearly higher gap for `lara` and `lara-think-low` than for `llm`.",
  );
  return `${sections.join("\n\n")}\n`;
}

function engineBias(
  human: ReadonlyMap<string, boolean>,
  judge: JudgeVerdicts,
  enginesById: ReadonlyMap<string, TrialEngine[]>,
  engine: TrialEngine,
) {
  const pairs = decidedPairs(human, judge, (id) => enginesById.get(id)?.includes(engine) ?? false);
  if (pairs.length === 0) return "n/a";
  const judgePass = count(pairs, (pair) => pair.judge);
  const humanPass = count(pairs, (pair) => pair.human);
  const gap = ((judgePass - humanPass) / pairs.length) * 100;
  return `${percent(judgePass, pairs.length)} against ${percent(humanPass, pairs.length)} (${gap >= 0 ? "+" : ""}${gap.toFixed(1)})`;
}
