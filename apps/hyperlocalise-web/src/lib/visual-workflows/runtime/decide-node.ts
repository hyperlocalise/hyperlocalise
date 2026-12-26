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
  Experimental_DecisionRefusalError,
  type Experimental_DecisionQuestion,
  type Experimental_DecisionStatePart,
  type JSONValue,
} from "ai";

import {
  experimentalDecide,
  fileStatePart,
  geminiDecisionModelId,
  jevModelId,
} from "@/lib/ai/decide";
import { extractAiSdkTokenUsage, trackAiCallTokenUsage } from "@/lib/billing/agent-runtime-usage";
import { resolveWorkspaceDecideMediaFlag } from "@/lib/flags/workspace-flags";

import {
  findVisualDecideBranchQuestion,
  resolveVisualDecideBooleanHandle,
  resolveVisualDecideChoiceHandle,
  VISUAL_DECIDE_NO_HANDLE,
  VISUAL_DECIDE_UNCERTAIN_HANDLE,
  VISUAL_DECIDE_YES_HANDLE,
  visualDecideQuestionIsDescribed,
  type VisualDecideConfig,
  type VisualDecideQuestion,
} from "../schema/decide-config";
import type { VisualWorkflowNodeExecutionResult } from "./execution-result";
import { loadWorkflowStoredFile, type LoadedWorkflowStoredFile } from "./file-nodes";
import { WORKFLOW_LIMITS } from "./limits";

/** Inline image size the step sends; the Gateway takes file data inline only. */
export const VISUAL_DECIDE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
/** Inline video size the step sends. */
export const VISUAL_DECIDE_VIDEO_MAX_BYTES = 20 * 1024 * 1024;

const IMAGE_MEDIA_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const VIDEO_MEDIA_TYPES = new Set(["video/mp4", "video/webm", "video/quicktime"]);

/**
 * Billing source for the step's decision model tokens: the workflow AI step's, so Reports
 * count Decide under running automations with the AI Agent step.
 */
export const VISUAL_DECIDE_USAGE_SOURCE = "visual_workflow_ai_step";

type DecideCall = (options: {
  model: string;
  state: Experimental_DecisionStatePart[];
  questions: Record<string, Experimental_DecisionQuestion>;
  maxRetries: number;
  abortSignal: AbortSignal;
  providerOptions: { gateway: { zeroDataRetention: boolean } };
}) => Promise<{
  answers: Record<string, unknown>;
  usage: unknown;
  response: { modelId: string };
}>;

export type VisualDecideNodeDependencies = {
  decide: DecideCall;
  mediaEnabled(input: { organizationId: string }): Promise<boolean>;
  loadFile(input: {
    organizationId: string;
    visualWorkflowId?: string;
    fileId: string;
    maxBytes: number;
    signal?: AbortSignal;
  }): Promise<
    { ok: true; file: LoadedWorkflowStoredFile } | { ok: false; code: string; message: string }
  >;
  trackUsage(input: { organizationId: string; usage: unknown; modelId: string }): Promise<void>;
};

const defaultDependencies: VisualDecideNodeDependencies = {
  decide: (options) => experimentalDecide(options) as ReturnType<DecideCall>,
  mediaEnabled: resolveWorkspaceDecideMediaFlag,
  loadFile: loadWorkflowStoredFile,
  trackUsage: (input) =>
    trackAiCallTokenUsage({
      organizationId: input.organizationId,
      source: VISUAL_DECIDE_USAGE_SOURCE,
      lineItemId: "ai.agent.tokens",
      tokenUsage: extractAiSdkTokenUsage(input.usage),
      modelId: input.modelId,
      // Decision models run on our AI Gateway key; there is no workspace key for them.
      credentialSource: "gateway",
    }),
};

export type VisualDecideNodeInput = {
  organizationId: string;
  visualWorkflowId?: string;
  /** The step's config with its templates resolved and wired `value.<id>` ports set. */
  config: VisualDecideConfig & Record<string, unknown>;
  signal?: AbortSignal;
  dependencies?: VisualDecideNodeDependencies;
};

type Failure = Extract<VisualWorkflowNodeExecutionResult, { ok: false }>;

function failure(code: string, message: string): Failure {
  return { ok: false, error: { code, message } };
}

