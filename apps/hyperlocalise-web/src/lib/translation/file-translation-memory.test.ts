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
import { createHash } from "node:crypto";

type UpsertedMemoryEntry = {
  externalKey: string;
  memoryId: string;
  metadata: { segmentKey: string };
  normalizedSourceText: string;
  reviewStatus: string;
  sourceText: string;
  targetText: string;
};

type ReusableMemoryEntryRow = {
  id: string;
  memoryId: string;
  sourceText: string;
  sourceLocale: string;
  provenance: string;
  matchScore: number;
  externalKey: string | null;
  memoryName: string;
  externalProviderKind: string | null;
  externalMemoryId: string | null;
  metadata?: {
    segmentKey: string;
    sourceTextHash: string;
  };
  normalizedSourceText?: string;
  contextKey?: string;
  updatedAt?: Date | null;
  targetLocale?: string;
  targetText?: string;
};

const {
  andMock,
  eqMock,
  ensureDefaultMemoryIdsMock,
  listAttachedMemoryIdsMock,
  listWritableMemoryIdsMock,
  inArrayMock,
  insertMock,
  listHiddenKeysMock,
  memoryWhereMock,
  onConflictDoUpdateMock,
  selectMock,
  sqlMock,
  valuesMock,
  whereMock,
} = vi.hoisted(() => {
  const onConflictDoUpdateMock = vi.fn(async () => undefined);
  const valuesMock = vi.fn((_values: UpsertedMemoryEntry[]) => ({
    onConflictDoUpdate: onConflictDoUpdateMock,
  }));
  const insertMock = vi.fn(() => ({ values: valuesMock }));
  const whereMock = vi.fn(async (): Promise<ReusableMemoryEntryRow[]> => [
    {
      id: "entry_1",
      memoryId: "memory_1",
      sourceText: "Hello",
      sourceLocale: "en",
      provenance: "file_job",
      matchScore: 100,
      externalKey: "job:fr:first",
      memoryName: "Project TM",
      externalProviderKind: null,
      externalMemoryId: null,
    },
    {
      id: "entry_2",
      memoryId: "memory_2",
      sourceText: "Hello",
      sourceLocale: "en",
      provenance: "file_job",
      matchScore: 100,
      externalKey: "job:de:first",
      memoryName: "Secondary TM",
      externalProviderKind: null,
      externalMemoryId: null,
    },
  ]);
  const memoryWhereMock = vi.fn(async (condition?: unknown) => {
    const memoryIds =
      Array.isArray(condition) && condition[0] === "inArray"
        ? condition[2]
        : Array.isArray(condition) && Array.isArray(condition[1]) && Array.isArray(condition[1][0])
          ? condition[1][0][2]
          : [];
    return (memoryIds as string[]).map((id) => ({
      id,
      source: "native",
      status: "active",
      capabilityMode: null,
      externalProviderKind: null,
    }));
  });
  const innerJoinMock = vi.fn(() => ({ where: whereMock }));
  const fromMock = vi.fn(() => ({ innerJoin: innerJoinMock, where: memoryWhereMock }));
  const selectMock = vi.fn(() => ({ from: fromMock }));
  const listHiddenKeysMock = vi.fn(async () => [] as string[]);
  const ensureDefaultMemoryIdsMock = vi.fn(async () => [] as string[]);
  const listAttachedMemoryIdsMock = vi.fn(async () => ["memory_1", "memory_2"]);
  const listWritableMemoryIdsMock = vi.fn(async () => ["memory_1", "memory_2"]);

  return {
    andMock: vi.fn((...conditions: unknown[]) => ["and", conditions]),
    eqMock: vi.fn((field: string, value: unknown) => ["eq", field, value]),
    ensureDefaultMemoryIdsMock,
    listAttachedMemoryIdsMock,
    listWritableMemoryIdsMock,
    memoryWhereMock,
    inArrayMock: vi.fn((field: string, values: unknown[]) => ["inArray", field, values]),
    insertMock,
    listHiddenKeysMock,
    onConflictDoUpdateMock,
    selectMock,
    sqlMock: vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({
      sql: strings.reduce(
        (result, part, index) =>
          `${result}${part}${index < values.length ? String(values[index]) : ""}`,
        "",
      ),
    })),
    valuesMock,
    whereMock,
  };
});

