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
import type { ModelOption } from "@/packages/ai/choosing-models/model-picker";

import {
  EVAL_CALLS_PER_STRING,
  EVAL_NAME_MAX_LENGTH,
  EVAL_PROMPT_MAX_LENGTH,
  type EvalTestSet,
  type EvalVersion,
  type NewEval,
} from "./eval";

/** How many strings to pick. go-svc takes 30 to 1,000, and fewer if fewer are approved. */
export const SAMPLE_SIZES = ["100", "300", "1000"] as const;
export const EXAMPLE_COUNTS = ["0", "3", "5", "10"] as const;

/** What an eval changes. The rest is the same in both versions, so the result has one cause. */
export type EvalSubject = "models" | "prompts";

/** Everything that a version tells its model. */
export type PromptDraft = {
  exampleCount: (typeof EXAMPLE_COUNTS)[number];
  instructions: string;
  hasOwnPrompt: boolean;
  basePrompt: string;
  /** Empty for the generated name. */
  name: string;
};

export type EvalDraft = {
  projectId: string | null;
  /** A test set from an earlier eval, or null for a new sample. */
  testSetId: string | null;
  /** Each gets an eval of its own. */
  targetLocales: readonly string[];
  size: (typeof SAMPLE_SIZES)[number];
  subject: EvalSubject;
  /** The keys of `ModelOption`s. An eval of prompts uses only the baseline. */
  models: { baseline: string; candidate: string };
  /** An eval of models uses only the baseline. */
  prompts: { baseline: PromptDraft; candidate: PromptDraft };
};

export const EMPTY_PROMPT: PromptDraft = {
  exampleCount: "0",
  instructions: "",
  hasOwnPrompt: false,
  basePrompt: "",
  name: "",
};

/** One of the two versions, put together from what differs and what both share. */
export type VersionDraft = { model: string; prompt: PromptDraft };

export function versionsOf({ subject, models, prompts }: EvalDraft): {
  baseline: VersionDraft;
  candidate: VersionDraft;
} {
  return {
    baseline: { model: models.baseline, prompt: prompts.baseline },
    candidate:
      subject === "models"
        ? { model: models.candidate, prompt: prompts.baseline }
        : { model: models.baseline, prompt: prompts.candidate },
  };
}

/** Everything but the name, which doesn't change what a prompt does. */
function promptSettings(draft: PromptDraft) {
  return {
    basePrompt: draft.hasOwnPrompt ? draft.basePrompt.trim() : null,
    instructions: draft.instructions.trim(),
    exampleCount: Number(draft.exampleCount),
  };
}

const settingsKey = (settings: Pick<EvalVersion, "basePrompt" | "instructions" | "exampleCount">) =>
  JSON.stringify([settings.basePrompt, settings.instructions, settings.exampleCount]);

export function isSameVersion(draft: EvalDraft) {
  const { baseline, candidate } = versionsOf(draft);
  return (
    baseline.model === candidate.model &&
    settingsKey(promptSettings(baseline.prompt)) === settingsKey(promptSettings(candidate.prompt))
  );
}

export type PromptProblem = "nameTooLong" | "instructionsTooLong" | "noPrompt" | "promptTooLong";

export function promptProblems(draft: PromptDraft): ReadonlySet<PromptProblem> {
  const problems = new Set<PromptProblem>();
  if (draft.name.trim().length > EVAL_NAME_MAX_LENGTH) problems.add("nameTooLong");
  if (draft.instructions.trim().length > EVAL_PROMPT_MAX_LENGTH)
    problems.add("instructionsTooLong");
  if (draft.hasOwnPrompt && !draft.basePrompt.trim()) problems.add("noPrompt");
  if (draft.hasOwnPrompt && draft.basePrompt.trim().length > EVAL_PROMPT_MAX_LENGTH)
    problems.add("promptTooLong");
  return problems;
}

