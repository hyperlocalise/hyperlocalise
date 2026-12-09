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
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { lookupBatchMock } = vi.hoisted(() => ({ lookupBatchMock: vi.fn() }));

vi.mock("@/lib/billing/ai-features", () => ({
  ensureAiFeaturesAllowed: vi.fn(async () => ({ ok: true, value: undefined })),
}));

vi.mock("@/lib/projects/string-context/project-string-context-service", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/projects/string-context/project-string-context-service")
  >()),
  lookupProjectFileStringRepositoryContextBatch: lookupBatchMock,
}));

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import {
  hashProjectFileStringSourceText,
  saveProjectFileStringRepositoryContext,
  type StringContextBatchItem,
} from "@/lib/projects/string-context/project-string-context-service";
import { repositoryCacheName, type RepositoryRef } from "@/lib/repositories/repository-ref";

import { planFindStringContext, runFindStringContextAction } from "./find-string-context-node";
import { WORKFLOW_LIMITS } from "./limits";

const fixture = createProjectTestFixture();
const REPOSITORY = "hyperlocalise/web";
const SOURCE_PATH = "locales/en/app.json";

beforeAll(async () => {
  await db.$client.query("select 1");
});

function sourceString(stringKey: string, sourceText = `Text for ${stringKey}`) {
  return {
    stringKey,
    sourceText,
    contextNote: null,
    sourceTextHash: hashProjectFileStringSourceText(sourceText),
  };
}

function savedRow(input: {
  key: string;
  text?: string;
  status: "found" | "not_found";
  runId: string | null;
  updatedAt: Date;
}) {
  return [
    input.key,
    {
      sourceTextHash: sourceString(input.key, input.text).sourceTextHash,
      status: input.status,
      visualWorkflowRunId: input.runId,
      updatedAt: input.updatedAt,
    },
  ] as const;
}

describe("planFindStringContext", () => {
  const runId = "run-1";
  const runStartedAt = new Date("2026-12-01T10:00:00Z");
  const now = new Date("2026-12-01T10:30:00Z");
  const before = new Date("2026-11-30T10:00:00Z");
  const during = new Date("2026-12-01T10:10:00Z");

  it("sorts strings into done this run, skipped, earlier not-found and pending", () => {
    const plan = planFindStringContext({
      strings: [
        sourceString("a"),
        sourceString("b"),
        sourceString("c"),
        sourceString("d", "New text"),
        sourceString("e"),
        sourceString("f"),
        sourceString("g"),
        sourceString("h"),
      ],
      saved: new Map([
        savedRow({ key: "a", status: "found", runId, updatedAt: during }),
        savedRow({ key: "b", status: "not_found", runId, updatedAt: during }),
        savedRow({ key: "c", status: "found", runId: null, updatedAt: before }),
        savedRow({ key: "d", text: "Old text", status: "found", runId: null, updatedAt: before }),
        // Saved by another run after this one started: done, not looked up twice.
        savedRow({ key: "f", status: "found", runId: "run-2", updatedAt: during }),
        savedRow({ key: "g", status: "not_found", runId: "run-0", updatedAt: before }),
        // Found nothing long enough ago to search again.
        savedRow({
          key: "h",
          status: "not_found",
          runId: "run-0",
          updatedAt: new Date(now.getTime() - WORKFLOW_LIMITS.stringContextNotFoundRetryMs - 1),
        }),
      ]),
      refresh: false,
      visualWorkflowRunId: runId,
      runStartedAt,
      now,
    });

    expect(plan.foundThisRun).toEqual(["a", "f"]);
    expect(plan.notFoundThisRun).toEqual(["b"]);
    expect(plan.skipped).toEqual(["c"]);
    expect(plan.previouslyNotFound).toEqual(["g"]);
    expect(plan.pending.map((item) => item.stringKey).sort()).toEqual(["d", "e", "h"]);
  });

  it("looks up strings with current context again when refresh is set", () => {
    const plan = planFindStringContext({
      strings: [sourceString("c"), sourceString("g")],
      saved: new Map([
        savedRow({ key: "c", status: "found", runId: "older-run", updatedAt: before }),
        savedRow({ key: "g", status: "not_found", runId: "older-run", updatedAt: before }),
      ]),
      refresh: true,
      visualWorkflowRunId: runId,
      runStartedAt,
      now,
    });

    expect(plan.skipped).toEqual([]);
    expect(plan.previouslyNotFound).toEqual([]);
    expect(plan.pending.map((item) => item.stringKey).sort()).toEqual(["c", "g"]);
  });

  it("orders pending strings per run, the same way on every try", () => {
    const strings = Array.from({ length: 30 }, (_, index) => sourceString(`key_${index}`));
    const plan = (visualWorkflowRunId: string) =>
      planFindStringContext({
        strings,
        saved: new Map(),
        refresh: false,
        visualWorkflowRunId,
        runStartedAt,
        now,
      }).pending.map((item) => item.stringKey);

    expect(plan("run-a")).toEqual(plan("run-a"));
    expect(plan("run-a").slice(0, 8)).not.toEqual(plan("run-b").slice(0, 8));
  });
});

