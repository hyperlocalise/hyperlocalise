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
import { describe, expect, it, vi } from "vite-plus/test";

import { isErr, isOk } from "@/lib/primitives/result/results";

import { mqmDimensions } from "@/packages/qa/setting-checks/mqm";
import {
  buildQualityDecisionQuestions,
  buildQualityDecisionState,
  classifyQualityBatch,
  parseQualityDecision,
  planQualityDecisionBatches,
  QE_DECISION_BATCH_SIZE,
  QE_DECISION_MAX_STATE_BYTES,
  QE_DECISION_QUESTIONS_PER_SEGMENT,
  QE_VISUAL_MAX_IMAGES_PER_BATCH,
  qeDecisionSegmentStateBytes,
  qeNeedsExplanation,
  qeScoreForLevel,
  qualityDecisionModel,
  unexplainedQeErrors,
  type QeDecide,
  type QeDecisionSegment,
  type QeVisualContext,
} from "./quality-decision";

function visual(screenshotId: string): QeVisualContext {
  return {
    data: new Uint8Array([1, 2, 3]),
    mediaType: "image/png",
    screenshotId,
    marker: null,
    figmaFrame: null,
  };
}

const segments: QeDecisionSegment[] = [
  { id: "t1", sourceText: "Save", targetText: "Speichern" },
  { id: "t2", sourceText: "Take 2 tablets", targetText: "Nehmen Sie 3 Tabletten" },
];
const batch = { sourceLocale: "en", targetLocale: "de-DE", domain: "general" as const, segments };

describe("qeScoreForLevel", () => {
  it("maps level indexes onto the 0–100 scale and interpolates between them", () => {
    expect(qeScoreForLevel(0)).toBe(25);
    expect(qeScoreForLevel(4)).toBe(97);
    expect(qeScoreForLevel(2.5)).toBe(82);
    expect(qeScoreForLevel(-1)).toBe(25);
    expect(qeScoreForLevel(9)).toBe(97);
    expect(qeScoreForLevel(Number.NaN)).toBe(0);
  });
});

describe("buildQualityDecisionQuestions", () => {
  it("asks quality, severity and one Yes/No per MQM dimension for every segment", () => {
    const questions = buildQualityDecisionQuestions(batch);
    expect(Object.keys(questions)).toHaveLength(
      segments.length * QE_DECISION_QUESTIONS_PER_SEGMENT,
    );
    expect(questions.s0_quality).toMatchObject({ type: "score" });
    expect(questions.s1_severity).toMatchObject({ type: "choice" });
    for (const dimension of mqmDimensions) {
      expect(questions[`s1_${dimension}`]).toMatchObject({ type: "boolean" });
    }
  });

  it("keeps a full batch under the decision model's 1,000 questions", () => {
    expect(QE_DECISION_BATCH_SIZE * QE_DECISION_QUESTIONS_PER_SEGMENT).toBeLessThan(1000);
  });

  it("adds the domain's guidance to the quality question", () => {
    const questions = buildQualityDecisionQuestions({ ...batch, domain: "medical" });
    expect(questions.s0_quality!.instructions).toContain("dosage");
  });
});

describe("buildQualityDecisionState", () => {
  it("sends each screenshot once and names it on the segments bound to it", () => {
    const state = buildQualityDecisionState({
      ...batch,
      segments: [
        { ...segments[0]!, visual: visual("a") },
        { ...segments[1]!, visual: visual("a") },
      ],
    });
    expect(state.filter((part) => part.type === "file")).toHaveLength(1);
    const json = state.find((part) => part.type === "json") as unknown as {
      value: Array<{ screenshot?: string }>;
    };
    expect(json.value.map((row) => row.screenshot)).toEqual(["screenshot 1", "screenshot 1"]);
  });
});

describe("parseQualityDecision", () => {
  it("reads the expected level, severity and the flagged dimensions most likely first", () => {
    const parsed = parseQualityDecision(
      {
        s0_quality: { type: "score", score: 1, probabilities: { "0": 0.5, "1": 0.5 } },
        s0_severity: { type: "choice", choice: "major" },
        s0_accuracy: { type: "boolean", probability: 0.6 },
        s0_terminology: { type: "boolean", probability: 0.95 },
        s0_style: { type: "boolean", probability: 0.2 },
      },
      0,
    );
    expect(parsed).toEqual({
      score: 40,
      severity: "major",
      dimensions: ["terminology", "accuracy"],
    });
  });

  it("is null without a usable quality answer, and treats a missing severity as none", () => {
    expect(parseQualityDecision({}, 0)).toBeNull();
    expect(parseQualityDecision({ s0_quality: { type: "score", score: 3 } }, 0)).toEqual({
      score: 88,
      severity: "none",
      dimensions: [],
    });
  });
});

