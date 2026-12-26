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

/**
 * What a file job does with one answer from the model:
 * - `accept`: it passed the checks and is saved.
 * - `retry`: it breaks a glossary term or a custom placeholder, so the model translates it again.
 * - `review`: its retry still breaks a glossary term only. A correctly inflected term reads as
 *   missing, so it is saved for review and kept out of translation memory.
 * - `hold`: the same, in a project with Strict terminology: the string is left empty for people.
 * - `reject`: it breaks a custom placeholder and asking again would give the same answer. The
 *   string is reported as failed.
 */
export type FileTranslationAnswerOutcome = "accept" | "retry" | "review" | "hold" | "reject";

export function fileTranslationAnswerOutcome(input: {
  glossaryFailureCount: number;
  placeholderMismatch: boolean;
  /** Whether an earlier answer for this string already broke a glossary term. */
  glossaryRetried: boolean;
  strictTerminology: boolean;
  /** A machine translation engine's answer. It takes no feedback, so it is never asked again. */
  finalAnswer?: boolean;
}): FileTranslationAnswerOutcome {
  if (input.placeholderMismatch) return input.finalAnswer ? "reject" : "retry";
  if (input.glossaryFailureCount === 0) return "accept";
  if (!input.glossaryRetried && !input.finalAnswer) return "retry";
  return input.strictTerminology ? "hold" : "review";
}
