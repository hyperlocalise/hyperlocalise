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

const { insertMock, limitMock, onConflictDoUpdateMock, selectMock, valuesMock, whereMock } =
  vi.hoisted(() => {
    const onConflictDoUpdateMock = vi.fn(() => ({ returning: vi.fn(async () => []) }));
    const valuesMock = vi.fn(() => ({ onConflictDoUpdate: onConflictDoUpdateMock }));
    const insertMock = vi.fn(() => ({ values: valuesMock }));
    const limitMock = vi.fn(async (): Promise<unknown[]> => []);
    const whereMock = vi.fn(() => ({ limit: limitMock }));
    const fromMock = vi.fn(() => ({ where: whereMock }));
    const selectMock = vi.fn(() => ({ from: fromMock }));

    return {
      insertMock,
      limitMock,
      onConflictDoUpdateMock,
      selectMock,
      valuesMock,
      whereMock,
    };
  });

vi.mock("drizzle-orm", () => ({
  and: vi.fn((...conditions: unknown[]) => ["and", conditions]),
  eq: vi.fn((field: string, value: unknown) => ["eq", field, value]),
  inArray: vi.fn((field: string, values: unknown[]) => ["inArray", field, values]),
  sql: Object.assign(
    vi.fn((strings: TemplateStringsArray, ...values: unknown[]) => ({
      sql: strings.join(""),
      values,
    })),
    { raw: vi.fn((value: string) => ({ raw: value })) },
  ),
}));

vi.mock("@/lib/database/client", () => ({
  db: {
    insert: insertMock,
    select: selectMock,
  },
  schema: {
    repositorySourceFiles: {
      id: "id",
      organizationId: "organizationId",
      projectId: "projectId",
      sourcePath: "sourcePath",
    },
    projectTranslationKeys: {
      id: "id",
      key: "key",
      projectId: "projectId",
      repositorySourceFileId: "repositorySourceFileId",
    },
    projectTranslations: {
      translationKeyId: "translationKeyId",
      targetLocale: "targetLocale",
    },
    projects: {
      id: "id",
      organizationId: "organizationId",
      approvedTranslationsOnSourceChange: "approvedTranslationsOnSourceChange",
    },
  },
}));

vi.mock("./project-translation-revisions", () => ({
  projectTranslationRevisionColumns: {},
  recordProjectTranslationRevisions: vi.fn(async () => new Map()),
  writeProjectTranslations: vi.fn(
    async (
      database: unknown,
      _scope: unknown,
      write: (tx: unknown, before: Map<string, unknown>) => Promise<unknown>,
    ) => write(database, new Map()),
  ),
}));

import { inArray } from "drizzle-orm";

import {
  importApprovedProjectTranslationsFromEntries,
  PROJECT_TRANSLATION_WRITE_BATCH_SIZE,
  resolveImportedEntryKeys,
} from "./project-translation-service";

describe("resolveImportedEntryKeys", () => {
  const sourceKeys = [
    { id: "k1", key: "common.systemDefault" },
    { id: "k2", key: "common.create" },
  ];

  it("matches an entry by its alias when its own key is not a source key", () => {
    expect(
      resolveImportedEntryKeys(
        { u1: "Préférences système", u2: "Créer", u3: "Orphelin" },
        { u1: "common.systemDefault", u2: "common.create", u3: "common.gone" },
        sourceKeys,
      ),
    ).toEqual({
      keys: sourceKeys,
      entries: { "common.systemDefault": "Préférences système", "common.create": "Créer" },
    });
  });

  it("keeps an entry matched by its own key over another entry's alias", () => {
    const result = resolveImportedEntryKeys(
      { u1: "Par alias", "common.create": "Par clé" },
      { u1: "common.create" },
      sourceKeys,
    );
    expect(result.entries).toEqual({ "common.create": "Par clé" });
    expect(result.keys).toEqual([{ id: "k2", key: "common.create" }]);
  });
});