describe("qeNeedsExplanation", () => {
  it("explains segments below the threshold or flagged major or critical", () => {
    expect(qeNeedsExplanation({ score: 60, severity: "minor", dimensions: [] }, 70)).toBe(true);
    expect(qeNeedsExplanation({ score: 90, severity: "major", dimensions: [] }, 70)).toBe(true);
    expect(qeNeedsExplanation({ score: 90, severity: "minor", dimensions: [] }, 70)).toBe(false);
  });
});

describe("unexplainedQeErrors", () => {
  it("gives one spanless error per flagged dimension at the classifier's severity", () => {
    expect(
      unexplainedQeErrors({ score: 30, severity: "critical", dimensions: ["accuracy"] }),
    ).toEqual([
      expect.objectContaining({
        dimension: "accuracy",
        severity: "critical",
        spanStart: null,
        text: "",
      }),
    ]);
    expect(unexplainedQeErrors({ score: 30, severity: "none", dimensions: ["accuracy"] })).toEqual(
      [],
    );
  });
});

describe("planQualityDecisionBatches", () => {
  it("keeps text-only segments apart and caps screenshots per call", () => {
    const many: QeDecisionSegment[] = [
      ...Array.from({ length: QE_VISUAL_MAX_IMAGES_PER_BATCH + 2 }, (_, index) => ({
        id: `v${index}`,
        sourceText: "a",
        targetText: "b",
        visual: visual(`shot-${index}`),
      })),
      { id: "text", sourceText: "a", targetText: "b" },
    ];
    const batches = planQualityDecisionBatches(many);
    expect(batches).toHaveLength(3);
    expect(batches[0]!.map((segment) => segment.id)).toEqual(["text"]);
    expect(batches[1]).toHaveLength(QE_VISUAL_MAX_IMAGES_PER_BATCH);
    expect(batches[2]).toHaveLength(2);
  });

  // HL-971: long-text pages went over Jev's state limit, failed and fell back to the full estimate.
  it("keeps every text call within Jev's state budget", () => {
    const long = "Ä".repeat(2_000);
    const many: QeDecisionSegment[] = Array.from({ length: 100 }, (_, index) => ({
      id: `long-${index}`,
      sourceText: long,
      targetText: long,
    }));
    const batches = planQualityDecisionBatches(many);
    expect(batches.length).toBeGreaterThan(1);
    expect(batches.flat()).toEqual(many);
    for (const segments of batches) {
      const json = buildQualityDecisionState({ ...batch, segments }).find(
        (part) => part.type === "json",
      );
      const bytes = new TextEncoder().encode(
        JSON.stringify(json?.type === "json" && json.value),
      ).length;
      expect(bytes).toBeLessThanOrEqual(QE_DECISION_MAX_STATE_BYTES.text);
      expect(qualityDecisionModel({ ...batch, segments })).toBe("typesafe-ai/jev");
    }
  });

  it("gives a segment over the budget on its own a call to itself, on Gemini Decision 1", () => {
    const huge = "x".repeat(QE_DECISION_MAX_STATE_BYTES.text);
    const list: QeDecisionSegment[] = [
      { id: "a", sourceText: "a", targetText: "b" },
      { id: "huge", sourceText: huge, targetText: huge },
      { id: "c", sourceText: "a", targetText: "b" },
    ];
    expect(qeDecisionSegmentStateBytes(list[1]!)).toBeGreaterThan(QE_DECISION_MAX_STATE_BYTES.text);
    const batches = planQualityDecisionBatches(list);
    expect(batches.map((segments) => segments.map((segment) => segment.id))).toEqual([
      ["a"],
      ["huge"],
      ["c"],
    ]);
    expect(qualityDecisionModel({ ...batch, segments: batches[1]! })).toBe(
      "google/gemini-decision-2",
    );
  });
});

describe("classifyQualityBatch", () => {
  it("uses Jev for text and Gemini Decision 1 when a screenshot is attached", async () => {
    const decide = vi.fn<QeDecide>(async () => ({
      answers: { s0_quality: { type: "score", score: 4 } },
      usage: { inputTokens: 10, outputTokens: 0, totalTokens: 10 },
      response: { modelId: "" },
    }));
    const text = await classifyQualityBatch({ ...batch, segments: [segments[0]!] }, { decide });
    expect(decide.mock.calls[0]![0].model).toBe("typesafe-ai/jev");
    expect(isOk(text) && text.value.modelId).toBe("typesafe-ai/jev");
    expect(isOk(text) && text.value.classifications.get("t1")?.score).toBe(97);

    await classifyQualityBatch(
      { ...batch, segments: [{ ...segments[0]!, visual: visual("a") }] },
      { decide },
    );
    expect(decide.mock.calls[1]![0].model).toBe("google/gemini-decision-2");
  });

  it("fails the batch when the decision model throws, so the caller can fall back", async () => {
    const decide = vi.fn<QeDecide>(async () => {
      throw new Error("refused");
    });
    const result = await classifyQualityBatch(batch, { decide });
    expect(isErr(result) && result.error.code).toBe("quality_decision_failed");
  });
});
