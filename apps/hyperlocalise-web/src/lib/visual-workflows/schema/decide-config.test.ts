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
import { describe, expect, it } from "vite-plus/test";

import { createDefaultConfig } from "../catalog/node-catalog";
import { getWorkflowInputFields, getWorkflowOutputFields } from "../catalog/node-contracts";
import { selectNextEdges } from "../runtime/graph-index";
import { compileVisualWorkflowV3Definition } from "../validation/compile-workflow-v3";
import {
  getAllowedExecutionSourceHandles,
  getPrimaryExecutionSourceHandle,
} from "../validation/execution-handles";
import {
  createVisualDecideMockOutput,
  resolveVisualDecideBooleanHandle,
  resolveVisualDecideChoiceHandle,
  visualDecideBranchHandles,
  type VisualDecideConfig,
  type VisualDecideQuestion,
} from "./decide-config";
import { visualNodeConfigSchema } from "./definition-schema";
import type { CanonicalVisualWorkflowEdge, CanonicalVisualWorkflowNode } from "./types";
import { VISUAL_WORKFLOW_SCHEMA_V3_VERSION } from "./types";

const INPUT_ID = "8f0c2a4e-5b1d-4c3a-9e7f-1a2b3c4d5e01";

const yesNo: Extract<VisualDecideQuestion, { type: "boolean" }> = {
  id: "approved",
  type: "boolean",
  instructions: "Is the image ready to publish?",
};

const contentType: Extract<VisualDecideQuestion, { type: "choice" }> = {
  id: "content_type",
  type: "choice",
  instructions: "What kind of copy is this?",
  options: [
    { id: "ui", description: "Interface text", threshold: 0.7 },
    { id: "marketing", description: "Marketing copy" },
    { id: "legal", description: "Legal text", threshold: 0.9 },
  ],
};

const urgency: Extract<VisualDecideQuestion, { type: "score" }> = {
  id: "urgency",
  type: "score",
  instructions: "How urgent is this request?",
  levels: [{ description: "Low" }, { description: "Medium" }, { description: "High" }],
};

function config(overrides: Partial<VisualDecideConfig> = {}): VisualDecideConfig {
  return {
    kind: "ai.decide",
    inputs: [{ id: INPUT_ID, name: "Content", type: "text", value: "{{ trigger.text }}" }],
    questions: [yesNo, contentType, urgency],
    ...overrides,
  };
}

function node(decide: VisualDecideConfig): CanonicalVisualWorkflowNode {
  return { id: "decide", type: "ai.decide", config: decide };
}

function issueMessages(value: unknown): string[] {
  const parsed = visualNodeConfigSchema.safeParse(value);
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
}

describe("Decide node schema", () => {
  it("accepts the default config, which a new step saves before it is filled in", () => {
    const decide = createDefaultConfig("ai.decide");
    expect(decide).toMatchObject({ kind: "ai.decide", branchOn: "approved" });
    expect(visualNodeConfigSchema.safeParse(decide).success).toBe(true);
  });

  it("accepts each question type", () => {
    expect(visualNodeConfigSchema.safeParse(config({ branchOn: "content_type" })).success).toBe(
      true,
    );
  });

  it("rejects ids that are reserved, unsafe for output paths or repeated", () => {
    expect(issueMessages(config({ questions: [{ ...yesNo, id: "uncertain" }] }))).toContain(
      "reserved_decide_id",
    );
    expect(issueMessages(config({ questions: [{ ...yesNo, id: "Has Space" }] }))).toContain(
      "invalid_decide_id",
    );
    expect(issueMessages(config({ questions: [yesNo, { ...yesNo }] }))).toContain(
      "duplicate_decide_question_id",
    );
    expect(
      issueMessages(
        config({
          questions: [
            {
              ...contentType,
              options: [
                { id: "ui", description: "" },
                { id: "ui", description: "" },
              ],
            },
          ],
        }),
      ),
    ).toContain("duplicate_decide_option_id");
  });

  it("branches only on a question that exists and is not a Score", () => {
    expect(issueMessages(config({ branchOn: "missing" }))).toContain(
      "unknown_decide_branch_question",
    );
    expect(issueMessages(config({ branchOn: "urgency" }))).toContain("decide_score_cannot_branch");
  });

  it("keeps Yes/No thresholds between 0.5 and 1", () => {
    expect(
      visualNodeConfigSchema.safeParse(config({ questions: [{ ...yesNo, yesThreshold: 0.4 }] }))
        .success,
    ).toBe(false);
  });
});

describe("Decide node handles", () => {
  it("has yes, no and uncertain outputs when it branches on a Yes/No question", () => {
    const decide = config({ branchOn: "approved" });
    expect(visualDecideBranchHandles(decide)).toEqual(["yes", "no", "uncertain"]);
    expect(getAllowedExecutionSourceHandles({ type: "ai.decide", config: decide })).toEqual([
      "yes",
      "no",
      "uncertain",
    ]);
    expect(getPrimaryExecutionSourceHandle({ type: "ai.decide", config: decide })).toBe("yes");
  });

  it("has one output per option plus uncertain, and error when failures branch", () => {
    const decide = config({ branchOn: "content_type", onError: "branch" });
    expect(getAllowedExecutionSourceHandles({ type: "ai.decide", config: decide })).toEqual([
      "ui",
      "marketing",
      "legal",
      "uncertain",
      "error",
    ]);
  });

  it("leaves by its ordinary output when no question branches", () => {
    expect(getAllowedExecutionSourceHandles({ type: "ai.decide", config: config() })).toEqual([
      null,
      "success",
    ]);
  });
});

