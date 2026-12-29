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
/** What people compare: a model with its prompt. A version never changes. */
export type EvalVersion = {
  id: string;
  name: string;
  /** A model of the AI Gateway, such as `openai/gpt-6-luna`. */
  model: string;
  /** Null for the prompt that file translation uses. */
  basePrompt: string | null;
  instructions: string;
  /** How many similar approved translations go along with each string. */
  exampleCount: number;
  createdAt: string;
};

/** Approved translations of one project, copied so that every eval on them is comparable. */
export type EvalTestSet = {
  id: string;
  projectId: string;
  projectName: string;
  name: string;
  sourceLocale: string;
  targetLocale: string;
  stringCount: number;
  estimatedCalls: number;
  createdAt: string;
};

export type EvalUsage = {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  milliseconds: number;
};

/** What the AI judge found wrong with the translation that lost. */
export type EvalProblem = "meaning" | "terminology" | "style" | "fluency" | "formatting";

export type EvalVersionSummary = {
  wins: number;
  /** Translations that failed the checks of a file translation job. */
  broken: number;
  /** From 0 to 100: how close the translations are to the approved ones (`references`). */
  similarity: number;
  /**
   * From 0 to 100: how much of the text a translator would have had to change to get to the
   * approved translations (`references`). Left out by older evals.
   */
  editEffort?: number;
  /** How many of those strings needed no change. */
  unedited?: number;
  /** Why the judge picked the other version, and how often. Left out by older evals. */
  problems?: Partial<Record<EvalProblem, number>>;
  usage: EvalUsage;
};

export type EvalOutcome = "better" | "worse" | "no_clear_difference" | "too_few";

export type EvalSummary = {
  outcome: EvalOutcome;
  strings: number;
  compared: number;
  ties: number;
  /**
   * How many of the compared strings have an approved translation that a person wrote or changed.
   * Closeness rests on them. Left out by older evals, whose closeness rests on every string.
   */
  references?: number;
  baseline: EvalVersionSummary;
  candidate: EvalVersionSummary;
  judge: EvalUsage;
  /** The new version's share of the strings with a winner, from 0 to 1. */
  winRate: number;
  /** The share it needs to count as better. */
  passMark: number;
  failureCodes: Record<string, number>;
};

export type EvalRunStatus = "preparing" | "running" | "done" | "failed" | "cancelled";

export type EvalRun = {
  id: string;
  projectId: string;
  testSetId: string;
  baselineVersionId: string;
  candidateVersionId: string;
  judgeModel: string;
  status: EvalRunStatus;
  /** It is preparing, but its turn hasn't come: the workspace has enough evals at work. */
  waiting?: boolean;
  /** The evals of other languages that it was started with. */
  batchId?: string | null;
  failureCode: string | null;
  callLimit: number;
  callsUsed: number;
  chunksTotal: number;
  chunksSettled: number;
  summary: EvalSummary | null;
  createdAt: string;
  completedAt: string | null;
};

/** How often people picked the same translation as the AI judge. */
export type EvalJudgeCheck = {
  status: "unchecked" | "trusted" | "not_trusted";
  choices: number;
  agreement: number;
  /** Strings that a person finds equal don't count. */
  choicesNeeded: number;
  /** False when the judge named a winner for too few strings to be checked on them. */
  possible?: boolean;
  /** How many people compared strings. */
  people?: number;
};

/**
 * US dollars for 1,000 words with each version's model, from the workspace's own past jobs. Null
 * for a model without any.
 */
export type EvalCosts = { baseline: number | null; candidate: number | null };

/** An eval with the names that its page shows. */
export type NamedEvalRun = {
  run: EvalRun;
  baseline: EvalVersion;
  candidate: EvalVersion;
  testSet: EvalTestSet;
  judgeCheck?: EvalJudgeCheck;
  /** Null while the eval works, and when both versions have the same model. */
  costs?: EvalCosts | null;
};

export type EvalAnswer = {
  text: string;
  status: string;
  failureCode?: string;
  similarity: number;
};

export type EvalWinner = "baseline" | "candidate" | "tie";

/** Which strings to list. `none` are those that couldn't be compared. */
export type EvalStringFilter = "all" | EvalWinner | "none";

export type EvalStringResult = {
  stringId: string;
  key: string;
  sourceText: string;
  referenceText: string;
  /** The approved translation is an AI draft that nobody changed. */
  referenceFromAI?: boolean;
  baseline: EvalAnswer | null;
  candidate: EvalAnswer | null;
  winner: EvalWinner | null;
  decidedBy: "checks" | "identical" | "judge" | null;
  problem?: EvalProblem | null;
  /** One English sentence of the judge about the translation that lost. */
  reason?: string | null;
  failureCode: string | null;
};

export type BlindPair = {
  stringId: string;
  /** Tells people what they are looking at. */
  key?: string;
  sourceText: string;
  first: string;
  second: string;
};

export type BlindChoice = "first" | "second" | "tie";

export type NewEvalVersion = Pick<
  EvalVersion,
  "name" | "model" | "basePrompt" | "instructions" | "exampleCount"
>;

/** Evals of the same two versions in several languages, started together. */
export type EvalBatch = {
  id: string;
  projectId: string;
  /** Languages that people chose, but with too few approved translations. */
  skippedLocales: string[];
  createdAt: string;
};

/** What `NewEvalDialog` starts: things that exist by their ID, and new ones to create first. */
export type NewEval = {
  /** A new one is made for each of the languages, and each gets a result of its own. */
  testSet:
    | { id: string }
    | {
        id: null;
        projectId: string;
        languages: { targetLocale: string; name: string }[];
        size: number;
      };
  baseline: { id: string } | ({ id: null } & NewEvalVersion);
  candidate: { id: string } | ({ id: null } & NewEvalVersion);
};

/** The most characters that go-svc takes. */
export const EVAL_NAME_MAX_LENGTH = 120;
export const EVAL_PROMPT_MAX_LENGTH = 20_000;

/** Each string is translated by both versions, and the judge is asked twice. */
export const EVAL_CALLS_PER_STRING = 4;

/** The least share of the strings that both versions must have translated for a result. */
const EVAL_MIN_COMPARED_SHARE = 0.9;

/** Whether an eval has no result because strings failed, not because few had a winner. */
export const isMissingStrings = ({
  compared,
  strings,
}: Pick<EvalSummary, "compared" | "strings">) => compared < EVAL_MIN_COMPARED_SHARE * strings;

const ENGINE_PROVIDERS: ReadonlySet<string> = new Set(["lara", "deepl", "google_translate"]);

/** Whether a model is a translation engine, which gets the text alone: no prompt and no examples. */
export const isTranslationEngine = (model: string) =>
  ENGINE_PROVIDERS.has(model.slice(0, model.indexOf("/")));

/** Whether the new version won, and people haven't found the AI judge unreliable. */
const hasWon = ({ run, judgeCheck }: NamedEvalRun) =>
  run.status === "done" &&
  run.summary?.outcome === "better" &&
  judgeCheck?.status !== "not_trusted";

export const isWinningModel = (evalRun: NamedEvalRun) =>
  hasWon(evalRun) && evalRun.candidate.model !== evalRun.baseline.model;

export const isWinningPrompt = (evalRun: NamedEvalRun) =>
  hasWon(evalRun) && evalRun.candidate.model === evalRun.baseline.model;

export const isEvalWorking = (run: Pick<EvalRun, "status">) =>
  run.status === "preparing" || run.status === "running";
