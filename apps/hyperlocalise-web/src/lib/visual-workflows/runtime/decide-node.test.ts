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
import { Experimental_DecisionRefusalError } from "ai";
import { describe, expect, it, vi } from "vite-plus/test";

import type { VisualDecideConfig } from "../schema/decide-config";
import type { CanonicalVisualWorkflowNode } from "../schema/types";
import { resolveWorkflowNodeInputs } from "./bindings";
import { createVisualWorkflowExecutionContext } from "./context";
import {
  runVisualDecideNode,
  toDecisionQuestion,
  type VisualDecideNodeDependencies,
} from "./decide-node";

const TEXT_ID = "8f0c2a4e-5b1d-4c3a-9e7f-1a2b3c4d5e01";
const MEDIA_ID = "8f0c2a4e-5b1d-4c3a-9e7f-1a2b3c4d5e02";
const ORGANIZATION_ID = "00000000-0000-4000-8000-000000000099";

function dependencies(
  answers: Record<string, unknown>,
  overrides: Partial<VisualDecideNodeDependencies> = {},
) {
  const decide = vi.fn<VisualDecideNodeDependencies["decide"]>(async () => ({
    answers,
    usage: { inputTokens: 120, outputTokens: 4, totalTokens: 124 },
    response: { modelId: "typesafe-ai/jev" },
  }));
  const trackUsage = vi.fn<VisualDecideNodeDependencies["trackUsage"]>(async () => {});
  const loadFile = vi.fn<VisualDecideNodeDependencies["loadFile"]>(async () => ({
    ok: true as const,
    file: {
      fileId: "file_hero",
      filename: "hero.png",
      contentType: "image/png",
      content: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
    },
  }));
  const mediaEnabled = vi.fn<VisualDecideNodeDependencies["mediaEnabled"]>(async () => true);
  return {
    decide,
    trackUsage,
    loadFile,
    mediaEnabled,
    deps: { decide, trackUsage, loadFile, mediaEnabled, ...overrides },
  };
}

function textConfig(overrides: Partial<VisualDecideConfig> = {}): VisualDecideConfig {
  return {
    kind: "ai.decide",
    inputs: [{ id: TEXT_ID, name: "String", type: "text", value: "By continuing you agree." }],
    questions: [
      {
        id: "content_type",
        type: "choice",
        instructions: "What kind of copy is the string?",
        options: [
          { id: "ui", description: "Interface text" },
          { id: "legal", description: "Legal text", threshold: 0.8 },
        ],
      },
    ],
    ...overrides,
  };
}

function run(config: VisualDecideConfig, deps: VisualDecideNodeDependencies) {
  return runVisualDecideNode({
    organizationId: ORGANIZATION_ID,
    visualWorkflowId: "wf_1",
    config: config as VisualDecideConfig & Record<string, unknown>,
    dependencies: deps,
  });
}

describe("toDecisionQuestion", () => {
  it("maps each question type and leaves blank text out", () => {
    expect(
      toDecisionQuestion({
        id: "approved",
        type: "boolean",
        instructions: " ",
        trueCriteria: "Ready to ship",
        falseCriteria: "",
      }),
    ).toEqual({ type: "boolean", criteria: { true: "Ready to ship", false: null } });
    expect(
      toDecisionQuestion({
        id: "kind",
        type: "choice",
        instructions: "Pick one",
        options: [
          { id: "ui", description: "Interface" },
          { id: "legal", description: "" },
        ],
      }),
    ).toEqual({
      type: "choice",
      instructions: "Pick one",
      criteria: { ui: "Interface", legal: null },
    });
    expect(
      toDecisionQuestion({
        id: "urgency",
        type: "score",
        instructions: "How urgent?",
        levels: [{ description: "Low" }, { description: "High" }],
      }),
    ).toEqual({ type: "score", instructions: "How urgent?", criteria: ["Low", "High"] });
  });
});