describe("importApprovedTranslationsFromEntries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    limitMock.mockResolvedValue([]);
  });

  it("imports matched keys as approved translations with import provenance", async () => {
    whereMock
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(
        () =>
          Promise.resolve([{ id: "key_1", key: "greeting" }]) as unknown as {
            limit: typeof limitMock;
          },
      );
    limitMock.mockResolvedValueOnce([{ id: "repo_file_1" }]);

    const result = await importApprovedProjectTranslationsFromEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      entries: { greeting: "Bonjour", missing: "Inconnu" },
      actorUserId: "user_1",
    });

    expect(result).toEqual({ matched: 1, imported: 1, skipped: 1, empty: 0, unmatched: 1 });

    expect(valuesMock).toHaveBeenCalledWith([
      expect.objectContaining({
        translationKeyId: "key_1",
        targetLocale: "fr",
        text: "Bonjour",
        status: "approved",
        provenance: "import",
        reviewedByUserId: "user_1",
      }),
    ]);

    expect(onConflictDoUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        set: expect.objectContaining({
          text: expect.objectContaining({ sql: "excluded.text" }),
          status: expect.objectContaining({ sql: "excluded.status" }),
          provenance: expect.objectContaining({ sql: "excluded.provenance" }),
        }),
      }),
    );
  });

  it("imports as needing review without marking anyone as reviewer", async () => {
    whereMock
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(
        () =>
          Promise.resolve([
            { id: "key_1", key: "greeting" },
            { id: "key_2", key: "farewell" },
          ]) as unknown as { limit: typeof limitMock },
      );
    limitMock.mockResolvedValueOnce([{ id: "repo_file_1" }]);

    const result = await importApprovedProjectTranslationsFromEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      entries: { greeting: "Bonjour", farewell: "  " },
      actorUserId: "user_1",
      status: "needs_review",
    });

    expect(result).toEqual({ matched: 2, imported: 1, skipped: 1, empty: 1, unmatched: 0 });
    expect(valuesMock).toHaveBeenCalledWith([
      expect.objectContaining({
        translationKeyId: "key_1",
        status: "needs_review",
        reviewedAt: null,
        reviewedByUserId: null,
      }),
    ]);
  });

  it("skips everything when the source file is not found", async () => {
    limitMock.mockResolvedValueOnce([]);

    const result = await importApprovedProjectTranslationsFromEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      entries: { greeting: "Bonjour" },
    });

    expect(result).toEqual({ matched: 0, imported: 0, skipped: 1, empty: 0, unmatched: 1 });
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("returns zero counts for empty input without touching the database", async () => {
    const result = await importApprovedProjectTranslationsFromEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      entries: {},
    });

    expect(result).toEqual({ matched: 0, imported: 0, skipped: 0, empty: 0, unmatched: 0 });
    expect(selectMock).not.toHaveBeenCalled();
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("chunks key lookup and approved inserts when entries exceed the write batch size", async () => {
    const overflowCount = PROJECT_TRANSLATION_WRITE_BATCH_SIZE + 1;
    const keys = Array.from({ length: overflowCount }, (_, index) => ({
      id: `key_${index}`,
      key: `k${index}`,
    }));
    const entries = Object.fromEntries(keys.map((row) => [row.key, `t-${row.key}`]));

    let keyLookupIndex = 0;
    whereMock.mockImplementation(() => {
      if (keyLookupIndex === 0) {
        keyLookupIndex += 1;
        return { limit: limitMock };
      }
      const start = (keyLookupIndex - 1) * PROJECT_TRANSLATION_WRITE_BATCH_SIZE;
      keyLookupIndex += 1;
      return Promise.resolve(
        keys.slice(start, start + PROJECT_TRANSLATION_WRITE_BATCH_SIZE),
      ) as unknown as { limit: typeof limitMock };
    });
    limitMock.mockResolvedValueOnce([{ id: "repo_file_1" }]);

    const result = await importApprovedProjectTranslationsFromEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      entries,
      actorUserId: "user_1",
    });

    expect(result).toEqual({
      matched: overflowCount,
      imported: overflowCount,
      skipped: 0,
      empty: 0,
      unmatched: 0,
    });
    expect(valuesMock).toHaveBeenCalledTimes(2);
    const insertedBatches = valuesMock.mock.calls.map(
      (call) => (call as unknown[])[0] as unknown[],
    );
    expect(insertedBatches[0]).toHaveLength(PROJECT_TRANSLATION_WRITE_BATCH_SIZE);
    expect(insertedBatches[1]).toHaveLength(1);
    expect(insertedBatches[1]?.[0]).toEqual(
      expect.objectContaining({
        translationKeyId: "key_500",
        text: "t-k500",
        status: "approved",
        provenance: "import",
      }),
    );

    const lookupBatches = vi
      .mocked(inArray)
      .mock.calls.map((call) => call[1] as unknown[])
      .filter(
        (values) => Array.isArray(values) && values.every((value) => typeof value === "string"),
      );
    expect(lookupBatches).toHaveLength(2);
    expect(lookupBatches[0]).toHaveLength(PROJECT_TRANSLATION_WRITE_BATCH_SIZE);
    expect(lookupBatches[1]).toHaveLength(1);
  });
});
