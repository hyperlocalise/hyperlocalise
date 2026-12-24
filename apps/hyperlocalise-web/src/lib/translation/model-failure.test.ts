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
import { APICallError, RetryError } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { describe, expect, it, vi } from "vite-plus/test";

vi.hoisted(() => {
  process.env.DATABASE_URL ??= "postgres://test:test@localhost:5432/hyperlocalise_test";
});

import { createStringTranslationGenerator } from "./generation";
import { classifyModelFailure, isPermanentModelFailure } from "./model-failure";

function apiError(statusCode: number, input: { message?: string; code?: string } = {}) {
  return new APICallError({
    message: input.message ?? "SECRET source text",
    url: "https://example.com",
    requestBodyValues: {},
    statusCode,
    data: input.code ? { error: { code: input.code } } : undefined,
  });
}

function modelAnswering(finish: "length" | "content-filter" | "stop", text: string) {
  return new MockLanguageModelV3({
    doGenerate: async () => ({
      content: [{ type: "text", text }],
      finishReason: { unified: finish, raw: undefined },
      usage: {
        inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
        outputTokens: { total: 1, text: 1, reasoning: undefined },
      },
      warnings: [],
    }),
  });
}

describe("classifyModelFailure", () => {
  it.each([
    [401, "model_auth_failed"],
    [402, "model_quota_exhausted"],
    [403, "model_auth_failed"],
    [404, "model_not_found"],
    [408, "model_timeout"],
    [413, "model_input_too_long"],
    [429, "model_rate_limited"],
    [400, "model_request_rejected"],
    [500, "model_unavailable"],
    [504, "model_timeout"],
  ])("reads HTTP %s as %s", (status, cause) => {
    expect(classifyModelFailure(apiError(status))).toBe(cause);
  });

  it("prefers the provider's own code to the status", () => {
    expect(classifyModelFailure(apiError(429, { code: "insufficient_quota" }))).toBe(
      "model_quota_exhausted",
    );
    expect(classifyModelFailure(apiError(400, { code: "context_length_exceeded" }))).toBe(
      "model_input_too_long",
    );
  });

  it("knows Gemini's own answer to an invalid key", () => {
    expect(classifyModelFailure(apiError(400, { message: "API key not valid. Pass one." }))).toBe(
      "model_auth_failed",
    );
  });

  it("looks inside retries and wrapped errors", () => {
    const retried = new RetryError({
      message: "gave up",
      reason: "maxRetriesExceeded",
      errors: [apiError(500), apiError(429)],
    });
    expect(classifyModelFailure(new Error("wrapped", { cause: retried }))).toBe(
      "model_rate_limited",
    );
  });

  it("reads connection errors", () => {
    const failed = (code: string) =>
      new TypeError("fetch failed", { cause: Object.assign(new Error("x"), { code }) });
    expect(classifyModelFailure(failed("ECONNRESET"))).toBe("model_unavailable");
    expect(classifyModelFailure(failed("UND_ERR_HEADERS_TIMEOUT"))).toBe("model_timeout");
    expect(classifyModelFailure(new DOMException("late", "TimeoutError"))).toBe("model_timeout");
  });

  it("falls back to a general code", () => {
    expect(classifyModelFailure(new Error("SECRET"))).toBe("model_error");
    expect(classifyModelFailure(undefined)).toBe("model_error");
  });

  it.each([
    ["length", '{"translations":[', "output_truncated"],
    ["content-filter", "", "content_filtered"],
    ["stop", "", "empty_answer"],
  ] as const)("reads a string call that finished with %s", async (finish, text, cause) => {
    const translate = createStringTranslationGenerator({ model: modelAnswering(finish, text) });
    const error = await translate({
      projectName: "Docs",
      projectTranslationContext: "",
      jobInput: { sourceText: "Hello", sourceLocale: "en-US", targetLocales: ["fr-FR"] },
    }).then(
      () => null,
      (caught: unknown) => caught,
    );
    expect(error).not.toBeNull();
    expect(classifyModelFailure(error)).toBe(cause);
  });
});

describe("isPermanentModelFailure", () => {
  it("is true only for failures that asking again cannot fix", () => {
    expect(isPermanentModelFailure("provider_key_rejected")).toBe(true);
    expect(isPermanentModelFailure("model_rate_limited")).toBe(false);
  });
});