describe("Decide branch rules", () => {
  it("takes the more likely Yes/No answer when it reaches its threshold", () => {
    const strict = { ...yesNo, yesThreshold: 0.8, noThreshold: 0.9 };
    expect(resolveVisualDecideBooleanHandle(yesNo, 0.5)).toBe("yes");
    expect(resolveVisualDecideBooleanHandle(yesNo, 0.49)).toBe("no");
    expect(resolveVisualDecideBooleanHandle(strict, 0.85)).toBe("yes");
    expect(resolveVisualDecideBooleanHandle(strict, 0.72)).toBe("uncertain");
    expect(resolveVisualDecideBooleanHandle(strict, 0.05)).toBe("no");
    expect(resolveVisualDecideBooleanHandle(strict, 0.15)).toBe("uncertain");
  });

  it("checks a Choice answer against its option's threshold", () => {
    expect(resolveVisualDecideChoiceHandle(contentType, "ui", 0.75)).toBe("ui");
    expect(resolveVisualDecideChoiceHandle(contentType, "ui", 0.6)).toBe("uncertain");
    // No threshold: the option always takes its answer, with or without a probability.
    expect(resolveVisualDecideChoiceHandle(contentType, "marketing", undefined)).toBe("marketing");
    // A threshold with no probability cannot be checked.
    expect(resolveVisualDecideChoiceHandle(contentType, "legal", undefined)).toBe("uncertain");
    expect(resolveVisualDecideChoiceHandle(contentType, "other", 0.99)).toBe("uncertain");
  });
});

describe("Decide node contract", () => {
  it("takes one optional input per configured input", () => {
    expect(getWorkflowInputFields(node(config()))).toEqual([
      { name: `value.${INPUT_ID}`, type: "unknown", required: false },
    ]);
  });

  it("gives typed answer outputs for each question", () => {
    const fields = getWorkflowOutputFields(node(config({ branchOn: "approved" })));
    expect(fields).toEqual(
      expect.arrayContaining([
        { path: "decision", type: "string", optional: false },
        { path: "uncertain", type: "boolean", optional: false },
        { path: "answers.approved.choice", type: "string", optional: false },
        { path: "answers.approved.value", type: "boolean", optional: false },
        { path: "answers.approved.probability", type: "number", optional: false },
        { path: "answers.content_type.choice", type: "string", optional: false },
        { path: "answers.content_type.probability", type: "number", optional: true },
        { path: "answers.urgency.score", type: "number", optional: false },
      ]),
    );
  });

  it("mocks answers that agree with the handle they pick", () => {
    expect(createVisualDecideMockOutput(config({ branchOn: "content_type" }))).toMatchObject({
      decision: "ui",
      uncertain: false,
      answers: {
        approved: { choice: "yes", value: true, probability: 0.9 },
        content_type: { choice: "ui", probability: 0.9 },
        urgency: { score: 2 },
      },
    });
  });
});

describe("Decide edge selection", () => {
  const edge = (target: string, sourceHandle: string | null): CanonicalVisualWorkflowEdge => ({
    id: `decide-${sourceHandle}-${target}`,
    source: "decide",
    target,
    sourceHandle,
    targetHandle: null,
  });
  const branching = [edge("ship", "yes"), edge("fix", "no"), edge("check", "uncertain")];
  const select = (switchCase: string | null, outgoing: CanonicalVisualWorkflowEdge[] = branching) =>
    selectNextEdges({
      nodeType: "ai.decide",
      branchResult: null,
      switchCase,
      useErrorBranch: false,
      outgoing,
    }).map((entry) => entry.target);

  it("follows only the handle the answer picked", () => {
    expect(select("no")).toEqual(["fix"]);
    expect(select("uncertain")).toEqual(["check"]);
  });

  it("takes Uncertain, never every branch, when a failed step continues", () => {
    expect(select(null)).toEqual(["check"]);
  });

  it("follows the ordinary output of a step that does not branch", () => {
    expect(select(null, [edge("next", null)])).toEqual(["next"]);
  });
});

describe("Decide compile checks", () => {
  function compile(decide: VisualDecideConfig) {
    return compileVisualWorkflowV3Definition({
      schemaVersion: VISUAL_WORKFLOW_SCHEMA_V3_VERSION,
      name: "Decide",
      nodes: [
        { id: "trigger", type: "trigger.manual", config: { kind: "trigger.manual" } },
        node(decide),
      ],
      edges: [
        {
          id: "trigger-decide",
          kind: "execution",
          source: "trigger",
          target: "decide",
          sourcePortId: "success",
          targetPortId: "input",
        },
      ],
      editor: { positions: {} },
    }).issues.filter((issue) => issue.nodeId === "decide");
  }

  it("passes a described question with an input that has a value", () => {
    expect(compile(config())).toEqual([]);
  });

  it("asks for instructions and an input with a value", () => {
    expect(
      compile(
        config({
          inputs: [{ id: INPUT_ID, name: "Content", type: "text", value: " " }],
          questions: [{ ...yesNo, instructions: "" }],
        }),
      ).map((issue) => issue.field),
    ).toEqual(["questions", "inputs"]);
  });

  it("accepts a Yes/No question described only by what counts as Yes", () => {
    expect(
      compile(config({ questions: [{ ...yesNo, instructions: "", trueCriteria: "Ready" }] })),
    ).toEqual([]);
  });
});
