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
import type { PretranslationPolicy } from "@/lib/projects/pretranslation-policy";
import {
  memoryPrefilledKeys,
  mergeTranslationPrefills,
} from "@/lib/projects/translations/should-retry-same-as-source-prefill";
import { isConfirmableMemoryMatchScore } from "@/lib/translation/memory-match-score";

export type FilePretranslationPlan = {
  /** What `hl run` gets for the locale; the model translates the rest. */
  prefilled: Record<string, string>;
  /** Keys holding the memory's text, which Reports counts as memory work. */
  memoryKeys: string[];
  /**
   * Keys holding the project's saved translation. Reports already counted that work when it was
   * saved, so the job does not record it again.
   */
  projectKeys: string[];
  /** Exact and in-context memory matches saved as approved. */
  approvedKeys: string[];
  /** Approved keys also locked. */
  lockKeys: string[];
  /**
   * The keys left for people: what nothing filled with AI fill off, and the strings whose source
   * text waits for review. They are prefilled with their source so the output file is written
   * without the model, and nothing is saved for them.
   */
  heldKeys: string[];
};

/**
 * How one locale of a file job is filled before the model runs: copied-source HTML cells, then
 * memory matches, then the project's saved translations (a same-as-source draft gives way to the
 * memory). The project's pre-translation policy then decides which exact matches are confirmed
 * and locked, and whether the model fills the rest.
 */
export function planFilePretranslation(input: {
  policy: PretranslationPolicy;
  sourceEntries: Record<string, string>;
  translatableKeys: readonly string[];
  copySourcePrefilled: Record<string, string>;
  tmPrefilled: Record<string, string>;
  /** The memory match score of each key in `tmPrefilled`. */
  tmScores: Record<string, number>;
  projectPrefilled: Record<string, string>;
  retryKeys: readonly string[];
  /** Untranslated keys whose source text waits for review: nothing fills them. */
  waitingKeys: readonly string[];
}): FilePretranslationPlan {
  const waitingKeys = new Set(input.waitingKeys);
  const tmPrefilled = Object.fromEntries(
    Object.entries(input.tmPrefilled).filter(([key]) => !waitingKeys.has(key)),
  );
  const prefilled = {
    ...input.copySourcePrefilled,
    ...mergeTranslationPrefills({
      tmPrefilled,
      projectPrefilled: input.projectPrefilled,
      retryKeys: input.retryKeys,
    }),
  };
  const memoryKeys = memoryPrefilledKeys({ tmPrefilled, merged: prefilled });
  const retryKeys = new Set(input.retryKeys);
  const projectKeys = Object.keys(input.projectPrefilled).filter(
    (key) => !retryKeys.has(key) && prefilled[key] === input.projectPrefilled[key],
  );
  const approvedKeys = input.policy.confirmExactMatches
    ? memoryKeys.filter((key) => isConfirmableMemoryMatchScore(input.tmScores[key] ?? 0))
    : [];
  const lockKeys =
    input.policy.confirmExactMatches && input.policy.lockExactMatches ? approvedKeys : [];
  const heldKeys = input.translatableKeys.filter(
    (key) => !(key in prefilled) && (!input.policy.aiFill || waitingKeys.has(key)),
  );
  for (const key of heldKeys) prefilled[key] = input.sourceEntries[key]!;
  return { prefilled, memoryKeys, projectKeys, approvedKeys, lockKeys, heldKeys };
}