function isJsonValue(value: unknown): value is JSONValue {
  try {
    return JSON.stringify(value) !== undefined;
  } catch {
    return false;
  }
}

/** A stored file id typed or wired in, or the `fileId` of a File read or upload output. */
function mediaFileId(value: unknown): string | null {
  if (typeof value === "string") return value.trim() || null;
  if (value && typeof value === "object" && "fileId" in value) {
    const fileId = (value as { fileId: unknown }).fileId;
    return typeof fileId === "string" && fileId.trim() ? fileId.trim() : null;
  }
  return null;
}

function hasValue(value: unknown): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  return true;
}

/** The question as the decision model takes it; blank text is left out, not sent empty. */
export function toDecisionQuestion(question: VisualDecideQuestion): Experimental_DecisionQuestion {
  const instructions = question.instructions.trim();
  const base = instructions ? { instructions } : {};
  switch (question.type) {
    case "boolean": {
      const yes = question.trueCriteria?.trim();
      const no = question.falseCriteria?.trim();
      return {
        type: "boolean",
        ...base,
        ...(yes || no ? { criteria: { true: yes || null, false: no || null } } : {}),
      };
    }
    case "choice":
      return {
        type: "choice",
        ...base,
        criteria: Object.fromEntries(
          question.options.map((option) => [option.id, option.description.trim() || null]),
        ),
      };
    case "score":
      return {
        type: "score",
        ...base,
        criteria: question.levels.map((level) => level.description.trim() || null),
      };
  }
}

function probabilityOf(probabilities: unknown, key: string): number | undefined {
  if (!probabilities || typeof probabilities !== "object") return undefined;
  const value = (probabilities as Record<string, unknown>)[key];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/**
 * Each answer as later steps read it: `choice` (yes/no or the option), `value` for Yes/No,
 * `score` for Score, and `probability`, the model's probability for that answer.
 */
export function shapeDecideAnswer(
  question: VisualDecideQuestion,
  raw: unknown,
): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object") return null;
  const answer = raw as Record<string, unknown>;
  switch (question.type) {
    case "boolean": {
      if (typeof answer.probability !== "number") return null;
      const probabilityYes = Math.min(1, Math.max(0, answer.probability));
      const yes = probabilityYes >= 0.5;
      return {
        type: "boolean",
        choice: yes ? VISUAL_DECIDE_YES_HANDLE : VISUAL_DECIDE_NO_HANDLE,
        value: yes,
        probability: yes ? probabilityYes : 1 - probabilityYes,
        probabilityYes,
      };
    }
    case "choice": {
      if (typeof answer.choice !== "string") return null;
      const probability = probabilityOf(answer.probabilities, answer.choice);
      return {
        type: "choice",
        choice: answer.choice,
        ...(probability !== undefined ? { probability } : {}),
      };
    }
    case "score": {
      if (typeof answer.score !== "number") return null;
      const probability = probabilityOf(answer.probabilities, String(answer.score));
      return {
        type: "score",
        score: answer.score,
        ...(probability !== undefined ? { probability } : {}),
      };
    }
  }
}