vi.mock("drizzle-orm", () => ({
  and: andMock,
  eq: eqMock,
  inArray: inArrayMock,
  sql: sqlMock,
}));

vi.mock("@/lib/projects/translations/project-translation-service", () => ({
  listHiddenProjectTranslationKeysForSourcePath: listHiddenKeysMock,
}));

vi.mock("@/lib/memory/ensure-default-native-project-memory", () => ({
  ensureDefaultNativeProjectMemoryForProject: ensureDefaultMemoryIdsMock,
  listAttachedProjectMemories: async () => ({
    memoryIds: await listAttachedMemoryIdsMock(),
    penalties: {},
  }),
  listAttachedProjectMemoryIds: listAttachedMemoryIdsMock,
  listWritableProjectMemoryIds: listWritableMemoryIdsMock,
}));

vi.mock("@/lib/database/client", () => ({
  db: {
    insert: insertMock,
    select: selectMock,
  },
  schema: {
    memoryEntries: {
      externalKey: "externalKey",
      id: "id",
      contextKey: "contextKey",
      matchScore: "matchScore",
      memoryId: "memoryId",
      metadata: "metadata",
      normalizedSourceText: "normalizedSourceText",
      provenance: "provenance",
      reviewStatus: "reviewStatus",
      sourceLocale: "sourceLocale",
      sourceText: "sourceText",
      targetLocale: "targetLocale",
      targetText: "targetText",
      updatedAt: "updatedAt",
    },
    memories: {
      capabilityMode: "capabilityMode",
      externalMemoryId: "externalMemoryId",
      externalProviderKind: "externalProviderKind",
      id: "id",
      name: "name",
      source: "source",
      status: "status",
    },
    projectMemories: {
      memoryId: "memoryId",
      projectId: "projectId",
    },
  },
}));

import { memoryEntryContextKey } from "./memory-entry-context";
import {
  FILE_TRANSLATION_MEMORY_WRITE_BATCH_SIZE,
  persistFileTranslationMemoryEntries,
  reuseFileTranslationMemoryEntries,
} from "./file-memory";

