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

vi.mock("@/lib/sync/sync-changes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sync/sync-changes")>()),
  SYNC_CHANGES_RESET_THRESHOLD: 5000,
  tagSyncChanges: vi.fn(async () => undefined),
}));

vi.mock("./project-translation-revisions", () => ({
  loadJobStartedAt: vi.fn(async () => null),
  dateUndoneTranslations: vi.fn(async (_tx: unknown, input: { before: unknown }) => input.before),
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

import { writeProjectTranslations } from "./project-translation-revisions";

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
      unmatchedKeys: ["u3"],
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

    expect(result).toEqual({
      matched: 1,
      imported: 1,
      skipped: 1,
      empty: 0,
      unmatched: 1,
      unchanged: 0,
    });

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

  it("skips entries whose inline tags differ from the source when asked to", async () => {
    const open = "\x1eHLHTPH_0A1B2C3D4E5F_0\x1f";
    const close = "\x1eHLHTPH_9F8E7D6C5B4A_1\x1f";
    whereMock
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(
        () =>
          Promise.resolve([
            { id: "key_1", key: "html.p", sourceText: `Read the ${open}terms${close}.` },
            { id: "key_2", key: "html.p.2", sourceText: `See ${open}more${close}` },
          ]) as unknown as {
            limit: typeof limitMock;
          },
      );
    limitMock.mockResolvedValueOnce([{ id: "repo_file_1" }]);

    const result = await importApprovedProjectTranslationsFromEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "terms.html",
      targetLocale: "fr",
      entries: {
        "html.p": `Lisez les ${open}conditions${close}.`,
        "html.p.2": `Voir ${open}plus`,
      },
      actorUserId: "user_1",
      requireMatchingInlineTags: true,
    });

    expect(result).toEqual({
      matched: 2,
      imported: 1,
      skipped: 1,
      empty: 0,
      unmatched: 0,
      unchanged: 0,
      tagMismatchKeys: ["html.p.2"],
    });
    expect(valuesMock).toHaveBeenCalledWith([
      expect.objectContaining({
        translationKeyId: "key_1",
        text: `Lisez les ${open}conditions${close}.`,
      }),
    ]);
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

    expect(result).toEqual({
      matched: 2,
      imported: 1,
      skipped: 1,
      empty: 1,
      unmatched: 0,
      unchanged: 0,
    });
    expect(valuesMock).toHaveBeenCalledWith([
      expect.objectContaining({
        translationKeyId: "key_1",
        status: "needs_review",
        reviewedAt: null,
        reviewedByUserId: null,
      }),
    ]);
  });

  describe("rows the file did not change", () => {
    const nineKeys = Array.from({ length: 9 }, (_, index) => ({
      id: `key_${index + 1}`,
      key: `k${index + 1}`,
    }));
    // The current translations: machine output still in review.
    const current = new Map(
      nineKeys.map((key) => [
        key.id,
        {
          translationKeyId: key.id,
          targetLocale: "fr",
          text: `machine ${key.key}`,
          status: "needs_review",
        },
      ]),
    );
    // The file corrects k1 and carries the other eight back untouched.
    const entries = Object.fromEntries(
      nineKeys.map((key) => [key.key, key.key === "k1" ? "corrigé" : `machine ${key.key}`]),
    );

    beforeEach(() => {
      whereMock
        .mockImplementationOnce(() => ({ limit: limitMock }))
        .mockImplementationOnce(
          () => Promise.resolve(nineKeys) as unknown as { limit: typeof limitMock },
        );
      limitMock.mockResolvedValueOnce([{ id: "repo_file_1" }]);
      vi.mocked(writeProjectTranslations).mockImplementationOnce(
        async (database, _scope, write) =>
          write(database as never, current as never) as Promise<never>,
      );
    });

    function importNine(status?: "approve_changed" | "approved" | "needs_review") {
      return importApprovedProjectTranslationsFromEntries({
        organizationId: "org_1",
        projectId: "project_1",
        sourcePath: "locales/en.json",
        targetLocale: "fr",
        entries,
        actorUserId: "user_1",
        ...(status ? { status } : {}),
      });
    }

    it("approves only the edited row and leaves the other eight as they were", async () => {
      const result = await importNine("approve_changed");

      expect(result).toEqual({
        matched: 9,
        imported: 1,
        skipped: 0,
        empty: 0,
        unmatched: 0,
        unchanged: 8,
      });
      expect(valuesMock).toHaveBeenCalledTimes(1);
      expect(valuesMock).toHaveBeenCalledWith([
        expect.objectContaining({
          translationKeyId: "key_1",
          text: "corrigé",
          status: "approved",
          reviewedByUserId: "user_1",
        }),
      ]);
    });

    it("puts the edited row in review and approves nothing", async () => {
      const result = await importNine("needs_review");

      expect(result).toMatchObject({ imported: 1, unchanged: 8 });
      expect(valuesMock).toHaveBeenCalledWith([
        expect.objectContaining({
          translationKeyId: "key_1",
          status: "needs_review",
          reviewedAt: null,
          reviewedByUserId: null,
        }),
      ]);
    });

    it("approves all nine rows only when asked to", async () => {
      const result = await importNine("approved");

      expect(result).toMatchObject({ imported: 9, unchanged: 0 });
      const [written] = valuesMock.mock.calls[0] as unknown as [Array<{ status: string }>];
      expect(written).toHaveLength(9);
      expect(written.every((row) => row.status === "approved")).toBe(true);
    });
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

    expect(result).toEqual({
      matched: 0,
      imported: 0,
      skipped: 1,
      empty: 0,
      unmatched: 1,
      unchanged: 0,
    });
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

    expect(result).toEqual({
      matched: 0,
      imported: 0,
      skipped: 0,
      empty: 0,
      unmatched: 0,
      unchanged: 0,
    });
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
      unchanged: 0,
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
