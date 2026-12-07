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

/**
 * The Decide node: typed Yes/No, Choice and Score questions over text, images and video,
 * answered by a decision model with probabilities. One question may branch the workflow.
 *
 * Shared by the schema, the runtime, the compiler and the editor, so it imports nothing that
 * runs only on the server or only in the browser.
 */

export const VISUAL_DECIDE_QUESTION_TYPES = ["boolean", "choice", "score"] as const;
export type VisualDecideQuestionType = (typeof VISUAL_DECIDE_QUESTION_TYPES)[number];

/** `text` sends the value as text or JSON; `media` loads a stored image or video file. */
export const VISUAL_DECIDE_INPUT_TYPES = ["text", "media"] as const;
export type VisualDecideInputType = (typeof VISUAL_DECIDE_INPUT_TYPES)[number];

export const VISUAL_DECIDE_YES_HANDLE = "yes";
export const VISUAL_DECIDE_NO_HANDLE = "no";
export const VISUAL_DECIDE_UNCERTAIN_HANDLE = "uncertain";

/** Output handles and branch words a question or option id may not take. */
export const VISUAL_DECIDE_RESERVED_IDS: ReadonlySet<string> = new Set([
  VISUAL_DECIDE_YES_HANDLE,
  VISUAL_DECIDE_NO_HANDLE,
  VISUAL_DECIDE_UNCERTAIN_HANDLE,
  "success",
  "error",
  "default",
  "true",
  "false",
]);

export const VISUAL_DECIDE_LIMITS = {
  inputs: 8,
  questions: 8,
  options: 12,
  minOptions: 2,
  levels: 11,
  minLevels: 2,
  idLength: 48,
  nameLength: 128,
  instructionsLength: 4_000,
  criteriaLength: 1_000,
  valueLength: 20_000,
} as const;

/** The default boolean threshold: the more likely side wins with no Uncertain band. */
export const VISUAL_DECIDE_DEFAULT_BOOLEAN_THRESHOLD = 0.5;

/** Question and option ids become output paths (`answers.<id>`) and handle ids. */
export const VISUAL_DECIDE_ID_PATTERN = /^[a-z][a-z0-9_]*$/;

export type VisualDecideInput = {
  id: string;
  name: string;
  type: VisualDecideInputType;
  /** Template text, such as `{{ nodes.file_read.fileId }}`; a wired `value.<id>` port wins. */
  value: string;
};

export type VisualDecideChoiceOption = {
  id: string;
  description: string;
  /** Least probability for this option's handle; below it the answer goes to Uncertain. */
  threshold?: number;
};

export type VisualDecideScoreLevel = {
  description: string;
};

export type VisualDecideQuestion =
  | {
      id: string;
      type: "boolean";
      instructions: string;
      /** What counts as Yes. */
      trueCriteria?: string;
      /** What counts as No. */
      falseCriteria?: string;
      /** Least probability of Yes for the Yes handle, from 0.5 to 1. */
      yesThreshold?: number;
      /** Least probability of No for the No handle, from 0.5 to 1. */
      noThreshold?: number;
    }
  | {
      id: string;
      type: "choice";
      instructions: string;
      options: VisualDecideChoiceOption[];
    }
  | {
      id: string;
      type: "score";
      instructions: string;
      /** Ordered from the lowest score (0) to the highest. */
      levels: VisualDecideScoreLevel[];
    };

export type VisualDecideConfig = {
  kind: "ai.decide";
  inputs: VisualDecideInput[];
  questions: VisualDecideQuestion[];
  /** The Yes/No or Choice question whose answer picks the output handle. */
  branchOn?: string;
  onError?: "stop" | "continue" | "branch";
};

const decideIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(VISUAL_DECIDE_LIMITS.idLength)
  .regex(VISUAL_DECIDE_ID_PATTERN, "invalid_decide_id")
  .refine((id) => !VISUAL_DECIDE_RESERVED_IDS.has(id), "reserved_decide_id");

const instructionsSchema = z.string().max(VISUAL_DECIDE_LIMITS.instructionsLength);
const criteriaSchema = z.string().max(VISUAL_DECIDE_LIMITS.criteriaLength);
const booleanThresholdSchema = z.number().min(0.5).max(1);

export const visualDecideInputSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(VISUAL_DECIDE_LIMITS.nameLength),
  type: z.enum(VISUAL_DECIDE_INPUT_TYPES),
  value: z.string().max(VISUAL_DECIDE_LIMITS.valueLength),
});