describe("runVisualDecideNode", () => {
  it("branches a Choice answer above its threshold and bills the answering model", async () => {
    const { deps, decide, trackUsage } = dependencies({
      content_type: { type: "choice", choice: "legal", probabilities: { ui: 0.1, legal: 0.9 } },
    });

    const result = await run(textConfig({ branchOn: "content_type" }), deps);

    expect(result).toEqual({
      ok: true,
      output: {
        answers: { content_type: { type: "choice", choice: "legal", probability: 0.9 } },
        model: "typesafe-ai/jev",
        decision: "legal",
        uncertain: false,
      },
      switchCase: "legal",
    });
    expect(decide).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "typesafe-ai/jev",
        state: [{ type: "text", text: "String:\nBy continuing you agree." }],
        maxRetries: 1,
        providerOptions: { gateway: { zeroDataRetention: true } },
      }),
    );
    expect(trackUsage).toHaveBeenCalledWith({
      organizationId: ORGANIZATION_ID,
      usage: { inputTokens: 120, outputTokens: 4, totalTokens: 124 },
      modelId: "typesafe-ai/jev",
    });
  });

  it("sends a Choice answer below its threshold to Uncertain", async () => {
    const { deps } = dependencies({
      content_type: { type: "choice", choice: "legal", probabilities: { ui: 0.3, legal: 0.7 } },
    });

    const result = await run(textConfig({ branchOn: "content_type" }), deps);

    expect(result).toMatchObject({
      ok: true,
      output: { decision: "uncertain", uncertain: true },
      switchCase: "uncertain",
    });
  });

  it("answers a Yes/No question with its choice, value and probability", async () => {
    const { deps } = dependencies({ approved: { type: "boolean", probability: 0.2 } });

    const result = await run(
      textConfig({
        questions: [
          {
            id: "approved",
            type: "boolean",
            instructions: "Is it approved?",
            noThreshold: 0.75,
          },
        ],
        branchOn: "approved",
      }),
      deps,
    );

    expect(result).toEqual({
      ok: true,
      output: {
        answers: {
          approved: {
            type: "boolean",
            choice: "no",
            value: false,
            probability: 0.8,
            probabilityYes: 0.2,
          },
        },
        model: "typesafe-ai/jev",
        decision: "no",
        uncertain: false,
      },
      switchCase: "no",
    });
  });

  it("gives a Score answer without branching", async () => {
    const { deps } = dependencies({
      urgency: { type: "score", score: 2, probabilities: { "0": 0.1, "1": 0.2, "2": 0.7 } },
    });

    const result = await run(
      textConfig({
        questions: [
          {
            id: "urgency",
            type: "score",
            instructions: "How urgent?",
            levels: [{ description: "Low" }, { description: "Medium" }, { description: "High" }],
          },
        ],
      }),
      deps,
    );

    expect(result).toEqual({
      ok: true,
      output: {
        answers: { urgency: { type: "score", score: 2, probability: 0.7 } },
        model: "typesafe-ai/jev",
      },
    });
  });

  it("prefers a wired value and sends objects as JSON", async () => {
    const { deps, decide } = dependencies({
      content_type: { type: "choice", choice: "ui" },
    });

    await run(
      {
        ...textConfig(),
        [`value.${TEXT_ID}`]: { key: "checkout.pay", text: "Pay now" },
      } as VisualDecideConfig,
      deps,
    );

    expect(decide.mock.calls[0]?.[0].state).toEqual([
      { type: "text", text: "String:" },
      { type: "json", value: { key: "checkout.pay", text: "Pay now" } },
    ]);
  });

  it("reads a typed value with its templates filled in, as a durable run resolves it", async () => {
    const { decide, deps } = dependencies({ content_type: { type: "choice", choice: "legal" } });
    const node = {
      id: "decide",
      type: "ai.decide",
      config: textConfig({
        inputs: [{ id: TEXT_ID, name: "String", type: "text", value: "{{ trigger.copy }}" }],
      }),
    } as CanonicalVisualWorkflowNode;
    const { config } = resolveWorkflowNodeInputs(
      node,
      createVisualWorkflowExecutionContext({ triggerInput: { copy: "By continuing you agree." } }),
    );

    expect(await run(config as VisualDecideConfig, deps)).toMatchObject({ ok: true });
    expect(decide.mock.calls[0]?.[0].state).toEqual([
      { type: "text", text: "String:\nBy continuing you agree." },
    ]);
  });

  it("sends images to the image model when the workspace allows them", async () => {
    const { deps, decide, loadFile } = dependencies({
      approved: { type: "boolean", probability: 0.95 },
    });

    const result = await run(
      {
        kind: "ai.decide",
        inputs: [
          { id: MEDIA_ID, name: "Image", type: "media", value: "file_hero" },
          { id: TEXT_ID, name: "Locale", type: "text", value: "ja-JP" },
        ],
        questions: [{ id: "approved", type: "boolean", instructions: "Is it ready for Japan?" }],
        branchOn: "approved",
      },
      deps,
    );

    expect(result).toMatchObject({ ok: true, switchCase: "yes" });
    expect(loadFile).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: ORGANIZATION_ID, fileId: "file_hero" }),
    );
    const call = decide.mock.calls[0]?.[0];
    expect(call?.model).toBe("google/gemini-decision-2");
    expect(call?.state).toEqual([
      { type: "text", text: "Image:" },
      expect.objectContaining({ type: "file", mediaType: "image/png", filename: "hero.png" }),
      { type: "text", text: "Locale:\nja-JP" },
    ]);
  });

  it("reads a File read output's file id and accepts video", async () => {
    const { deps, decide } = dependencies(
      { approved: { type: "boolean", probability: 0.9 } },
      {
        loadFile: async () => ({
          ok: true,
          file: {
            fileId: "file_ad",
            filename: "ad.mp4",
            contentType: "video/mp4",
            content: Buffer.from([0, 0, 0, 0x18]),
          },
        }),
      },
    );

    const result = await run(
      {
        kind: "ai.decide",
        inputs: [{ id: MEDIA_ID, name: "Ad", type: "media", value: "" }],
        questions: [{ id: "approved", type: "boolean", instructions: "Is the ad on brand?" }],
        [`value.${MEDIA_ID}`]: { fileId: "file_ad", filename: "ad.mp4" },
      } as VisualDecideConfig,
      deps,
    );

    expect(result.ok).toBe(true);
    expect(decide.mock.calls[0]?.[0].state[1]).toMatchObject({ mediaType: "video/mp4" });
  });

  it("refuses image and video inputs when the workspace has not turned them on", async () => {
    const { deps, decide, loadFile } = dependencies({}, { mediaEnabled: async () => false });

    const result = await run(
      {
        kind: "ai.decide",
        inputs: [{ id: MEDIA_ID, name: "Image", type: "media", value: "file_hero" }],
        questions: [{ id: "approved", type: "boolean", instructions: "Ready?" }],
      },
      deps,
    );

    expect(result).toMatchObject({ ok: false, error: { code: "decide_media_not_enabled" } });
    expect(loadFile).not.toHaveBeenCalled();
    expect(decide).not.toHaveBeenCalled();
  });

  it("rejects a file that is not an image or video", async () => {
    const { deps, decide } = dependencies(
      {},
      {
        loadFile: async () => ({
          ok: true,
          file: {
            fileId: "file_doc",
            filename: "terms.pdf",
            contentType: "application/pdf",
            content: Buffer.from("%PDF"),
          },
        }),
      },
    );

    const result = await run(
      {
        kind: "ai.decide",
        inputs: [{ id: MEDIA_ID, name: "Doc", type: "media", value: "file_doc" }],
        questions: [{ id: "approved", type: "boolean", instructions: "Ready?" }],
      },
      deps,
    );

    expect(result).toMatchObject({ ok: false, error: { code: "decide_unsupported_media_type" } });
    expect(decide).not.toHaveBeenCalled();
  });

  it("fails without an input value or with an undescribed question", async () => {
    const { deps, decide } = dependencies({});

    await expect(
      run(textConfig({ inputs: [{ id: TEXT_ID, name: "String", type: "text", value: "" }] }), deps),
    ).resolves.toMatchObject({ ok: false, error: { code: "decide_missing_input" } });
    await expect(
      run(textConfig({ questions: [{ id: "approved", type: "boolean", instructions: "" }] }), deps),
    ).resolves.toMatchObject({ ok: false, error: { code: "decide_question_incomplete" } });
    expect(decide).not.toHaveBeenCalled();
  });

  it("fails when the model refuses, and bills nothing", async () => {
    const { deps, trackUsage } = dependencies(
      {},
      {
        decide: async () => {
          throw new Experimental_DecisionRefusalError({
            questionIds: ["content_type"],
            provider: "gateway",
            modelId: "typesafe-ai/jev",
          });
        },
      },
    );

    const result = await run(textConfig({ branchOn: "content_type" }), deps);

    expect(result).toMatchObject({ ok: false, error: { code: "decide_refused" } });
    expect(trackUsage).not.toHaveBeenCalled();
  });

  it("fails on an answer that does not match its question", async () => {
    const { deps } = dependencies({ content_type: { type: "boolean", probability: 0.4 } });

    const result = await run(textConfig(), deps);

    expect(result).toMatchObject({ ok: false, error: { code: "decide_invalid_answer" } });
  });
});