describe("persistFileTranslationMemoryEntries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listHiddenKeysMock.mockResolvedValue([]);
    listAttachedMemoryIdsMock.mockResolvedValue(["memory_1", "memory_2"]);
    listWritableMemoryIdsMock.mockResolvedValue(["memory_1", "memory_2"]);
  });

  it("keeps a memory unit per string key and case instead of folding sources together", async () => {
    await persistFileTranslationMemoryEntries({
      jobId: "job_1",
      projectId: "project_1",
      sourceEntries: {
        first: "Hello World",
        second: " hello   world ",
        third: "Goodbye",
      },
      sourceFileHash: "hash_1",
      sourceLocale: "en",
      sourcePath: "locales/en.json",
      targetEntries: {
        first: "Bonjour le monde",
        second: "Salut le monde",
        third: "Au revoir",
      },
      targetLocale: "fr",
    });

    expect(valuesMock).toHaveBeenCalledOnce();

    const [values] = valuesMock.mock.calls[0];

    expect(values).toHaveLength(6);
    expect(values.map((value) => `${value.memoryId}:${value.normalizedSourceText}`)).toEqual([
      "memory_1:Hello World",
      "memory_2:Hello World",
      "memory_1:hello world",
      "memory_2:hello world",
      "memory_1:Goodbye",
      "memory_2:Goodbye",
    ]);
    expect(
      values.find(
        (value) => value.memoryId === "memory_1" && value.normalizedSourceText === "hello world",
      ),
    ).toMatchObject({
      externalKey: "job_1:fr:second",
      metadata: { segmentKey: "second" },
      reviewStatus: "pending",
      sourceText: " hello   world ",
      targetText: "Salut le monde",
    });
    expect(values.every((value) => value.reviewStatus === "pending")).toBe(true);
  });

  it("writes 'US' and 'us' as separate units, each keeping its own source", async () => {
    listWritableMemoryIdsMock.mockResolvedValueOnce(["memory_1"]);

    await persistFileTranslationMemoryEntries({
      jobId: "job_1",
      projectId: "project_1",
      sourceEntries: { country: "US", pronoun: "us" },
      sourceFileHash: "hash_1",
      sourceLocale: "en",
      sourcePath: "locales/en.json",
      targetEntries: { country: "États-Unis", pronoun: "nous" },
      targetLocale: "fr",
    });

    const [values] = valuesMock.mock.calls[0];
    expect(
      values.map((value) => [value.sourceText, value.normalizedSourceText, value.targetText]),
    ).toEqual([
      ["US", "US", "États-Unis"],
      ["us", "us", "nous"],
    ]);
  });

  it("upserts on the unit's context and refreshes its source text with its target", async () => {
    await persistFileTranslationMemoryEntries({
      jobId: "job_1",
      projectId: "project_1",
      sourceEntries: { first: "Hello" },
      sourceFileHash: "hash_1",
      sourceLocale: "en",
      sourcePath: "locales/en.json",
      targetEntries: { first: "Bonjour" },
      targetLocale: "fr",
    });

    expect(onConflictDoUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        target: ["memoryId", "sourceLocale", "targetLocale", "normalizedSourceText", "contextKey"],
        set: expect.objectContaining({
          sourceText: { sql: "excluded.source_text" },
          targetText: { sql: "excluded.target_text" },
        }),
      }),
    );
  });

  it("uses the database clock for conflict update timestamps", async () => {
    await persistFileTranslationMemoryEntries({
      jobId: "job_1",
      projectId: "project_1",
      sourceEntries: { first: "Hello" },
      sourceFileHash: "hash_1",
      sourceLocale: "en",
      sourcePath: "locales/en.json",
      targetEntries: { first: "Bonjour" },
      targetLocale: "fr",
    });

    expect(onConflictDoUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        setWhere: { sql: expect.stringContaining("reviewStatus <> 'approved'") },
        set: expect.objectContaining({
          reviewStatus: { sql: "excluded.review_status" },
          updatedAt: { sql: "now()" },
          version: expect.anything(),
        }),
      }),
    );
  });

  it("excludes hidden source keys from translation memory persistence", async () => {
    listHiddenKeysMock.mockResolvedValueOnce(["hidden.copy"]);

    await persistFileTranslationMemoryEntries({
      jobId: "job_1",
      projectId: "project_1",
      sourceEntries: {
        greeting: "Hello",
        "hidden.copy": "Hello",
      },
      sourceFileHash: "hash_1",
      sourceLocale: "en",
      sourcePath: "locales/en.json",
      targetEntries: {
        greeting: "Bonjour",
        "hidden.copy": "Hello",
      },
      targetLocale: "fr",
    });

    expect(listHiddenKeysMock).toHaveBeenCalledWith({
      projectId: "project_1",
      sourcePath: "locales/en.json",
      jobId: "job_1",
      keys: ["greeting", "hidden.copy"],
    });

    const [values] = valuesMock.mock.calls[0];
    expect(values.map((value) => value.metadata.segmentKey)).toEqual(["greeting", "greeting"]);
    expect(values.every((value) => value.targetText === "Bonjour")).toBe(true);
  });

  it("writes drafts only to writable attachments, never to read-only shared memories", async () => {
    listWritableMemoryIdsMock.mockResolvedValueOnce(["memory_own"]);

    await persistFileTranslationMemoryEntries({
      jobId: "job_1",
      projectId: "project_1",
      sourceEntries: { greeting: "Hello" },
      sourceFileHash: "hash_1",
      sourceLocale: "en",
      sourcePath: "locales/en.json",
      targetEntries: { greeting: "Bonjour" },
      targetLocale: "fr",
    });

    const [values] = valuesMock.mock.calls[0];
    expect(values.map((value) => value.memoryId)).toEqual(["memory_own"]);
  });

  it("writes nothing when every attachment is read-only", async () => {
    listWritableMemoryIdsMock.mockResolvedValueOnce([]);
    listAttachedMemoryIdsMock.mockResolvedValueOnce(["memory_shared"]);

    await persistFileTranslationMemoryEntries({
      jobId: "job_1",
      projectId: "project_1",
      sourceEntries: { greeting: "Hello" },
      sourceFileHash: "hash_1",
      sourceLocale: "en",
      sourcePath: "locales/en.json",
      targetEntries: { greeting: "Bonjour" },
      targetLocale: "fr",
    });

    expect(ensureDefaultMemoryIdsMock).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("creates a default native memory when the project has none attached", async () => {
    listWritableMemoryIdsMock.mockResolvedValueOnce([]);
    listAttachedMemoryIdsMock.mockResolvedValueOnce([]);
    ensureDefaultMemoryIdsMock.mockResolvedValueOnce(["memory_created"]);

    await persistFileTranslationMemoryEntries({
      jobId: "job_1",
      projectId: "project_1",
      sourceEntries: { greeting: "Hello" },
      sourceFileHash: "hash_1",
      sourceLocale: "en",
      sourcePath: "locales/en.json",
      targetEntries: { greeting: "Bonjour" },
      targetLocale: "fr",
    });

    expect(ensureDefaultMemoryIdsMock).toHaveBeenCalledWith("project_1");
    const [values] = valuesMock.mock.calls[0];
    expect(values.map((value) => value.memoryId)).toEqual(["memory_created"]);
  });

  it("does not write memory entries when every source key is hidden", async () => {
    listHiddenKeysMock.mockResolvedValueOnce(["hidden.copy"]);

    await persistFileTranslationMemoryEntries({
      jobId: "job_1",
      projectId: "project_1",
      sourceEntries: { "hidden.copy": "Hello" },
      sourceFileHash: "hash_1",
      sourceLocale: "en",
      sourcePath: "locales/en.json",
      targetEntries: { "hidden.copy": "Hello" },
      targetLocale: "fr",
    });

    expect(insertMock).not.toHaveBeenCalled();
  });

  it("skips oversized segments that would exceed the Postgres index row limit", async () => {
    listWritableMemoryIdsMock.mockResolvedValueOnce(["memory_1"]);
    const oversized = `<p>${"lorem ipsum ".repeat(500)}</p>`;

    await persistFileTranslationMemoryEntries({
      jobId: "job_1",
      projectId: "project_1",
      sourceEntries: {
        title: "Hello",
        "post-content": oversized,
      },
      sourceFileHash: "hash_1",
      sourceLocale: "en",
      sourcePath: "webflow/site/collection/article.json",
      targetEntries: {
        title: "Bonjour",
        "post-content": `<p>${"bonjour ".repeat(500)}</p>`,
      },
      targetLocale: "fr",
    });

    expect(valuesMock).toHaveBeenCalledOnce();
    const [values] = valuesMock.mock.calls[0];
    expect(values.map((value) => value.metadata.segmentKey)).toEqual(["title"]);
  });

  it("splits large upserts so each insert stays under the Postgres bind limit", async () => {
    listWritableMemoryIdsMock.mockResolvedValueOnce(["memory_1"]);
    const overflowCount = FILE_TRANSLATION_MEMORY_WRITE_BATCH_SIZE + 1;
    const sourceEntries = Object.fromEntries(
      Array.from({ length: overflowCount }, (_, index) => [`key_${index}`, `Source ${index}`]),
    );
    const targetEntries = Object.fromEntries(
      Array.from({ length: overflowCount }, (_, index) => [`key_${index}`, `Cible ${index}`]),
    );

    await persistFileTranslationMemoryEntries({
      jobId: "job_1",
      projectId: "project_1",
      sourceEntries,
      sourceFileHash: "hash_1",
      sourceLocale: "en",
      sourcePath: "locales/en.json",
      targetEntries,
      targetLocale: "fr",
    });

    expect(valuesMock).toHaveBeenCalledTimes(2);
    expect(onConflictDoUpdateMock).toHaveBeenCalledTimes(2);
    const batches = valuesMock.mock.calls.map((call) => call[0]);
    expect(batches[0]).toHaveLength(FILE_TRANSLATION_MEMORY_WRITE_BATCH_SIZE);
    expect(batches[1]).toHaveLength(1);
    expect(batches.flat()).toHaveLength(overflowCount);
  });
});