export const visualDecideQuestionSchema = z.discriminatedUnion("type", [
  z.object({
    id: decideIdSchema,
    type: z.literal("boolean"),
    instructions: instructionsSchema,
    trueCriteria: criteriaSchema.optional(),
    falseCriteria: criteriaSchema.optional(),
    yesThreshold: booleanThresholdSchema.optional(),
    noThreshold: booleanThresholdSchema.optional(),
  }),
  z.object({
    id: decideIdSchema,
    type: z.literal("choice"),
    instructions: instructionsSchema,
    options: z
      .array(
        z.object({
          id: decideIdSchema,
          description: criteriaSchema,
          threshold: z.number().min(0).max(1).optional(),
        }),
      )
      .min(VISUAL_DECIDE_LIMITS.minOptions)
      .max(VISUAL_DECIDE_LIMITS.options),
  }),
  z.object({
    id: decideIdSchema,
    type: z.literal("score"),
    instructions: instructionsSchema,
    levels: z
      .array(z.object({ description: criteriaSchema }))
      .min(VISUAL_DECIDE_LIMITS.minLevels)
      .max(VISUAL_DECIDE_LIMITS.levels),
  }),
]);

/** Rules that span fields: unique ids, a branch question that exists and can branch. */
export function refineVisualDecideConfig(
  config: Pick<VisualDecideConfig, "inputs" | "questions" | "branchOn">,
  context: z.RefinementCtx,
) {
  const inputIds = new Set<string>();
  const inputNames = new Set<string>();
  config.inputs.forEach((input, index) => {
    if (inputIds.has(input.id)) {
      context.addIssue({
        code: "custom",
        path: ["inputs", index, "id"],
        message: "duplicate_decide_input_id",
      });
    }
    if (inputNames.has(input.name)) {
      context.addIssue({
        code: "custom",
        path: ["inputs", index, "name"],
        message: "duplicate_decide_input_name",
      });
    }
    inputIds.add(input.id);
    inputNames.add(input.name);
  });

  const questionIds = new Set<string>();
  config.questions.forEach((question, index) => {
    if (questionIds.has(question.id)) {
      context.addIssue({
        code: "custom",
        path: ["questions", index, "id"],
        message: "duplicate_decide_question_id",
      });
    }
    questionIds.add(question.id);
    if (question.type === "choice") {
      const optionIds = new Set<string>();
      question.options.forEach((option, optionIndex) => {
        if (optionIds.has(option.id)) {
          context.addIssue({
            code: "custom",
            path: ["questions", index, "options", optionIndex, "id"],
            message: "duplicate_decide_option_id",
          });
        }
        optionIds.add(option.id);
      });
    }
  });

  if (config.branchOn !== undefined) {
    const branch = config.questions.find((question) => question.id === config.branchOn);
    if (!branch) {
      context.addIssue({
        code: "custom",
        path: ["branchOn"],
        message: "unknown_decide_branch_question",
      });
    } else if (branch.type === "score") {
      context.addIssue({
        code: "custom",
        path: ["branchOn"],
        message: "decide_score_cannot_branch",
      });
    }
  }
}

export function findVisualDecideBranchQuestion(
  config: Pick<VisualDecideConfig, "questions" | "branchOn">,
): Extract<VisualDecideQuestion, { type: "boolean" | "choice" }> | null {
  if (config.branchOn === undefined) return null;
  const question = config.questions.find((entry) => entry.id === config.branchOn);
  return question && question.type !== "score" ? question : null;
}

/**
 * Whether a question says what to judge. The decision model needs instructions, or for Yes/No
 * at least one of what counts as Yes or No. Checked when the workflow compiles, not in the
 * schema, so a new step can be saved before it is filled in.
 */
export function visualDecideQuestionIsDescribed(question: VisualDecideQuestion): boolean {
  if (question.instructions.trim()) return true;
  if (question.type === "boolean") {
    return Boolean(question.trueCriteria?.trim() || question.falseCriteria?.trim());
  }
  return false;
}

/** The output handles of a branching Decide node, or null when no question branches. */
export function visualDecideBranchHandles(
  config: Pick<VisualDecideConfig, "questions" | "branchOn">,
): string[] | null {
  const question = findVisualDecideBranchQuestion(config);
  if (!question) return null;
  return question.type === "boolean"
    ? [VISUAL_DECIDE_YES_HANDLE, VISUAL_DECIDE_NO_HANDLE, VISUAL_DECIDE_UNCERTAIN_HANDLE]
    : [...question.options.map((option) => option.id), VISUAL_DECIDE_UNCERTAIN_HANDLE];
}

/**
 * Picks the handle for a Yes/No answer. The more likely side wins when its probability reaches
 * that side's threshold; otherwise the answer is Uncertain.
 */
