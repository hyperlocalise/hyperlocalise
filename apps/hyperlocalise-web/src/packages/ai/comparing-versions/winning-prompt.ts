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
import type { EvalVersion } from "./eval";

/** How many similar translations file translation sends at most (`projecttm.JobExamples`). */
export const JOB_EXAMPLES = 3;

/** What a project tells the model that translates its files. */
export type ProjectPrompt = {
  styleGuide: string;
  /** Whether it sends similar approved translations. */
  examples: boolean;
};

/** What using a prompt changes in a project. What stays as it is is left out. */
export type PromptChanges = Partial<ProjectPrompt>;

const plain = (text: string) => text.replace(/\s+/g, " ").trim();

const only = (targetLocale: string) => `Only when translating into ${targetLocale}:`;

/** Whether the style guide has the instructions for this language, whatever the spacing. */
function hasInstructions(styleGuide: string, instructions: string, targetLocale: string) {
  const guide = plain(styleGuide);
  const wanted = plain(instructions);
  if (guide.includes(`${only(targetLocale)} ${wanted}`)) return true;
  // The same words may be there for other languages only.
  return guide.split(wanted).some((before, index, parts) => {
    return index < parts.length - 1 && !/Only when translating into [\w-]+: $/.test(before);
  });
}

/**
 * What to change so that the project translates files as the prompt that won did, or null when it
 * can't. The style guide counts for every language, so it names the one that was compared, in
 * English like the rest of the prompt.
 */
export function promptChanges(
  project: ProjectPrompt,
  { baseline, candidate }: { baseline: EvalVersion; candidate: EvalVersion },
  targetLocale: string,
): PromptChanges | null {
  if (candidate.basePrompt !== null) return null;
  const changes: PromptChanges = {};
  const instructions = candidate.instructions.trim();
  if (instructions && !hasInstructions(project.styleGuide, instructions, targetLocale)) {
    const forLanguage = `${only(targetLocale)}\n${instructions}`;
    changes.styleGuide = [project.styleGuide.trim(), forLanguage].filter(Boolean).join("\n\n");
  }
  // Without examples in either version, the eval says nothing about them.
  const examples = candidate.exampleCount > 0;
  if ((examples || baseline.exampleCount > 0) && examples !== project.examples) {
    changes.examples = examples;
  }
  return changes;
}
