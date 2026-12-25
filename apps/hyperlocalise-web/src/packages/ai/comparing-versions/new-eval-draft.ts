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
  type NewEval,
  type NewEvalVersion,
} from "./eval";

/** How many strings to pick. go-svc takes 30 to 1,000, and fewer if fewer are approved. */
export const SAMPLE_SIZES = ["100", "300", "1000"] as const;
export const EXAMPLE_COUNTS = ["0", "3", "5", "10"] as const;

/** One of the two versions, as it stands in the dialog. */
export type VersionDraft = {
  /** A version from an earlier eval, or null for the one set up below. */
  savedId: string | null;
  /** The key of a `ModelOption`. */
  model: string;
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
  targetLocale: string | null;
  size: (typeof SAMPLE_SIZES)[number];
  baseline: VersionDraft;
  candidate: VersionDraft;
};

export function emptyVersion(model: string): VersionDraft {
  return {
    savedId: null,
    model,
    exampleCount: "0",
    instructions: "",
    hasOwnPrompt: false,
    basePrompt: "",
    name: "",
  };
}

/** Everything but the name, which doesn't change what a version does. */
function versionSettings(draft: VersionDraft) {
  return {
    model: draft.model,
    basePrompt: draft.hasOwnPrompt ? draft.basePrompt.trim() : null,
    instructions: draft.instructions.trim(),
    exampleCount: Number(draft.exampleCount),
  };
}

export function isSameVersion(left: VersionDraft, right: VersionDraft) {
  if (left.savedId || right.savedId) return left.savedId === right.savedId;
  return JSON.stringify(versionSettings(left)) === JSON.stringify(versionSettings(right));
}

export type VersionProblem = "nameTooLong" | "instructionsTooLong" | "noPrompt" | "promptTooLong";

export function versionProblems(draft: VersionDraft): ReadonlySet<VersionProblem> {
  const problems = new Set<VersionProblem>();
  if (draft.savedId) return problems;
  if (draft.name.trim().length > EVAL_NAME_MAX_LENGTH) problems.add("nameTooLong");
  if (draft.instructions.trim().length > EVAL_PROMPT_MAX_LENGTH)
    problems.add("instructionsTooLong");
  if (draft.hasOwnPrompt && !draft.basePrompt.trim()) problems.add("noPrompt");
  if (draft.hasOwnPrompt && draft.basePrompt.trim().length > EVAL_PROMPT_MAX_LENGTH)
    problems.add("promptTooLong");
  return problems;
}

/** What to start, or null while something is missing. Names are cut to what go-svc takes. */
export function newEvalFrom(
  draft: EvalDraft,
  names: { testSet: string; version: (draft: VersionDraft) => string },
): NewEval | null {
  const { projectId, testSetId, targetLocale } = draft;
  if (!projectId || (!testSetId && !targetLocale)) return null;
  const version = (one: VersionDraft): { id: string } | ({ id: null } & NewEvalVersion) =>
    one.savedId
      ? { id: one.savedId }
      : {
          id: null,
          name: (one.name.trim() || names.version(one)).slice(0, EVAL_NAME_MAX_LENGTH),
          ...versionSettings(one),
        };
  return {
    testSet: testSetId
      ? { id: testSetId }
      : {
          id: null,
          projectId,
          name: names.testSet.slice(0, EVAL_NAME_MAX_LENGTH),
          targetLocale: targetLocale ?? "",
          size: Number(draft.size),
        },
    baseline: version(draft.baseline),
    candidate: version(draft.candidate),
  };
}

/** How many calls to expect at most. A new sample can turn out smaller. */
export function expectedCalls(draft: EvalDraft, testSets: readonly EvalTestSet[]) {
  const testSet = testSets.find(({ id }) => id === draft.testSetId);
  return testSet?.estimatedCalls ?? Number(draft.size) * EVAL_CALLS_PER_STRING;
}

export function findModel(
  groups: readonly { models: readonly ModelOption[] }[],
  key: string,
): ModelOption | undefined {
  return groups.flatMap(({ models }) => models).find((model) => model.key === key);
}
