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

describe("planFindStringContext", () => {
  const runId = "run-1";

  it("sorts strings into done this run, skipped and pending", () => {
    const plan = planFindStringContext({
      strings: [
        sourceString("a"),
        sourceString("b"),
        sourceString("c"),
        sourceString("d", "New text"),
        sourceString("e"),
      ],
      saved: new Map([
        [
          "a",
          {
            sourceTextHash: sourceString("a").sourceTextHash,
            status: "found",
            visualWorkflowRunId: runId,
          },
        ],
        [
          "b",
          {
            sourceTextHash: sourceString("b").sourceTextHash,
            status: "not_found",
            visualWorkflowRunId: runId,
          },
        ],
        [
          "c",
          {
            sourceTextHash: sourceString("c").sourceTextHash,
            status: "found",
            visualWorkflowRunId: null,
          },
        ],
        [
          "d",
          {
            sourceTextHash: sourceString("d", "Old text").sourceTextHash,
            status: "found",
            visualWorkflowRunId: null,
          },
        ],
      ]),
      refresh: false,
      visualWorkflowRunId: runId,
    });

    expect(plan.foundThisRun).toEqual(["a"]);
    expect(plan.notFoundThisRun).toEqual(["b"]);
    expect(plan.skipped).toEqual(["c"]);
    expect(plan.pending.map((item) => item.stringKey)).toEqual(["d", "e"]);
  });

  it("looks up strings with current context again when refresh is set", () => {
    const plan = planFindStringContext({
      strings: [sourceString("c")],
      saved: new Map([
        [
          "c",
          {
            sourceTextHash: sourceString("c").sourceTextHash,
            status: "found",
            visualWorkflowRunId: "older-run",
          },
        ],
      ]),
      refresh: true,
      visualWorkflowRunId: runId,
    });

    expect(plan.skipped).toEqual([]);
    expect(plan.pending.map((item) => item.stringKey)).toEqual(["c"]);
  });
});

describe("runFindStringContextAction", () => {
  beforeEach(() => {
    // Saves what the agent would: the first key of each batch is found, the rest are not.
    lookupBatchMock.mockImplementation(
      async (input: {
        organizationId: string;
        projectId: string;
        sourcePath: string;
        items: StringContextBatchItem[];
        visualWorkflowRunId: string;
      }) => {
        const found: string[] = [];
        const notFound: string[] = [];
        for (const [index, item] of input.items.entries()) {
          const status = index === 0 ? "found" : "not_found";
          await saveProjectFileStringRepositoryContext({
            organizationId: input.organizationId,
            projectId: input.projectId,
            sourcePath: input.sourcePath,
            stringKey: item.stringKey,
            repositoryFullName: REPOSITORY,
            sourceText: item.sourceText,
            summary: `Context for ${item.stringKey}`,
            status,
            visualWorkflowRunId: input.visualWorkflowRunId,
            createdByUserId: null,
          });
          (status === "found" ? found : notFound).push(item.stringKey);
        }
        return { ok: true, value: { repositoryFullName: REPOSITORY, found, notFound } };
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
    expect(
      lookupBatchMock.mock.calls[0]![0].items.map((item: StringContextBatchItem) => item.stringKey),
    ).toEqual(keys.slice(1, batchSize + 1));

    const second = await run(scope, runId);
    expect(lookupBatchMock).toHaveBeenCalledTimes(2);
    expect(
      lookupBatchMock.mock.calls[1]![0].items.map((item: StringContextBatchItem) => item.stringKey),
    ).toEqual(keys.slice(batchSize + 1));
    expect(second).toEqual({
      ok: true,
      output: expect.objectContaining({
        repositoryFullName: REPOSITORY,
        foundCount: 2,
        notFoundCount: batchSize - 1,
        skippedCount: 1,
        truncated: false,
        foundKeys: [keys[1], keys[batchSize + 1]],
      }),
    });

    // A retry of the finished step looks nothing up again.
    const retry = await run(scope, runId);
    expect(lookupBatchMock).toHaveBeenCalledTimes(2);
    expect(retry).toEqual(second);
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
