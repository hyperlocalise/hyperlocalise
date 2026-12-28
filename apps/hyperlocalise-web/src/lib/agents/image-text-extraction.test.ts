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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { generateText } from "ai";
import type { DrainContext, WideEvent } from "evlog";
import { configureLoggerForTest } from "@/lib/log";
import { extractImageText } from "./image-text-extraction";

vi.mock("ai", () => ({ generateText: vi.fn(), Output: { object: vi.fn((input) => input) } }));
vi.mock("@/lib/providers/language-model", () => ({
  getManagedLanguageModel: () => "managed-vision-model",
  hyperlocaliseManagedGatewayModelId: "openai/gpt-6-luna",
}));
const { meteringInputs } = vi.hoisted(() => ({ meteringInputs: [] as unknown[] }));
vi.mock("@/lib/billing/agent-runtime-usage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/billing/agent-runtime-usage")>()),
  withAgentRuntimeUsageMetering: async <T>(meteringInput: {
    run: () => Promise<T>;
    extractTokenUsage?: (result: T) => unknown;
    aiCreditModelId?: string;
    aiCreditCredentialSource?: string;
  }) => {
    const result = await meteringInput.run();
    meteringInputs.push({
      ...meteringInput,
      tokenUsage: meteringInput.extractTokenUsage?.(result),
      modelId: meteringInput.aiCreditModelId,
      credentialSource: meteringInput.aiCreditCredentialSource,
    });
    return result;
  },
}));
const input = {
  content: new Uint8Array([1, 2, 3]),
  contentType: "image/png",
  organizationId: "org",
  fileId: "file",
};
afterEach(() => {
  vi.clearAllMocks();
  meteringInputs.length = 0;
});
describe("image text extraction", () => {
  it("assigns stable stored region IDs and passes image bytes and cancellation", async () => {
    vi.mocked(generateText).mockResolvedValue({
      output: { regions: [{ text: "Hello", bounds: { x: 0.1, y: 0.2, width: 0.4, height: 0.1 } }] },
    } as never);
    const signal = new AbortController().signal;
    const result = await extractImageText({ ...input, signal });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected extraction");
    expect(result.value[0]).toMatchObject({ text: "Hello", translations: {} });
    expect(result.value[0].id).toMatch(/^[a-f0-9-]{36}$/);
    expect(generateText).toHaveBeenCalledWith(
      expect.objectContaining({
        abortSignal: signal,
        messages: [
          {
            role: "user",
            content: [{ type: "image", image: input.content, mediaType: "image/png" }],
          },
        ],
      }),
    );
  });
  it("meters the extraction call's tokens under its own source", async () => {
    const usage = { inputTokens: 900, outputTokens: 40, totalTokens: 940 };
    vi.mocked(generateText).mockResolvedValue({
      output: { regions: [] },
      usage,
    } as never);
    await extractImageText(input);
    expect(meteringInputs).toEqual([
      expect.objectContaining({
        organizationId: "org",
        source: "image_text_extraction",
        aiCreditSource: "image_text_extraction",
        meter: { lineItemId: "ai.agent.tokens" },
        tokenUsage: usage,
        modelId: "openai/gpt-6-luna",
        credentialSource: "gateway",
      }),
    ]);
  });
  it("accepts a successful image with no text", async () => {
    vi.mocked(generateText).mockResolvedValue({ output: { regions: [] } } as never);
    expect(await extractImageText(input)).toEqual({ ok: true, value: [] });
  });
  it("returns a stable error for provider failures and invalid bounds", async () => {
    vi.mocked(generateText).mockRejectedValueOnce(new Error("provider details"));
    expect(await extractImageText(input)).toEqual({
      ok: false,
      error: { code: "image_text_extraction_failed" },
    });
    vi.mocked(generateText).mockResolvedValue({
      output: { regions: [{ text: "bad", bounds: { x: 0.9, y: 0, width: 0.5, height: 1 } }] },
    } as never);
    expect((await extractImageText(input)).ok).toBe(false);
  });

  it("logs why the extraction failed", async () => {
    const events: WideEvent[] = [];
    configureLoggerForTest({
      silent: true,
      drain: (context: DrainContext) => {
        events.push(context.event);
      },
    });
    vi.mocked(generateText).mockRejectedValue(
      Object.assign(new Error("Rate limited"), { statusCode: 429 }),
    );

    const result = await extractImageText(input);
    configureLoggerForTest({});

    expect(result.ok).toBe(false);
    expect(events).toEqual([
      expect.objectContaining({
        level: "error",
        fileId: "file",
        errorMessage: "Rate limited",
        errorStatus: 429,
      }),
    ]);
  });
});