describe("reuseFileTranslationMemoryEntries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    listAttachedMemoryIdsMock.mockResolvedValue(["memory_1", "memory_2"]);
  });

  it("excludes non-approved memory entries from reuse lookup", async () => {
    listAttachedMemoryIdsMock.mockResolvedValueOnce(["memory_1"]);
    whereMock.mockResolvedValueOnce([]);

    await reuseFileTranslationMemoryEntries({
      projectId: "project_1",
      sourceEntries: { first: "Hello" },
      sourceLocale: "en",
      targetLocale: "fr",
    });

    expect(andMock).toHaveBeenCalledWith(
      ["eq", "sourceLocale", "en"],
      ["eq", "targetLocale", "fr"],
      ["eq", "reviewStatus", "approved"],
      ["inArray", "memoryId", ["memory_1"]],
      ["inArray", "normalizedSourceText", ["Hello"]],
    );
  });

  it("scopes reusable memory entry lookup to the project's attached memories", async () => {
    whereMock.mockResolvedValueOnce([]);

    await reuseFileTranslationMemoryEntries({
      projectId: "project_1",
      sourceEntries: { first: "Hello" },
      sourceLocale: "en",
      targetLocale: "fr",
    });

    expect(inArrayMock).toHaveBeenCalledWith("memoryId", ["memory_1", "memory_2"]);
    expect(inArrayMock).toHaveBeenCalledWith("normalizedSourceText", ["Hello"]);
    expect(andMock).toHaveBeenCalledWith(
      ["eq", "sourceLocale", "en"],
      ["eq", "targetLocale", "fr"],
      ["eq", "reviewStatus", "approved"],
      ["inArray", "memoryId", ["memory_1", "memory_2"]],
      ["inArray", "normalizedSourceText", ["Hello"]],
    );
  });

  it("does not reuse entries from archived or reference-only memories", async () => {
    memoryWhereMock.mockResolvedValueOnce([
      {
        id: "memory_1",
        source: "native",
        status: "archived",
        capabilityMode: null,
        externalProviderKind: null,
      },
      {
        id: "memory_2",
        source: "external_tms",
        status: "active",
        capabilityMode: "reference_only",
        externalProviderKind: "crowdin",
      },
    ] as never);

    const result = await reuseFileTranslationMemoryEntries({
      projectId: "project_1",
      sourceEntries: { first: "Hello" },
      sourceLocale: "en",
      targetLocale: "fr",
    });

    expect(result).toEqual({ prefilled: {}, matchesByKey: {}, scoresByKey: {} });
    expect(whereMock).not.toHaveBeenCalled();
  });

  it("reuses exact approved text across keys while keeping locales isolated", async () => {
    whereMock.mockResolvedValueOnce([
      {
        id: "entry_1",
        memoryId: "memory_1",
        sourceText: "Hello",
        sourceLocale: "en",
        provenance: "file_job",
        matchScore: 100,
        externalKey: "job:fr:first",
        memoryName: "Project TM",
        externalProviderKind: null,
        externalMemoryId: null,
        metadata: {
          segmentKey: "first",
          sourceTextHash: createHash("sha256").update("Hello", "utf8").digest("hex"),
        },
        normalizedSourceText: "hello",
        targetLocale: "fr",
        targetText: "Bonjour",
      },
      {
        id: "entry_2",
        memoryId: "memory_2",
        sourceText: "Hello",
        sourceLocale: "en",
        provenance: "file_job",
        matchScore: 100,
        externalKey: "job:de:first",
        memoryName: "Secondary TM",
        externalProviderKind: null,
        externalMemoryId: null,
        metadata: {
          segmentKey: "first",
          sourceTextHash: createHash("sha256").update("Hello", "utf8").digest("hex"),
        },
        normalizedSourceText: "hello",
        targetLocale: "de",
        targetText: "Hallo",
      },
    ]);

    const result = await reuseFileTranslationMemoryEntries({
      projectId: "project_1",
      sourceEntries: { first: "Hello", second: "Hello" },
      sourceLocale: "en",
      targetLocale: "fr",
    });

    expect(result.prefilled).toEqual({ first: "Bonjour", second: "Bonjour" });
    expect(result.matchesByKey.first).toEqual([
      expect.objectContaining({
        memoryId: "memory_1",
        memoryName: "Project TM",
        sourceText: "Hello",
        targetText: "Bonjour",
        targetLocale: "fr",
        matchSource: "synced_database",
        resourceId: "memory_1",
      }),
    ]);
  });

  it("does not reuse multi-word source copies from translation memory", async () => {
    whereMock.mockResolvedValueOnce([
      {
        id: "entry_1",
        memoryId: "memory_1",
        sourceText: "Enable workspace knowledge",
        sourceLocale: "en",
        provenance: "file_job",
        matchScore: 100,
        externalKey: "job:fr:workspace",
        memoryName: "Project TM",
        externalProviderKind: null,
        externalMemoryId: null,
        metadata: {
          segmentKey: "workspace",
          sourceTextHash: createHash("sha256")
            .update("Enable workspace knowledge", "utf8")
            .digest("hex"),
        },
        normalizedSourceText: "enable workspace knowledge",
        targetLocale: "fr",
        targetText: "Enable workspace knowledge",
      },
      {
        id: "entry_2",
        memoryId: "memory_1",
        sourceText: "Hyperlocalise",
        sourceLocale: "en",
        provenance: "file_job",
        matchScore: 100,
        externalKey: "job:fr:brand",
        memoryName: "Project TM",
        externalProviderKind: null,
        externalMemoryId: null,
        metadata: {
          segmentKey: "brand",
          sourceTextHash: createHash("sha256").update("Hyperlocalise", "utf8").digest("hex"),
        },
        normalizedSourceText: "hyperlocalise",
        targetLocale: "fr",
        targetText: "Hyperlocalise",
      },
    ]);

    const result = await reuseFileTranslationMemoryEntries({
      projectId: "project_1",
      sourceEntries: {
        workspace: "Enable workspace knowledge",
        brand: "Hyperlocalise",
      },
      sourceLocale: "en",
      targetLocale: "fr",
    });

    expect(result.prefilled).toEqual({ brand: "Hyperlocalise" });
    expect(result.matchesByKey.workspace).toBeUndefined();
  });

  it("looks up reusable memory entries in batches of 500 normalized sources", async () => {
    whereMock.mockResolvedValue([]);
    const sourceEntries = Object.fromEntries(
      Array.from({ length: 501 }, (_, index) => [`key_${index}`, `Phrase ${index}`]),
    );

    await reuseFileTranslationMemoryEntries({
      projectId: "project_1",
      sourceEntries,
      sourceLocale: "en",
      targetLocale: "fr",
    });

    const lookupBatches = inArrayMock.mock.calls
      .filter((call) => call[0] === "normalizedSourceText")
      .map((call) => call[1] as string[]);
    expect(lookupBatches).toHaveLength(2);
    expect(lookupBatches[0]).toHaveLength(500);
    expect(lookupBatches[1]).toHaveLength(1);
    expect(lookupBatches.flat()).toHaveLength(501);
    expect(whereMock).toHaveBeenCalledTimes(2);
  });

  it("fills 'US' from the 'US' unit and 'us' from the 'us' unit, never across case", async () => {
    listAttachedMemoryIdsMock.mockResolvedValueOnce(["memory_1"]);
    const unit = (id: string, sourceText: string, targetText: string): ReusableMemoryEntryRow => ({
      id,
      memoryId: "memory_1",
      sourceText,
      normalizedSourceText: sourceText,
      contextKey: "",
      updatedAt: new Date("2026-01-01T00:00:00Z"),
      sourceLocale: "en",
      targetLocale: "fr",
      targetText,
      provenance: "approved_job",
      matchScore: 100,
      externalKey: null,
      memoryName: "Project TM",
      externalProviderKind: null,
      externalMemoryId: null,
    });
    whereMock.mockResolvedValueOnce([
      unit("us_upper", "US", "États-Unis"),
      unit("us_lower", "us", "nous"),
    ]);

    const result = await reuseFileTranslationMemoryEntries({
      projectId: "project_1",
      sourceEntries: { country: "US", pronoun: "us" },
      sourceLocale: "en",
      targetLocale: "fr",
    });

    expect(inArrayMock).toHaveBeenCalledWith("normalizedSourceText", ["US", "us"]);
    expect(result.prefilled).toEqual({ country: "États-Unis", pronoun: "nous" });
    expect(result.scoresByKey).toEqual({ country: 100, pronoun: 100 });
  });

  it("scores a homograph's own context 101 and keeps each context's translation", async () => {
    listAttachedMemoryIdsMock.mockResolvedValueOnce(["memory_1"]);
    const verb = { segmentKey: "dialog.close", context: "Button that closes the dialog" };
    const adjective = { segmentKey: "distance.close", context: "Adjective: near" };
    const unit = (
      id: string,
      context: typeof verb,
      targetText: string,
      updatedAt: string,
    ): ReusableMemoryEntryRow => ({
      id,
      memoryId: "memory_1",
      sourceText: "Close",
      normalizedSourceText: "Close",
      contextKey: memoryEntryContextKey(context),
      updatedAt: new Date(updatedAt),
      sourceLocale: "en",
      targetLocale: "fr",
      targetText,
      provenance: "approved_job",
      matchScore: 100,
      externalKey: null,
      memoryName: "Project TM",
      externalProviderKind: null,
      externalMemoryId: null,
    });
    // The adjective is newer, so a string in no known context gets it as a plain exact match.
    whereMock.mockResolvedValueOnce([
      unit("close_verb", verb, "Fermer", "2026-01-01T00:00:00Z"),
      unit("close_adjective", adjective, "Proche", "2026-02-01T00:00:00Z"),
    ]);

    const result = await reuseFileTranslationMemoryEntries({
      projectId: "project_1",
      sourceEntries: { verb: "Close", adjective: "Close", other: "Close" },
      sourceContexts: {
        verb,
        adjective,
        other: { segmentKey: "footer.close", context: null },
      },
      sourceLocale: "en",
      targetLocale: "fr",
    });

    expect(result.prefilled).toEqual({ verb: "Fermer", adjective: "Proche", other: "Proche" });
    expect(result.scoresByKey).toEqual({ verb: 101, adjective: 101, other: 100 });
    expect(result.matchesByKey.verb?.[0]).toMatchObject({ matchScore: 101 });
  });
});