describe("runFindStringContextAction", () => {
  beforeEach(() => {
    // Saves what the agent would: the first key of each batch is found, the rest are not.
    lookupBatchMock.mockImplementation(
      async (input: {
        organizationId: string;
        projectId: string;
        branchName: string;
        sourcePath: string;
        items: StringContextBatchItem[];
        visualWorkflowRunId: string;
        repositories?: RepositoryRef[] | null;
      }) => {
        const repositoryName = input.repositories?.[0]
          ? repositoryCacheName(input.repositories[0])
          : REPOSITORY;
        const found: string[] = [];
        const notFound: string[] = [];
        for (const [index, item] of input.items.entries()) {
          const status = index === 0 ? "found" : "not_found";
          await saveProjectFileStringRepositoryContext({
            organizationId: input.organizationId,
            projectId: input.projectId,
            branchName: input.branchName,
            sourcePath: input.sourcePath,
            stringKey: item.stringKey,
            repositoryFullName: repositoryName,
            sourceText: item.sourceText,
            summary: `Context for ${item.stringKey}`,
            status,
            visualWorkflowRunId: input.visualWorkflowRunId,
            createdByUserId: null,
          });
          (status === "found" ? found : notFound).push(item.stringKey);
        }
        return { ok: true, value: { repositoryFullNames: [repositoryName], found, notFound } };
      },
    );
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await fixture.cleanup();
  });

  async function setUp(keyCount: number) {
    const { organization, project, user } = await fixture.createStoredProjectFixture();
    const scope = { organizationId: organization.id, projectId: project.id };
    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({ ...scope, sourcePath: SOURCE_PATH, branchName: "main" })
      .returning({ id: schema.repositorySourceFiles.id });
    const keys = Array.from(
      { length: keyCount },
      (_, index) => `key_${String(index).padStart(3, "0")}`,
    );
    await db.insert(schema.projectTranslationKeys).values([
      ...keys.map((key) => ({
        ...scope,
        repositorySourceFileId: file!.id,
        branchName: "main",
        key,
        sourceText: `Text for ${key}`,
        normalizedSourceText: `text for ${key}`,
      })),
      {
        ...scope,
        repositorySourceFileId: file!.id,
        branchName: "main",
        key: "zz_hidden",
        sourceText: "Hidden",
        normalizedSourceText: "hidden",
        isHidden: true,
      },
    ]);
    return { scope, keys, userId: user.id };
  }

  function run(scope: { organizationId: string; projectId: string }, runId: string, maxKeys = 50) {
    return runFindStringContextAction({
      ...scope,
      sourcePath: SOURCE_PATH,
      branchName: "",
      repositoryFullName: REPOSITORY,
      refresh: false,
      maxKeys,
      visualWorkflowRunId: runId,
      idempotencyKey: `${runId}/find_string_context/-1`,
    });
  }

  const batchKeys = (call: number) =>
    (lookupBatchMock.mock.calls[call]![0].items as StringContextBatchItem[]).map(
      (item) => item.stringKey,
    );

  it("yields after each batch and finishes with the run's totals", async () => {
    const batchSize = WORKFLOW_LIMITS.stringContextBatchSize;
    const { scope, keys, userId } = await setUp(batchSize + 2);
    // One string already has context for its text from an earlier lookup.
    await saveProjectFileStringRepositoryContext({
      ...scope,
      sourcePath: SOURCE_PATH,
      stringKey: keys[0]!,
      repositoryFullName: REPOSITORY,
      sourceText: `Text for ${keys[0]}`,
      summary: "Earlier context.",
      createdByUserId: userId,
    });
    const runId = randomUUID();

    const first = await run(scope, runId);
    expect(first).toEqual({
      ok: false,
      error: { code: "yield_execution", message: "Looking up context for the next strings." },
    });
    expect(lookupBatchMock.mock.calls[0]![0]).toEqual(
      expect.objectContaining({ branchName: "main", signal: expect.any(AbortSignal) }),
    );
    expect(batchKeys(0)).toHaveLength(batchSize);
    expect(batchKeys(0)).not.toContain(keys[0]);

    const second = await run(scope, runId);
    expect(lookupBatchMock).toHaveBeenCalledTimes(2);
    expect([...batchKeys(0), ...batchKeys(1)].sort()).toEqual(keys.slice(1));
    expect(second).toEqual({
      ok: true,
      output: expect.objectContaining({
        repositoryFullName: REPOSITORY,
        foundCount: 2,
        notFoundCount: batchSize - 1,
        skippedCount: 1,
        previouslyNotFoundCount: 0,
        truncated: false,
      }),
    });

    // A retry of the finished step looks nothing up again.
    const retry = await run(scope, runId);
    expect(lookupBatchMock).toHaveBeenCalledTimes(2);
    expect(retry).toEqual(second);

    // A later run leaves strings found earlier and recently not found alone.
    const later = await run(scope, randomUUID());
    expect(lookupBatchMock).toHaveBeenCalledTimes(2);
    expect(later).toEqual({
      ok: true,
      output: expect.objectContaining({
        foundCount: 0,
        notFoundCount: 0,
        skippedCount: 3,
        previouslyNotFoundCount: batchSize - 1,
      }),
    });
  });

  it("stops at the limit and reports the rest as truncated", async () => {
    const { scope } = await setUp(5);

    const result = await run(scope, randomUUID(), 3);

    expect(lookupBatchMock).toHaveBeenCalledTimes(1);
    expect(lookupBatchMock.mock.calls[0]![0].items).toHaveLength(3);
    expect(result).toEqual({
      ok: true,
      output: expect.objectContaining({ foundCount: 1, notFoundCount: 2, truncated: true }),
    });
  });

  it("looks up a prefixed step repository on its provider", async () => {
    const { scope } = await setUp(2);
    const runId = randomUUID();

    const result = await runFindStringContextAction({
      ...scope,
      sourcePath: SOURCE_PATH,
      branchName: "",
      repositoryFullName: "gitlab:acme/platform",
      refresh: false,
      maxKeys: 10,
      visualWorkflowRunId: runId,
      idempotencyKey: `${runId}/find_string_context/-1`,
    });

    expect(lookupBatchMock).toHaveBeenCalledTimes(1);
    expect(lookupBatchMock.mock.calls[0]![0]).toEqual(
      expect.objectContaining({
        repositories: [{ provider: "gitlab", fullName: "acme/platform" }],
      }),
    );
    expect(result).toEqual({
      ok: true,
      output: expect.objectContaining({
        repositoryFullName: "gitlab:acme/platform",
        foundCount: 1,
        notFoundCount: 1,
        truncated: false,
      }),
    });
  });

  it("fails a batch without asking for another try inside the slice", async () => {
    const { scope } = await setUp(2);
    lookupBatchMock.mockResolvedValueOnce({
      ok: false,
      error: { code: "agent_failed", message: "Failed to look up repository context." },
    });

    const result = await run(scope, randomUUID());

    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({ code: "agent_failed", automaticRetry: false }),
    });
  });

  it("needs a run to pick up where it left off", async () => {
    const { scope } = await setUp(1);

    const result = await runFindStringContextAction({
      ...scope,
      sourcePath: SOURCE_PATH,
      branchName: "main",
      repositoryFullName: REPOSITORY,
      refresh: false,
      maxKeys: 10,
    });

    expect(result).toEqual({
      ok: false,
      error: expect.objectContaining({ code: "missing_run" }),
    });
    expect(lookupBatchMock).not.toHaveBeenCalled();
  });
});
