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
import { InvokeCommand } from "@aws-sdk/client-lambda";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { isErr, isOk } from "@/lib/primitives/result/results";

import {
  invokeMemoryMatchLambda,
  MEMORY_MATCH_LAMBDA_BYTES,
  MEMORY_MATCH_LAMBDA_TEXTS,
  memoryMatchLambdaBatches,
} from "./memory-match-lambda";

const { sendMock } = vi.hoisted(() => ({ sendMock: vi.fn() }));

vi.mock("@aws-sdk/client-lambda", async (importOriginal) => {
  const original = await importOriginal<typeof import("@aws-sdk/client-lambda")>();
  return {
    ...original,
    LambdaClient: class {
      send = sendMock;
    },
  };
});

const request = {
  memoryIds: ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"],
  sourceLocale: "en-US",
  targetLocale: "fr-FR",
  sourceTexts: ["Save changes", "Nothing like it"],
};

function payload(body: unknown) {
  return { Payload: new TextEncoder().encode(JSON.stringify(body)) };
}

describe("invokeMemoryMatchLambda", () => {
  // A rejection set with mockRejectedValue after another value is reported as a failed test by
  // this Vitest build, so rejections use the Once form.
  beforeEach(() => sendMock.mockReset());

  it("invokes synchronously with the versioned request and returns the matches", async () => {
    sendMock.mockResolvedValue(
      payload({
        matches: [
          { score: 100, normalizedText: "save changes" },
          { score: 0, normalizedText: null },
        ],
      }),
    );

    const result = await invokeMemoryMatchLambda("memory-match", request);

    expect(isOk(result) && result.value).toEqual([
      { score: 100, normalizedText: "save changes" },
      { score: 0, normalizedText: null },
    ]);
    const command = sendMock.mock.calls[0]![0] as InvokeCommand;
    expect(command.input.FunctionName).toBe("memory-match");
    expect(command.input.InvocationType).toBe("RequestResponse");
    expect(JSON.parse(Buffer.from(command.input.Payload as Uint8Array).toString("utf8"))).toEqual({
      schemaVersion: 1,
      ...request,
    });
  });

  it("reports a crash or handler error as a function error", async () => {
    sendMock.mockResolvedValue({ FunctionError: "Unhandled", ...payload({ errorMessage: "x" }) });

    const result = await invokeMemoryMatchLambda("memory-match", request);

    expect(isErr(result) && result.error).toEqual({
      code: "lambda_function_error",
      functionError: "Unhandled",
      errorType: null,
    });
  });

  it.each([
    ["Sandbox.Timedout", "lambda_timed_out"],
    ["Runtime.OutOfMemory", "lambda_out_of_memory"],
    ["Function.ResponseSizeTooLarge", "lambda_payload_too_large"],
    ["invalidRequestError", "lambda_invalid_request"],
  ])("reports a %s function error as %s", async (errorType, code) => {
    sendMock.mockResolvedValue({
      FunctionError: "Unhandled",
      ...payload({ errorType, errorMessage: "x" }),
    });

    const result = await invokeMemoryMatchLambda("memory-match", request);

    expect(isErr(result) && result.error.code).toBe(code);
  });

  it("reports a request over the payload limit", async () => {
    sendMock.mockRejectedValueOnce(
      Object.assign(new Error("too large"), { name: "RequestEntityTooLargeException" }),
    );

    const result = await invokeMemoryMatchLambda("memory-match", request);

    expect(isErr(result) && result.error.code).toBe("lambda_payload_too_large");
  });

  it("does not call once the caller's signal has fired", async () => {
    const result = await invokeMemoryMatchLambda("memory-match", request, {
      signal: AbortSignal.abort(),
    });

    expect(isErr(result) && result.error.code).toBe("lambda_timed_out");
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("rejects a response with the wrong number of matches", async () => {
    sendMock.mockResolvedValue(payload({ matches: [{ score: 1, normalizedText: null }] }));

    const result = await invokeMemoryMatchLambda("memory-match", request);

    expect(isErr(result) && result.error.code).toBe("lambda_invalid_response");
  });

  it("reports a failed call", async () => {
    sendMock.mockRejectedValueOnce(new Error("AccessDenied"));

    const result = await invokeMemoryMatchLambda("memory-match", request);

    expect(isErr(result) && result.error.code).toBe("lambda_invoke_failed");
  });

  it("reports throttling apart from a failed call", async () => {
    sendMock.mockRejectedValueOnce(
      Object.assign(new Error("Rate exceeded"), { name: "TooManyRequestsException" }),
    );

    const result = await invokeMemoryMatchLambda("memory-match", request);

    expect(isErr(result) && result.error.code).toBe("lambda_throttled");
  });

  it("reports a call that ran out of time", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    try {
      sendMock.mockRejectedValueOnce(Object.assign(new Error("aborted"), { name: "AbortError" }));

      const result = await invokeMemoryMatchLambda("memory-match", request);

      expect(isErr(result) && result.error.code).toBe("lambda_timed_out");
    } finally {
      timeout.mockRestore();
    }
  });
});

describe("memoryMatchLambdaBatches", () => {
  it("counts bytes as JSON-encoded, so escaped text cannot overrun the request", () => {
    const escaped = "\u0001".repeat(Math.ceil(MEMORY_MATCH_LAMBDA_BYTES / 6));
    expect(memoryMatchLambdaBatches([escaped, escaped]).map((batch) => batch.length)).toEqual([
      1, 1,
    ]);
  });

  it("splits on the text count", () => {
    const texts = Array.from({ length: MEMORY_MATCH_LAMBDA_TEXTS + 1 }, (_, i) => `t${i}`);
    expect(memoryMatchLambdaBatches(texts).map((batch) => batch.length)).toEqual([
      MEMORY_MATCH_LAMBDA_TEXTS,
      1,
    ]);
  });

  it("splits on UTF-8 bytes, keeping an oversized text in a batch of its own", () => {
    const wide = "設".repeat(Math.ceil(MEMORY_MATCH_LAMBDA_BYTES / 3));
    expect(memoryMatchLambdaBatches(["a", wide, "b"]).map((batch) => batch.length)).toEqual([
      1, 1, 1,
    ]);
  });
});