/** Earlier versions whose prompt people can start from: each prompt once, without the plain one. */
export function earlierPrompts(versions: readonly EvalVersion[]): EvalVersion[] {
  const seen = new Set([settingsKey(promptSettings(EMPTY_PROMPT))]);
  return versions.filter((version) => {
    const key = settingsKey(version);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The prompt of an earlier version, to use as it is or to change. */
export function promptFrom(version: EvalVersion): Omit<PromptDraft, "name"> {
  return {
    exampleCount:
      EXAMPLE_COUNTS.find((count) => Number(count) === version.exampleCount) ??
      EMPTY_PROMPT.exampleCount,
    instructions: version.instructions,
    hasOwnPrompt: version.basePrompt !== null,
    basePrompt: version.basePrompt ?? "",
  };
}

/**
 * What to start, or null while something is missing. Names are cut to what go-svc takes. A version
 * that exists already is used again.
 */
export function newEvalFrom(
  draft: EvalDraft,
  names: {
    testSet: (targetLocale: string) => string;
    version: (version: VersionDraft) => string;
    /** For the new version, when both would have the same name. */
    second: (name: string) => string;
  },
  earlier: readonly EvalVersion[],
): NewEval | null {
  const { projectId, testSetId, targetLocales } = draft;
  if (!projectId || (!testSetId && targetLocales.length === 0)) return null;
  const { baseline, candidate } = versionsOf(draft);
  // Only an eval of prompts asks for names.
  const nameOf = (version: VersionDraft) =>
    ((draft.subject === "prompts" && version.prompt.name.trim()) || names.version(version)).slice(
      0,
      EVAL_NAME_MAX_LENGTH,
    );
  const baselineName = nameOf(baseline);
  let candidateName = nameOf(candidate);
  if (candidateName === baselineName) {
    const extra = names.second("").length;
    candidateName = names.second(candidateName.slice(0, EVAL_NAME_MAX_LENGTH - extra));
  }
  const version = (one: VersionDraft, name: string): NewEval["baseline"] => {
    const settings = promptSettings(one.prompt);
    const existing = earlier.find(
      (other) =>
        other.name === name &&
        other.model === one.model &&
        settingsKey(other) === settingsKey(settings),
    );
    return existing ? { id: existing.id } : { id: null, name, model: one.model, ...settings };
  };
  return {
    testSet: testSetId
      ? { id: testSetId }
      : {
          id: null,
          projectId,
          languages: targetLocales.map((targetLocale) => ({
            targetLocale,
            name: names.testSet(targetLocale).slice(0, EVAL_NAME_MAX_LENGTH),
          })),
          size: Number(draft.size),
        },
    baseline: version(baseline, baselineName),
    candidate: version(candidate, candidateName),
  };
}

/** How many calls to expect at most. A new sample can turn out smaller. */
export function expectedCalls(draft: EvalDraft, testSets: readonly EvalTestSet[]) {
  const testSet = testSets.find(({ id }) => id === draft.testSetId);
  return (
    testSet?.estimatedCalls ??
    Number(draft.size) * EVAL_CALLS_PER_STRING * Math.max(1, draft.targetLocales.length)
  );
}

/** The languages of the strings, once they are known. */
export function languagesOf(
  { testSetId, targetLocales }: Pick<EvalDraft, "testSetId" | "targetLocales">,
  testSets: readonly EvalTestSet[],
): readonly string[] {
  if (!testSetId) return targetLocales;
  const testSet = testSets.find(({ id }) => id === testSetId);
  return testSet ? [testSet.targetLocale] : [];
}

/** The model that translates all of the languages today, or undefined when they differ. */
export function sharedModelInUse(
  languages: readonly string[],
  modelInUse: (locale: string) => string | undefined,
): string | undefined {
  const models = new Set(languages.map(modelInUse));
  return models.size === 1 ? [...models][0] : undefined;
}

/**
 * The models to compare: what people picked, or else the model in use against another one. In use is
 * what the workspace translates these languages with, if evals have it.
 */
export function modelsOf(
  picked: Partial<EvalDraft["models"]>,
  start: EvalDraft["models"],
  inUse: string | undefined,
): EvalDraft["models"] {
  const baseline = picked.baseline ?? inUse ?? start.baseline;
  // The start's own candidate can be the model in use.
  const candidate =
    picked.candidate ?? (start.candidate === baseline ? start.baseline : start.candidate);
  return { baseline, candidate };
}

export function findModel(
  groups: readonly { models: readonly ModelOption[] }[],
  key: string,
): ModelOption | undefined {
  return groups.flatMap(({ models }) => models).find((model) => model.key === key);
}