export async function runVisualDecideNode(
  input: VisualDecideNodeInput,
): Promise<VisualWorkflowNodeExecutionResult> {
  const dependencies = input.dependencies ?? defaultDependencies;
  const { config } = input;

  if (config.questions.length === 0) {
    return failure("decide_question_required", "Add at least one question.");
  }
  if (!config.questions.every(visualDecideQuestionIsDescribed)) {
    return failure(
      "decide_question_incomplete",
      "Each question needs instructions, or for Yes/No, what counts as Yes or No.",
    );
  }

  const timeout = AbortSignal.timeout(WORKFLOW_LIMITS.aiTimeoutMs);
  const abortSignal = input.signal ? AbortSignal.any([input.signal, timeout]) : timeout;

  // Inputs in order, each named, so a question can refer to them by name.
  const state: Experimental_DecisionStatePart[] = [];
  let hasMedia = false;
  let mediaChecked = false;
  for (const decideInput of config.inputs) {
    const value = Object.hasOwn(config, `value.${decideInput.id}`)
      ? config[`value.${decideInput.id}`]
      : decideInput.value;
    if (!hasValue(value)) continue;

    if (decideInput.type === "text") {
      if (typeof value === "string") {
        state.push({ type: "text", text: `${decideInput.name}:\n${value}` });
      } else if (isJsonValue(value)) {
        state.push({ type: "text", text: `${decideInput.name}:` });
        state.push({ type: "json", value });
      } else {
        return failure("decide_invalid_input", `${decideInput.name} is not text or JSON.`);
      }
      continue;
    }

    if (!mediaChecked) {
      mediaChecked = true;
      if (!(await dependencies.mediaEnabled({ organizationId: input.organizationId }))) {
        return failure(
          "decide_media_not_enabled",
          "Image and video inputs are not turned on for this workspace yet.",
        );
      }
    }
    const fileId = mediaFileId(value);
    if (!fileId) {
      return failure(
        "decide_invalid_media",
        `${decideInput.name} must be a stored image or video file.`,
      );
    }
    const loaded = await dependencies.loadFile({
      organizationId: input.organizationId,
      visualWorkflowId: input.visualWorkflowId,
      fileId,
      maxBytes: VISUAL_DECIDE_VIDEO_MAX_BYTES,
      signal: abortSignal,
    });
    if (!loaded.ok) return failure(loaded.code, loaded.message);
    const mediaType = loaded.file.contentType.split(";")[0]!.trim().toLowerCase();
    const isImage = IMAGE_MEDIA_TYPES.has(mediaType);
    if (!isImage && !VIDEO_MEDIA_TYPES.has(mediaType)) {
      return failure(
        "decide_unsupported_media_type",
        `${decideInput.name} must be a PNG, JPEG, WebP or GIF image, or an MP4, WebM or MOV video.`,
      );
    }
    if (isImage && loaded.file.content.byteLength > VISUAL_DECIDE_IMAGE_MAX_BYTES) {
      return failure("file_too_large", `${decideInput.name} is larger than 5 MB.`);
    }
    state.push({ type: "text", text: `${decideInput.name}:` });
    state.push(fileStatePart(loaded.file.content, mediaType, loaded.file.filename));
    hasMedia = true;
  }

  if (state.length === 0) {
    return failure("decide_missing_input", "Give the step at least one input with a value.");
  }

  // Jev is text and JSON only; images and video go to Gemini Decision 1.
  const model = hasMedia ? geminiDecisionModelId : jevModelId;
  const questions = Object.fromEntries(
    config.questions.map((question) => [question.id, toDecisionQuestion(question)]),
  );

  let result: Awaited<ReturnType<DecideCall>>;
  try {
    result = await dependencies.decide({
      model,
      state,
      questions,
      maxRetries: 1,
      abortSignal,
      providerOptions: { gateway: { zeroDataRetention: true } },
    });
  } catch (error) {
    if (Experimental_DecisionRefusalError.isInstance(error)) {
      return failure("decide_refused", "The decision model declined to answer a question.");
    }
    if (abortSignal.aborted) {
      return failure("decide_timed_out", "The decision model did not answer in time.");
    }
    return failure("decide_failed", "The decision model could not answer.");
  }

  // The model that answered, which a Gateway fallback may have changed, is the one billed.
  const answeredBy = result.response.modelId || model;
  await dependencies.trackUsage({
    organizationId: input.organizationId,
    usage: result.usage,
    modelId: answeredBy,
  });

  const answers: Record<string, Record<string, unknown>> = {};
  for (const question of config.questions) {
    const shaped = shapeDecideAnswer(question, result.answers[question.id]);
    if (!shaped) {
      return failure("decide_invalid_answer", "The decision model returned an unusable answer.");
    }
    answers[question.id] = shaped;
  }

  const branch = findVisualDecideBranchQuestion(config);
  if (!branch) {
    return { ok: true, output: { answers, model: answeredBy } };
  }
  const answer = answers[branch.id]!;
  const decision =
    branch.type === "boolean"
      ? resolveVisualDecideBooleanHandle(branch, answer.probabilityYes as number)
      : resolveVisualDecideChoiceHandle(
          branch,
          answer.choice as string,
          answer.probability as number | undefined,
        );
  return {
    ok: true,
    output: {
      answers,
      model: answeredBy,
      decision,
      uncertain: decision === VISUAL_DECIDE_UNCERTAIN_HANDLE,
    },
    switchCase: decision,
  };
}
