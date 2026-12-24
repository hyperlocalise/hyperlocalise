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

import { err, ok } from "@/lib/primitives/result/results";

import { MemoryMatchIndex } from "./memory-match-index";
import {
  findBestMemoryMatches,
  IN_PROCESS_FALLBACK_TEXTS,
  MEMORY_MATCH_STEP_SLICE_TEXTS,
  memoryMatchChunkCount,
  MemoryMatchUnavailableError,
} from "./memory-matches";

const { envOverrides, invokeLambda, entryRows, exactRows, boundaryIds } = vi.hoisted(() => ({
  envOverrides: {} as Record<string, string | undefined>,
  invokeLambda: vi.fn(),
  entryRows: vi.fn<() => { id: string; source: string }[]>(() => []),
  // The exact pass's query; it keeps only rows whose normalized text it asked for.
  exactRows: vi.fn<() => { source: string }[]>(() => []),
  // The slice plan: the id ending each slice but the last.
  boundaryIds: vi.fn<() => string[]>(() => []),
}));

vi.mock("@/lib/env", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...original,
    env: new Proxy(original.env, {
      get(target, prop, receiver) {
        if (typeof prop === "string" && prop in envOverrides) return envOverrides[prop];
        return Reflect.get(target, prop, receiver);
      },
    }),
  };
});

vi.mock("@/lib/reporting/memory-match-lambda", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/reporting/memory-match-lambda")>()),
  invokeMemoryMatchLambda: invokeLambda,
}));

vi.mock("@/lib/database/client", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/database/client")>();
  const query = {
    from: () => query,
    // Awaited straight after `where` by the exact pass; slices go on to `orderBy` and `limit`.
    where: () =>
      Object.assign(
        Promise.resolve().then(() => exactRows()),
        {
          orderBy: () => ({ limit: async () => entryRows() }),
        },
      ),
  };
  return {
    ...original,
    db: {
      select: () => query,
      execute: async () => ({ rows: boundaryIds().map((id) => ({ id })) }),
    },
  };
});

const FUNCTION_NAME = "memory-match";
const scope = {
  memoryIds: ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"],
  sourceLocale: "en-US",
  targetLocale: "fr-FR",
};
const sources = ["Save changes", "Delete file", "Open the settings", "Ｆｕｌｌ  width\tText "];

