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
import { fuzzyScore } from "@ui-sdk/core/text-match";

import type { CommandMenuCommand } from "./command-menu-store";

/** Below this the letters only match scattered across the text, which reads as noise. */
const MIN_SCORE = 0.2;
const KEYWORD_WEIGHT = 0.95;
/** Every word matched, but in different places ("dark theme" for Theme › Dark). */
const SPLIT_WORDS_WEIGHT = 0.7;

function bestScore(command: CommandMenuCommand, context: string, query: string) {
  const label = fuzzyScore(command.label, query);
  const keywords = (command.keywords ?? []).map(
    (keyword) => fuzzyScore(keyword, query) * KEYWORD_WEIGHT,
  );
  return Math.max(label, ...keywords, fuzzyScore(`${context} ${command.label}`, query) * 0.9);
}

/**
 * How well a command matches the typed text, from 0 (hidden) to 1. The label counts most, then
 * keywords, then the label with its section or page name in front. Words may match in any order.
 */
export function scoreCommand(command: CommandMenuCommand, context: string, query: string): number {
  const words = query.trim().split(/\s+/);
  const whole = bestScore(command, context, query.trim());
  const split =
    words.length > 1
      ? Math.min(
          ...words.map((word) => {
            const score = Math.max(bestScore(command, context, word), fuzzyScore(context, word));
            return score >= MIN_SCORE ? score : 0;
          }),
        ) * SPLIT_WORDS_WEIGHT
      : 0;
  const score = Math.max(whole, split);
  return score >= MIN_SCORE ? score : 0;
}

/** Keeps the commands that match and puts the best first, for a `search` over a loaded list. */
export function matchCommands(
  commands: readonly CommandMenuCommand[],
  context: string,
  query: string,
): CommandMenuCommand[] {
  return commands
    .map((command) => ({ command, score: scoreCommand(command, context, query) }))
    .filter(({ score }) => score > 0)
    .sort((left, right) => right.score - left.score)
    .map(({ command }) => command);
}
