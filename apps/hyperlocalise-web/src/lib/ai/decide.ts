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
import {
  experimental_decide,
  type Experimental_DecisionModel,
  type Experimental_DecisionQuestion,
  type Experimental_DecisionState,
  type Experimental_DecisionStatePart,
} from "ai";

/** TypeSafe AI's Jev on AI Gateway. Text and JSON state only. */
export const jevModelId = "typesafe-ai/jev";

/** Google's original Gemini decision model on AI Gateway. */
export const geminiDecision1ModelId = "google/gemini-decision-1";

/** Google's latest Gemini decision model on AI Gateway. */
export const geminiDecision2ModelId = "google/gemini-decision-2";

/** Default Gemini decision model. Accepts image state parts. */
export const geminiDecisionModelId = geminiDecision2ModelId;

type DecideOptions<QUESTIONS extends Record<string, Experimental_DecisionQuestion>> = {
  /** A decision model instance or AI Gateway model ID. Defaults to Jev. */
  model?: Experimental_DecisionModel;
  /** A string, a JSON object, or ordered text, JSON, and file parts. */
  state: Experimental_DecisionState;
  questions: QUESTIONS;
  maxRetries?: number;
  abortSignal?: AbortSignal;
  headers?: Record<string, string>;
  providerOptions?: Parameters<typeof experimental_decide<QUESTIONS>>[0]["providerOptions"];
};

/**
 * Answers typed Boolean, Choice, and Score questions against one shared state
 * with AI SDK `experimental_decide`. Throws `Experimental_DecisionRefusalError`
 * when the model refuses any question.
 *
 * See docs/adr/2026-12-07-gemini-decision-model-design.md.
 */
export async function experimentalDecide<
  const QUESTIONS extends Record<string, Experimental_DecisionQuestion>,
>(options: DecideOptions<QUESTIONS>) {
  return experimental_decide({
    ...options,
    model: options.model ?? jevModelId,
  });
}

/**
 * Builds an inline image state part. Gateway forwards image files to the
 * routed decision model; Jev rejects files, so pair this with
 * `geminiDecisionModelId` or another image-capable decision model.
 */
export function imageStatePart(
  data: Uint8Array | string,
  mediaType: `image/${string}`,
  filename?: string,
): Experimental_DecisionStatePart {
  return {
    type: "file",
    mediaType,
    data,
    ...(filename ? { filename } : {}),
  };
}

/**
 * Builds an inline file state part of any media type, such as a video. The Gateway documents
 * only image files for decision state; see the open items in
 * docs/adr/2026-12-07-gemini-decision-model-design.md before relying on other types.
 */
export function fileStatePart(
  data: Uint8Array | string,
  mediaType: string,
  filename?: string,
): Experimental_DecisionStatePart {
  return {
    type: "file",
    mediaType,
    data,
    ...(filename ? { filename } : {}),
  };
}

/** Reports whether decision state carries at least one file part. */
export function hasFileState(state: Experimental_DecisionState): boolean {
  return Array.isArray(state) && state.some((part) => part.type === "file");
}