describe("findBestMemoryMatches", () => {
  beforeEach(() => {
    invokeLambda.mockReset();
    entryRows.mockReset();
    entryRows.mockReturnValue(sources.map((source, i) => ({ id: String(i), source })));
    exactRows.mockReset();
    exactRows.mockReturnValue(sources.map((source) => ({ source })));
    boundaryIds.mockReset();
    boundaryIds.mockReturnValue([]);
    vi.useRealTimers();
    delete envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION;
  });

  it("matches in process when no Lambda is configured", async () => {
    const best = await findBestMemoryMatches(scope, ["save changes", "Delete files"]);

    expect(invokeLambda).not.toHaveBeenCalled();
    expect(entryRows).toHaveBeenCalled();
    const index = new MemoryMatchIndex(sources);
    expect(best.get("save changes")).toEqual(index.bestMatch("save changes"));
    expect(best.get("Delete files")).toEqual(index.bestMatch("Delete files"));
  });

  it("scores texts the memory holds as whole-memory matching does, without matching", async () => {
    const texts = [
      "Save changes",
      "  Save   changes ",
      "Delete file",
      "Delete\nfile",
      "Ｆｕｌｌ  width\tText ",
      "Full width Text",
    ];

    const best = await findBestMemoryMatches(scope, texts);

    expect(entryRows).not.toHaveBeenCalled();
    const index = new MemoryMatchIndex(sources);
    for (const text of texts) expect(best.get(text)).toEqual(index.bestMatch(text));
  });

  it("matches text that differs from an entry in case against the whole memory", async () => {
    const best = await findBestMemoryMatches(scope, ["save changes"]);

    expect(entryRows).toHaveBeenCalled();
    // One letter's case is one edit of twelve.
    expect(best.get("save changes")).toEqual({ score: 91, normalizedText: "Save changes" });
  });

  it("does not trust a row whose text normalizes differently", async () => {
    exactRows.mockReturnValue([{ source: "Save changes!" }]);

    const best = await findBestMemoryMatches(scope, ["Save changes", "Delete files"]);

    expect(entryRows).toHaveBeenCalled();
    const index = new MemoryMatchIndex(sources);
    expect(best.get("Save changes")).toEqual(index.bestMatch("Save changes"));
  });

  it("matches text too long to look up against the whole memory", async () => {
    const long = "Save changes ".repeat(300);
    exactRows.mockReturnValue([{ source: long }]);
    entryRows.mockReturnValue([{ id: "0", source: long }]);

    const best = await findBestMemoryMatches(scope, [long]);

    expect(entryRows).toHaveBeenCalled();
    expect(best.get(long)).toEqual({ score: 100, normalizedText: long.trim() });
  });

  it("asks the Lambda only for texts the memory does not hold", async () => {
    envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION = FUNCTION_NAME;
    invokeLambda.mockResolvedValue(ok([{ score: 0, normalizedText: null }]));

    const context = { organizationId: "org_1", projectId: "project_1", jobId: "job_1" };
    const best = await findBestMemoryMatches({ ...scope, ...context }, [
      "Save  changes",
      "Unrelated",
      "Save  changes",
    ]);

    expect(invokeLambda).toHaveBeenCalledTimes(1);
    expect(invokeLambda).toHaveBeenCalledWith(
      FUNCTION_NAME,
      { ...scope, ...context, sourceTexts: ["Unrelated"] },
      { signal: expect.any(AbortSignal) },
    );
    expect(entryRows).not.toHaveBeenCalled();
    expect(best.get("Save  changes")).toEqual({ score: 99, normalizedText: "Save changes" });
    expect(best.get("Unrelated")).toEqual({ score: 0, normalizedText: null });
  });

  it("matches memories with a penalty after the others and lowers their scores", async () => {
    envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION = FUNCTION_NAME;
    const [trusted, old] = [scope.memoryIds[0]!, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"];
    exactRows.mockReturnValueOnce([{ source: "Save changes" }]);
    exactRows.mockReturnValueOnce([{ source: "Open the settings" }]);
    invokeLambda.mockResolvedValueOnce(
      ok([
        { score: 85, normalizedText: "Open settings" },
        { score: 92, normalizedText: "Delete files" },
        { score: 0, normalizedText: null },
      ]),
    );
    invokeLambda.mockResolvedValueOnce(ok([{ score: 8, normalizedText: "far away" }]));

    const best = await findBestMemoryMatches(
      { ...scope, memoryIds: [old, trusted], penalties: { [old]: 10 } },
      ["Save changes", "Open the settings", "Delete file", "Unrelated"],
    );

    const calls = invokeLambda.mock.calls.map(([, input]) => [input.memoryIds, input.sourceTexts]);
    // The second memory can score 90 at most, so it is not asked for the texts already at 92 and 100.
    expect(calls).toEqual([
      [[trusted], ["Open the settings", "Delete file", "Unrelated"]],
      [[old], ["Unrelated"]],
    ]);
    expect(Object.fromEntries(best)).toEqual({
      "Save changes": { score: 100, normalizedText: "Save changes" },
      "Open the settings": { score: 90, normalizedText: "Open the settings" },
      "Delete file": { score: 92, normalizedText: "Delete files" },
      Unrelated: { score: 0, normalizedText: null },
    });
  });

  it("skips the Lambda when the memory holds every text", async () => {
    envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION = FUNCTION_NAME;

    const best = await findBestMemoryMatches(scope, ["Save changes", "Delete  file"]);

    expect(invokeLambda).not.toHaveBeenCalled();
    expect(best.get("Save changes")).toEqual({ score: 100, normalizedText: "Save changes" });
    expect(best.get("Delete  file")).toEqual({ score: 99, normalizedText: "Delete file" });
  });

  it("falls back to matching in process when the Lambda cannot be reached", async () => {
    envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION = FUNCTION_NAME;
    invokeLambda.mockResolvedValue(
      err({ code: "lambda_invoke_failed", cause: new Error("ECONNRESET") }),
    );

    const best = await findBestMemoryMatches(scope, ["Delete files"]);

    expect(entryRows).toHaveBeenCalled();
    expect(best.get("Delete files")).toEqual(
      new MemoryMatchIndex(sources).bestMatch("Delete files"),
    );
  });

  it.each([
    err({ code: "lambda_function_error", functionError: "Unhandled", errorType: null }),
    err({ code: "lambda_throttled" }),
    err({ code: "lambda_out_of_memory" }),
    err({ code: "lambda_invalid_response" }),
  ])("matches a few texts in process when the Lambda fails: %j", async (failure) => {
    envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION = FUNCTION_NAME;
    invokeLambda.mockResolvedValueOnce(failure);

    const best = await findBestMemoryMatches(scope, ["Delete files"]);

    expect(best.get("Delete files")).toEqual(
      new MemoryMatchIndex(sources).bestMatch("Delete files"),
    );
  });

  it("does not match in process once out of time", async () => {
    envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION = FUNCTION_NAME;
    invokeLambda.mockResolvedValueOnce(err({ code: "lambda_timed_out" }));

    const failure = await findBestMemoryMatches(scope, ["Delete files"]).catch((e: unknown) => e);

    expect(failure).toBeInstanceOf(MemoryMatchUnavailableError);
    expect((failure as MemoryMatchUnavailableError).retryable).toBe(false);
    expect(entryRows).not.toHaveBeenCalled();
  });

  const many = Array.from({ length: IN_PROCESS_FALLBACK_TEXTS + 1 }, (_, i) => `text ${i}`);
  const slices = (count: number) =>
    Array.from(
      { length: count - 1 },
      (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
  type Call = { sourceTexts: string[]; afterId?: string; throughId?: string };
  const calls = () => invokeLambda.mock.calls.map(([, request]) => request as Call);

  it.each([
    ["lambda_invoke_failed", true],
    ["lambda_throttled", true],
    ["lambda_function_error", true],
    ["lambda_invalid_response", true],
    ["lambda_timed_out", false],
    ["lambda_out_of_memory", false],
    ["lambda_invalid_request", false],
  ] as const)("throws rather than matching many texts in process: %s", async (code, retryable) => {
    vi.useFakeTimers();
    envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION = FUNCTION_NAME;
    invokeLambda.mockResolvedValue(
      err(
        code === "lambda_invoke_failed"
          ? { code, cause: new Error("ECONNRESET") }
          : code === "lambda_function_error"
            ? { code, functionError: "Unhandled", errorType: null }
            : { code },
      ),
    );

    const pending = findBestMemoryMatches(scope, many).catch((e: unknown) => e);
    await vi.runAllTimersAsync();
    const failure = await pending;

    expect(failure).toBeInstanceOf(MemoryMatchUnavailableError);
    expect((failure as MemoryMatchUnavailableError).code).toBe(code);
    expect((failure as MemoryMatchUnavailableError).retryable).toBe(retryable);
    expect(entryRows).not.toHaveBeenCalled();
  });

  it("matches ranges of slices sized by the texts sent", async () => {
    envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION = FUNCTION_NAME;
    const ids = slices(101);
    boundaryIds.mockReturnValue(ids);
    invokeLambda.mockImplementation(async (_name: string, { sourceTexts }: Call) =>
      ok(sourceTexts.map(() => ({ score: 0, normalizedText: null }))),
    );

    await findBestMemoryMatches(scope, ["Delete files", "Open settings"]);

    // Two texts: at most 40 slices an invocation, so 0–39, 40–79 and 80–100.
    expect(calls().map(({ afterId, throughId }) => [afterId, throughId])).toEqual([
      [undefined, ids[39]],
      [ids[39], ids[79]],
      [ids[79], undefined],
    ]);
  });

  it("keeps the earlier slice's match on a tie, whichever answers first", async () => {
    envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION = FUNCTION_NAME;
    boundaryIds.mockReturnValue(slices(41));
    invokeLambda.mockImplementation(async (_name: string, { afterId, sourceTexts }: Call) => {
      // The first range answers last.
      if (!afterId) await new Promise((resolve) => setTimeout(resolve, 5));
      return ok(
        sourceTexts.map(() => ({ score: 80, normalizedText: afterId ? "later" : "earlier" })),
      );
    });

    const best = await findBestMemoryMatches(scope, ["Delete files"]);

    expect(invokeLambda).toHaveBeenCalledTimes(2);
    expect(best.get("Delete files")).toEqual({ score: 80, normalizedText: "earlier" });
  });

  it("splits an invocation that ran out of time, by slices and then texts", async () => {
    envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION = FUNCTION_NAME;
    const ids = slices(2);
    boundaryIds.mockReturnValue(ids);
    invokeLambda.mockImplementation(async (_name: string, { sourceTexts, afterId }: Call) =>
      sourceTexts.length > 1 || !afterId
        ? sourceTexts.length > 1
          ? err({ code: "lambda_timed_out" })
          : ok([{ score: 60, normalizedText: "first slice" }])
        : ok([{ score: 70, normalizedText: "second slice" }]),
    );

    const best = await findBestMemoryMatches(scope, ["Delete files", "Open settings"]);

    expect(best.get("Delete files")).toEqual({ score: 70, normalizedText: "second slice" });
    expect(best.get("Open settings")).toEqual({ score: 70, normalizedText: "second slice" });
    // Both slices at once, then each slice, then each text of each slice.
    expect(invokeLambda).toHaveBeenCalledTimes(7);
  });

  it("tries a throttled invocation again after a pause", async () => {
    vi.useFakeTimers();
    envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION = FUNCTION_NAME;
    invokeLambda
      .mockResolvedValueOnce(err({ code: "lambda_throttled" }))
      .mockImplementation(async (_name: string, { sourceTexts }: Call) =>
        ok(sourceTexts.map(() => ({ score: 55, normalizedText: "retried" }))),
      );

    const pending = findBestMemoryMatches(scope, many);
    await vi.runAllTimersAsync();
    const best = await pending;

    expect(invokeLambda).toHaveBeenCalledTimes(2);
    expect(best.get("text 0")).toEqual({ score: 55, normalizedText: "retried" });
  });

  it("does not send a refused request again", async () => {
    envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION = FUNCTION_NAME;
    invokeLambda.mockResolvedValue(err({ code: "lambda_invalid_request" }));

    await expect(findBestMemoryMatches(scope, many)).rejects.toMatchObject({ retryable: false });
    expect(invokeLambda).toHaveBeenCalledTimes(1);
  });

  it("cancels the other invocations and keeps nothing when one fails", async () => {
    envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION = FUNCTION_NAME;
    boundaryIds.mockReturnValue(slices(31));
    const signals: AbortSignal[] = [];
    invokeLambda.mockImplementation(
      async (_name: string, { sourceTexts }: Call, { signal }: { signal: AbortSignal }) => {
        signals.push(signal);
        if (signals.length === 2) {
          return err({ code: "lambda_invoke_failed", cause: new Error("ECONNRESET") });
        }
        return ok(sourceTexts.map(() => ({ score: 42, normalizedText: "wrong" })));
      },
    );
    const texts = Array.from({ length: 12_000 }, (_, i) => `text ${i}`);

    await expect(findBestMemoryMatches(scope, texts)).rejects.toBeInstanceOf(
      MemoryMatchUnavailableError,
    );
    expect(signals.length).toBeGreaterThan(2);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
  });

  it("splits an invocation whose payload is too large", async () => {
    envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION = FUNCTION_NAME;
    invokeLambda.mockImplementation(async (_name: string, { sourceTexts }: Call) =>
      sourceTexts.length > 1
        ? err({ code: "lambda_payload_too_large" })
        : ok([{ score: 7, normalizedText: sourceTexts[0]!.toLowerCase() }]),
    );

    const best = await findBestMemoryMatches(scope, ["Alpha", "Beta", "Gamma"]);

    expect([...best.values()].map((match) => match.score)).toEqual([7, 7, 7]);
    expect(best.get("Gamma")).toEqual({ score: 7, normalizedText: "gamma" });
  });

  it("gives up on one text whose match is too large to return", async () => {
    envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION = FUNCTION_NAME;
    invokeLambda.mockResolvedValue(err({ code: "lambda_payload_too_large" }));

    const failure = await findBestMemoryMatches(scope, many).catch((e: unknown) => e);

    expect((failure as MemoryMatchUnavailableError).code).toBe("lambda_payload_too_large");
  });

  it("stops waiting for the Lambda at the caller's deadline", async () => {
    envOverrides.MEMORY_MATCH_LAMBDA_FUNCTION = FUNCTION_NAME;
    invokeLambda.mockImplementation(
      async (_name: string, _request: unknown, { signal }: { signal: AbortSignal }) =>
        signal.aborted ? err({ code: "lambda_timed_out" }) : ok([]),
    );

    await expect(
      findBestMemoryMatches(scope, many, { signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ code: "lambda_timed_out" });
  });
});

describe("memoryMatchChunkCount", () => {
  it("splits matching that would not fit a step", () => {
    expect(memoryMatchChunkCount(10_000, 40)).toBe(1);
    expect(memoryMatchChunkCount(MEMORY_MATCH_STEP_SLICE_TEXTS / 10, 25)).toBe(3);
    expect(memoryMatchChunkCount(0, 0)).toBe(1);
  });
});
