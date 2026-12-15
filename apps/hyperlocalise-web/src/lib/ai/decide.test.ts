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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  experimentalDecide,
  geminiDecision1ModelId,
  geminiDecision2ModelId,
  geminiDecisionModelId,
  hasFileState,
  imageStatePart,
  jevModelId,
} from "./decide";

const { decideMock } = vi.hoisted(() => ({
  decideMock: vi.fn(),
}));

vi.mock("ai", async () => {
  const actual = await vi.importActual<typeof import("ai")>("ai");

  return {
    ...actual,
    experimental_decide: decideMock,
  };
});

const pngPixel = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

describe("experimentalDecide", () => {
  beforeEach(() => {
    decideMock.mockReset();
    decideMock.mockResolvedValue({
      answers: {
        refunded: { type: "boolean", probability: 0.99 },
      },
    });
  });

  it("calls AI SDK experimental_decide with Jev by default", async () => {
    const result = await experimentalDecide({
      state: "The support agent issued a full refund to the customer.",
      questions: {
        refunded: {
          type: "boolean",
          instructions: "Was a refund issued?",
        },
      },
      providerOptions: {
        gateway: { zeroDataRetention: true },
      },
    });

    expect(decideMock).toHaveBeenCalledWith({
      model: jevModelId,
      state: "The support agent issued a full refund to the customer.",
      questions: {
        refunded: {
          type: "boolean",
          instructions: "Was a refund issued?",
        },
      },
      providerOptions: {
        gateway: { zeroDataRetention: true },
      },
    });
    expect(result.answers.refunded.probability).toBe(0.99);
  });

  it.each([geminiDecision1ModelId, geminiDecision2ModelId, "typesafe-ai/jev-latest"])(
    "passes through explicit model %s",
    async (model) => {
      await experimentalDecide({
        model,
        state: "I was charged twice.",
        questions: {
          refund: {
            type: "boolean",
            instructions: "Is the customer asking for a refund?",
          },
        },
      });

      expect(decideMock).toHaveBeenCalledWith(
        expect.objectContaining({
          model,
        }),
      );
    },
  );

  it("sends image state parts to Gemini Decision", async () => {
    decideMock.mockResolvedValue({
      answers: { hasText: { type: "boolean", probability: 0.97 } },
    });
    const state = [
      { type: "text" as const, text: "Frame 12 of a fr-FR ad." },
      imageStatePart(pngPixel, "image/png", "frame-12.png"),
    ];

    await experimentalDecide({
      model: geminiDecisionModelId,
      state,
      questions: {
        hasText: { type: "boolean", instructions: "Does the frame show burned-in text?" },
      },
    });

    expect(decideMock).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "google/gemini-decision-2",
        state: [
          { type: "text", text: "Frame 12 of a fr-FR ad." },
          { type: "file", mediaType: "image/png", data: pngPixel, filename: "frame-12.png" },
        ],
      }),
    );
  });
});

describe("imageStatePart", () => {
  it("omits the filename when none is given", () => {
    expect(imageStatePart("aGVsbG8=", "image/jpeg")).toEqual({
      type: "file",
      mediaType: "image/jpeg",
      data: "aGVsbG8=",
    });
  });
});

describe("hasFileState", () => {
  it("detects file parts only in part arrays", () => {
    expect(hasFileState("text")).toBe(false);
    expect(hasFileState({ message: "hi" })).toBe(false);
    expect(hasFileState([{ type: "text", text: "hi" }])).toBe(false);
    expect(hasFileState([imageStatePart(pngPixel, "image/png")])).toBe(true);
  });
});