export function resolveVisualDecideBooleanHandle(
  question: Extract<VisualDecideQuestion, { type: "boolean" }>,
  probabilityYes: number,
): string {
  if (probabilityYes >= 0.5) {
    const threshold = question.yesThreshold ?? VISUAL_DECIDE_DEFAULT_BOOLEAN_THRESHOLD;
    return probabilityYes >= threshold ? VISUAL_DECIDE_YES_HANDLE : VISUAL_DECIDE_UNCERTAIN_HANDLE;
  }
  const threshold = question.noThreshold ?? VISUAL_DECIDE_DEFAULT_BOOLEAN_THRESHOLD;
  return 1 - probabilityYes >= threshold ? VISUAL_DECIDE_NO_HANDLE : VISUAL_DECIDE_UNCERTAIN_HANDLE;
}

/**
 * Picks the handle for a Choice answer. An option with no threshold always takes its answer.
 * An option with a threshold needs a probability at or above it; with no probability from the
 * model the answer cannot be checked, so it is Uncertain.
 */
export function resolveVisualDecideChoiceHandle(
  question: Extract<VisualDecideQuestion, { type: "choice" }>,
  choice: string,
  probability: number | undefined,
): string {
  const option = question.options.find((entry) => entry.id === choice);
  if (!option) return VISUAL_DECIDE_UNCERTAIN_HANDLE;
  if (option.threshold === undefined) return option.id;
  if (probability === undefined) return VISUAL_DECIDE_UNCERTAIN_HANDLE;
  return probability >= option.threshold ? option.id : VISUAL_DECIDE_UNCERTAIN_HANDLE;
}

/** Output paths for each question's answer, as later steps read them. */
export function visualDecideAnswerOutputs(
  question: VisualDecideQuestion,
): { path: string; type: "string" | "number" | "boolean"; optional: boolean }[] {
  const base = `answers.${question.id}`;
  switch (question.type) {
    case "boolean":
      return [
        { path: `${base}.choice`, type: "string", optional: false },
        { path: `${base}.value`, type: "boolean", optional: false },
        { path: `${base}.probability`, type: "number", optional: false },
      ];
    case "choice":
      return [
        { path: `${base}.choice`, type: "string", optional: false },
        { path: `${base}.probability`, type: "number", optional: true },
      ];
    case "score":
      return [
        { path: `${base}.score`, type: "number", optional: false },
        { path: `${base}.probability`, type: "number", optional: true },
      ];
  }
}

const MOCK_PROBABILITY = 0.9;

/**
 * A test run's stand-in answer: Yes, the first option or the top score, each at 0.9, with the
 * handle those answers pick. Steps after the Decide node see the same shape as a live run.
 */
export function createVisualDecideMockOutput(
  config: Pick<VisualDecideConfig, "questions" | "branchOn">,
): Record<string, unknown> {
  const answers: Record<string, Record<string, unknown>> = {};
  for (const question of config.questions) {
    switch (question.type) {
      case "boolean":
        answers[question.id] = {
          type: "boolean",
          choice: VISUAL_DECIDE_YES_HANDLE,
          value: true,
          probability: MOCK_PROBABILITY,
        };
        break;
      case "choice":
        answers[question.id] = {
          type: "choice",
          choice: question.options[0]?.id ?? "",
          probability: MOCK_PROBABILITY,
        };
        break;
      case "score":
        answers[question.id] = {
          type: "score",
          score: Math.max(0, question.levels.length - 1),
          probability: MOCK_PROBABILITY,
        };
        break;
    }
  }
  const branch = findVisualDecideBranchQuestion(config);
  if (!branch) return { answers, model: "mock" };
  const decision =
    branch.type === "boolean"
      ? resolveVisualDecideBooleanHandle(branch, MOCK_PROBABILITY)
      : resolveVisualDecideChoiceHandle(
          branch,
          String(answers[branch.id]?.choice),
          MOCK_PROBABILITY,
        );
  return {
    answers,
    model: "mock",
    decision,
    uncertain: decision === VISUAL_DECIDE_UNCERTAIN_HANDLE,
  };
}

export function createVisualDecideInputId(): string {
  return crypto.randomUUID();
}

export function createDefaultVisualDecideConfig(): VisualDecideConfig {
  return {
    kind: "ai.decide",
    inputs: [{ id: createVisualDecideInputId(), name: "Content", type: "text", value: "" }],
    questions: [
      {
        id: "approved",
        type: "boolean",
        instructions: "",
        trueCriteria: "",
        falseCriteria: "",
      },
    ],
    branchOn: "approved",
    onError: "stop",
  };
}
