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
import { z } from "zod";

import { LaraClient } from "@/lib/providers/lara/lara-client";
import type { LaraReasoningEffort } from "@/lib/providers/lara/lara-engines";
import { LaraError } from "@/lib/providers/lara/lara-error";

/*
 * Lara's two ways to judge a translation, for the trial in this folder only. Paths and fields match
 * the official Node SDK 1.20.0. See https://developers.laratranslate.com/docs/evaluate.
 */

const EVALUATE_PATH = "/v2/evaluate";
const QUALITY_ESTIMATION_PATH = "/v2/detect/quality-estimation";
/** Lara's limit for the translations of one text. */
export const LARA_EVALUATE_MAX_CANDIDATES = 4;

/**
 * Lara quotes about 5 seconds, 30 seconds and 2 minutes. Node ends a request that got no answer
 * after 5 minutes, so high stays below that.
 */
const EVALUATE_TIMEOUT_MS: Record<LaraReasoningEffort, number> = {
  low: 60_000,
  medium: 180_000,
  high: 290_000,
};

const verdictSchema = z.enum(["PASS", "FAIL", "UNKNOWN"]);
/** `UNKNOWN` means Lara's two judges disagreed. */
export type LaraVerdict = z.infer<typeof verdictSchema>;

const evaluateResponseSchema = z.object({
  results: z
    .array(
      z.discriminatedUnion("status", [
        z.object({ status: z.literal("fail") }),
        z.object({
          status: z.literal("completed"),
          translations: z.record(z.string(), z.object({ verdict: verdictSchema })),
          explanation: z.string(),
        }),
      ]),
    )
    .length(1),
});
const scoreSchema = z.object({ score: z.number() });

type Languages = { source: string; target: string };

export class LaraJudgeClient extends LaraClient {
  /**
   * Judges up to four translations of one text, keyed by a name the judges may see. Memories and
   * glossaries are off. Null when Lara could not judge the text, which is not a `FAIL` verdict.
   * Never repeats a request on its own: Lara may charge each one.
   */
  async evaluate(
    input: Languages & {
      text: string;
      translations: Record<string, string>;
      effort: LaraReasoningEffort;
    },
  ): Promise<{ verdicts: Record<string, LaraVerdict>; explanation: string } | null> {
    const names = Object.keys(input.translations);
    const body = await this.requestOnce(
      "POST",
      `${EVALUATE_PATH}?reasoning_effort=${input.effort}`,
      {
        source: input.text,
        source_language: input.source,
        target_language: input.target,
        translations: Object.fromEntries(
          names.map((name) => [name, { translation: input.translations[name] }]),
        ),
        adapt_to: [],
        glossaries: [],
      },
      {},
      undefined,
      EVALUATE_TIMEOUT_MS[input.effort],
    );
    const parsed = evaluateResponseSchema.safeParse(body);
    if (!parsed.success) throw new LaraError("mt_upstream_error", "Lara returned no evaluation");
    const [result] = parsed.data.results;
    if (result?.status !== "completed") return null;
    const verdicts: Record<string, LaraVerdict> = {};
    for (const name of names) {
      const verdict = result.translations[name]?.verdict;
      if (!verdict) throw new LaraError("mt_upstream_error", "Lara left out a translation");
      verdicts[name] = verdict;
    }
    return { verdicts, explanation: result.explanation };
  }

  /** Lara's quality estimation score for each translation of one text. Higher is better. */
  async qualityScores(
    input: Languages & { text: string; translations: string[] },
  ): Promise<number[]> {
    const body = await this.requestOnce(
      "POST",
      QUALITY_ESTIMATION_PATH,
      {
        source: input.source,
        target: input.target,
        sentence: input.translations.map(() => input.text),
        translation: input.translations,
      },
      {},
    );
    const parsed = z.array(scoreSchema).length(input.translations.length).safeParse(body);
    if (!parsed.success) throw new LaraError("mt_upstream_error", "Lara returned no scores");
    return parsed.data.map(({ score }) => score);
  }
}
