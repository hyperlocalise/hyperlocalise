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
    const onConflictDoUpdateMock = vi.fn(() => ({
      returning: vi.fn(async (): Promise<unknown[]> => []),
    }));
    const valuesMock = vi.fn(() => ({ onConflictDoUpdate: onConflictDoUpdateMock }));
    const insertMock = vi.fn(() => ({ values: valuesMock }));
    const limitMock = vi.fn(async (): Promise<unknown[]> => []);
    const whereMock = vi.fn((): unknown =>
      Object.assign(Promise.resolve([]), { limit: limitMock }),
    );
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
    jobs: {
      id: "id",
      organizationId: "organizationId",
      generationProvenance: "generationProvenance",
    },
    repositorySourceFiles: {
      id: "id",
      organizationId: "organizationId",
      projectId: "projectId",
      sourcePath: "sourcePath",
      branchName: "branchName",
    },
    repositorySourceFileVersions: {
      id: "id",
      repositorySourceFileId: "repositorySourceFileId",
      organizationId: "organizationId",
      projectId: "projectId",
    },
    translationJobDetails: {
      jobId: "jobId",
      sourceFileVersionId: "sourceFileVersionId",
    },
    projectTranslationKeys: {
      id: "id",
      key: "key",
      isHidden: "isHidden",
      organizationId: "organizationId",
      projectId: "projectId",
      repositorySourceFileId: "repositorySourceFileId",
    },
    projectTranslations: {
      translationKeyId: "translationKeyId",
      targetLocale: "targetLocale",
    },
    projectContentEditorSegmentLocks: {
      externalStringId: "externalStringId",
      organizationId: "organizationId",
      projectId: "projectId",
      targetLocale: "targetLocale",
    },
  },
}));

vi.mock("./project-translation-revisions", () => ({
  loadJobStartedAt: vi.fn(async () => null),
  dateUndoneTranslations: vi.fn(async (_tx: unknown, input: { before: unknown }) => input.before),
  listLockedSegments: vi.fn(async () => new Set<string>()),
  lockedSegmentId: vi.fn((keyId: string, locale: string) => `${keyId}:${locale}`),
  translationSegmentNotLocked: vi.fn(() => ({ sql: "not locked" })),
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

vi.mock("@/lib/activity-log/file-segment-events", () => ({
  enqueueFileJobAgentTranslationActivities: vi.fn(async () => []),
}));

import { inArray } from "drizzle-orm";

import { enqueueFileJobAgentTranslationActivities } from "@/lib/activity-log/file-segment-events";
import {
  listLockedSegments,
  loadJobStartedAt,
  writeProjectTranslations,
} from "./project-translation-revisions";

import {
  persistFileJobTranslations,
  persistStringJobTranslations,
  PROJECT_TRANSLATION_WRITE_BATCH_SIZE,
} from "./project-translation-service";

describe("persistFileJobTranslations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    whereMock.mockImplementation(() => Object.assign(Promise.resolve([]), { limit: limitMock }));
    limitMock.mockResolvedValue([]);
  });

  it("preserves approved translations on conflict instead of overwriting review state", async () => {
    whereMock
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(
        () =>
          Promise.resolve([{ id: "key_1", key: "greeting" }]) as unknown as {
            limit: typeof limitMock;
          },
      );
    limitMock.mockResolvedValueOnce([{ sourceFileVersionId: "ver_1" }]).mockResolvedValueOnce([
      {
        repositorySourceFileId: "repo_file_1",
        organizationId: "org_1",
        projectId: "project_1",
      },
    ]);

    await persistFileJobTranslations({
      organizationId: "org_1",
      projectId: "project_1",
      jobId: "job_1",
      sourcePath: "locales/en.json",
      sourceLocale: "en",
      targetLocale: "fr",
      sourceEntries: { greeting: "Hello" },
      targetEntries: { greeting: "Bonjour" },
    });

    expect(onConflictDoUpdateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        set: expect.objectContaining({
          text: expect.objectContaining({
            sql: expect.stringContaining("project_translations.status = 'approved'"),
          }),
          status: expect.objectContaining({
            sql: expect.stringContaining("project_translations.status = 'approved'"),
          }),
          reviewedAt: expect.objectContaining({
            sql: expect.stringContaining("project_translations.reviewed_at"),
          }),
        }),
      }),
    );
  });

  it("skips hidden source keys when persisting file job translations", async () => {
    whereMock
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(
        () =>
          Promise.resolve([{ id: "key_1", key: "greeting", isHidden: true }]) as unknown as {
            limit: typeof limitMock;
          },
      );
    limitMock.mockResolvedValueOnce([{ sourceFileVersionId: "ver_1" }]).mockResolvedValueOnce([
      {
        repositorySourceFileId: "repo_file_1",
        organizationId: "org_1",
        projectId: "project_1",
      },
    ]);

    await persistFileJobTranslations({
      organizationId: "org_1",
      projectId: "project_1",
      jobId: "job_1",
      sourcePath: "locales/en.json",
      sourceLocale: "en",
      targetLocale: "fr",
      sourceEntries: { greeting: "Hello" },
      targetEntries: { greeting: "Bonjour" },
    });

    expect(insertMock).not.toHaveBeenCalled();
  });

  it("reports no matched keys when the job's keys are not the file's strings", async () => {
    whereMock
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(() => Promise.resolve([]) as unknown as { limit: typeof limitMock });
    limitMock.mockResolvedValueOnce([{ sourceFileVersionId: "ver_1" }]).mockResolvedValueOnce([
      {
        repositorySourceFileId: "repo_file_1",
        organizationId: "org_1",
        projectId: "project_1",
      },
    ]);

    const result = await persistFileJobTranslations({
      organizationId: "org_1",
      projectId: "project_1",
      jobId: "job_1",
      sourcePath: "promo.xlsx",
      sourceLocale: "en",
      targetLocale: "fr",
      sourceEntries: { "Sheet1!A1": "promo.title" },
      targetEntries: { "Sheet1!A1": "titre de la promotion" },
    });

    expect(result).toEqual({ matchedKeyCount: 0, unsavedKeys: ["Sheet1!A1"] });
    expect(insertMock).not.toHaveBeenCalled();
  });

  it("inserts large files in batches so the query stays under the Postgres bind limit", async () => {
    const overflowCount = PROJECT_TRANSLATION_WRITE_BATCH_SIZE + 1;
    const keys = Array.from({ length: overflowCount }, (_, index) => ({
      id: `key_${index}`,
      key: `k${index}`,
      isHidden: false,
    }));
    const targetEntries = Object.fromEntries(keys.map((row) => [row.key, `t-${row.key}`]));

    let keyLookupIndex = 0;
    whereMock.mockImplementation(() => {
      if (keyLookupIndex < 2) {
        keyLookupIndex += 1;
        return { limit: limitMock };
      }
      const start = (keyLookupIndex - 2) * PROJECT_TRANSLATION_WRITE_BATCH_SIZE;
      keyLookupIndex += 1;
      return Object.assign(
        Promise.resolve(keys.slice(start, start + PROJECT_TRANSLATION_WRITE_BATCH_SIZE)),
        { limit: limitMock },
      );
    });
    limitMock.mockResolvedValueOnce([{ sourceFileVersionId: "ver_1" }]).mockResolvedValueOnce([
      {
        repositorySourceFileId: "repo_file_1",
        organizationId: "org_1",
        projectId: "project_1",
      },
    ]);

    await persistFileJobTranslations({
      organizationId: "org_1",
      projectId: "project_1",
      jobId: "job_1",
      sourcePath: "locales/en.json",
      sourceLocale: "en",
      targetLocale: "fr",
      sourceEntries: targetEntries,
      targetEntries,
    });

    expect(valuesMock).toHaveBeenCalledTimes(2);
    const insertedBatches = valuesMock.mock.calls.map(
      (call) => (call as unknown[])[0] as unknown[],
    );
    expect(insertedBatches[0]).toHaveLength(PROJECT_TRANSLATION_WRITE_BATCH_SIZE);
    expect(insertedBatches[1]).toHaveLength(1);

    const stringBatches = (field: string) =>
      vi
        .mocked(inArray)
        .mock.calls.filter((call) => (call[0] as unknown) === field)
        .map((call) => call[1] as unknown[])
        .filter(
          (values) => Array.isArray(values) && values.every((value) => typeof value === "string"),
        );
    const lookupBatches = stringBatches("key");
    expect(lookupBatches).toHaveLength(2);
    expect(lookupBatches[0]).toHaveLength(PROJECT_TRANSLATION_WRITE_BATCH_SIZE);
    expect(lookupBatches[1]).toHaveLength(1);
    // Each batch reads its segment locks inside its own transaction.
    const lockBatches = vi
      .mocked(listLockedSegments)
      .mock.calls.map((call) => call[1].translationKeyIds);
    expect(lockBatches).toHaveLength(2);
    expect(lockBatches[0]).toHaveLength(PROJECT_TRANSLATION_WRITE_BATCH_SIZE);
    expect(lockBatches[1]).toHaveLength(1);
  });
  it("records agent activity linked to the job for strings it added or changed", async () => {
    whereMock
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(
        () =>
          Promise.resolve([
            { id: "key_new", key: "greeting", isHidden: false },
            { id: "key_changed", key: "farewell", isHidden: false },
            { id: "key_approved", key: "title", isHidden: false },
          ]) as unknown as { limit: typeof limitMock },
      );
    limitMock.mockResolvedValueOnce([{ sourceFileVersionId: "ver_1" }]).mockResolvedValueOnce([
      {
        repositorySourceFileId: "repo_file_1",
        organizationId: "org_1",
        projectId: "project_1",
      },
    ]);
    const row = (id: string, translationKeyId: string, text: string, status: string) => ({
      id,
      translationKeyId,
      text,
      status,
    });
    vi.mocked(writeProjectTranslations).mockImplementationOnce(async (database, _scope, write) =>
      write(
        database as never,
        new Map([
          ["tr_changed", row("tr_changed", "key_changed", "Au revoir", "needs_review")],
          ["tr_approved", row("tr_approved", "key_approved", "Titre", "approved")],
        ]) as never,
      ),
    );
    onConflictDoUpdateMock.mockImplementationOnce(() => ({
      returning: vi.fn(async () => [
        row("tr_new", "key_new", "Bonjour", "needs_review"),
        row("tr_changed", "key_changed", "Salut", "needs_review"),
        row("tr_approved", "key_approved", "Titre", "approved"),
      ]),
    }));

    await persistFileJobTranslations({
      organizationId: "org_1",
      projectId: "project_1",
      jobId: "job_1",
      sourcePath: "locales/en.json",
      sourceLocale: "en",
      targetLocale: "fr",
      sourceEntries: { greeting: "Hello", farewell: "Bye", title: "Title" },
      targetEntries: { greeting: "Bonjour", farewell: "Salut", title: "Titre (nouveau)" },
    });

    expect(enqueueFileJobAgentTranslationActivities).toHaveBeenCalledTimes(1);
    expect(enqueueFileJobAgentTranslationActivities).toHaveBeenCalledWith({
      jobId: "job_1",
      modelId: null,
      nextStatus: "needs_review",
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      segments: [
        { change: "added", segmentId: "key_new" },
        { change: "updated", segmentId: "key_changed" },
      ],
    });
  });

  it("names Lara for the strings it translated, and no engine for translation memory text", async () => {
    whereMock
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(() =>
        Promise.resolve([
          { id: "key_lara", key: "greeting", isHidden: false },
          { id: "key_memory", key: "farewell", isHidden: false },
        ]),
      );
    limitMock
      .mockResolvedValueOnce([{ sourceFileVersionId: "ver_1" }])
      .mockResolvedValueOnce([
        { repositorySourceFileId: "repo_file_1", organizationId: "org_1", projectId: "project_1" },
      ])
      .mockResolvedValueOnce([
        {
          provenance: {
            model: { provider: "lara", model: "lara", credentialSource: "gateway" },
            guidelines: { documents: [] },
            glossaries: [],
            translationMemories: [],
            customInstructions: false,
          },
        },
      ]);
    onConflictDoUpdateMock.mockImplementationOnce(() => ({
      returning: vi.fn(async () => [
        { id: "tr_1", translationKeyId: "key_lara", text: "Bonjour", status: "needs_review" },
        { id: "tr_2", translationKeyId: "key_memory", text: "Salut", status: "needs_review" },
      ]),
    }));

    await persistFileJobTranslations({
      organizationId: "org_1",
      projectId: "project_1",
      jobId: "job_1",
      sourcePath: "locales/en.json",
      sourceLocale: "en",
      targetLocale: "fr",
      sourceEntries: { greeting: "Hello", farewell: "Bye" },
      targetEntries: { greeting: "Bonjour", farewell: "Salut" },
      memoryKeys: ["farewell"],
    });

    expect(
      vi
        .mocked(enqueueFileJobAgentTranslationActivities)
        .mock.calls.map(([call]) => [call.modelId, call.segments.map((s) => s.segmentId)]),
    ).toEqual([
      ["lara/lara", ["key_lara"]],
      [null, ["key_memory"]],
    ]);
  });

  it("records no activity when the job wrote nothing new", async () => {
    whereMock
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(
        () =>
          Promise.resolve([{ id: "key_1", key: "greeting", isHidden: false }]) as unknown as {
            limit: typeof limitMock;
          },
      );
    limitMock.mockResolvedValueOnce([{ sourceFileVersionId: "ver_1" }]).mockResolvedValueOnce([
      {
        repositorySourceFileId: "repo_file_1",
        organizationId: "org_1",
        projectId: "project_1",
      },
    ]);

    await persistFileJobTranslations({
      organizationId: "org_1",
      projectId: "project_1",
      jobId: "job_1",
      sourcePath: "locales/en.json",
      sourceLocale: "en",
      targetLocale: "fr",
      sourceEntries: { greeting: "Hello" },
      targetEntries: { greeting: "Bonjour" },
    });

    expect(enqueueFileJobAgentTranslationActivities).not.toHaveBeenCalled();
  });

  it("leaves a translation someone changed after the job started", async () => {
    whereMock
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(() => ({ limit: limitMock }))
      .mockImplementationOnce(
        () =>
          Promise.resolve([
            { id: "key_edited", key: "greeting", isHidden: false },
            { id: "key_old", key: "farewell", isHidden: false },
          ]) as unknown as { limit: typeof limitMock },
      );
    limitMock.mockResolvedValueOnce([{ sourceFileVersionId: "ver_1" }]).mockResolvedValueOnce([
      {
        repositorySourceFileId: "repo_file_1",
        organizationId: "org_1",
        projectId: "project_1",
      },
    ]);
    const startedAt = new Date("2026-12-21T10:00:00Z");
    vi.mocked(loadJobStartedAt).mockResolvedValueOnce(startedAt);
    const row = (id: string, translationKeyId: string, updatedAt: string) => ({
      id,
      translationKeyId,
      targetLocale: "fr",
      text: "Typed by hand",
      status: "draft",
      provenance: "manual",
      sourceJobId: null,
      updatedAt: new Date(updatedAt),
    });
    vi.mocked(writeProjectTranslations).mockImplementationOnce(async (database, _scope, write) =>
      write(
        database as never,
        new Map([
          ["t_edited", row("t_edited", "key_edited", "2026-12-21T11:00:00Z")],
          ["t_old", row("t_old", "key_old", "2026-12-21T09:00:00Z")],
        ]) as never,
      ),
    );

    await persistFileJobTranslations({
      organizationId: "org_1",
      projectId: "project_1",
      jobId: "job_1",
      sourcePath: "locales/en.json",
      sourceLocale: "en",
      targetLocale: "fr",
      sourceEntries: { greeting: "Hello", farewell: "Bye" },
      targetEntries: { greeting: "Bonjour", farewell: "Au revoir" },
    });

    expect(valuesMock).toHaveBeenCalledWith([
      expect.objectContaining({ translationKeyId: "key_old", text: "Au revoir" }),
    ]);
  });
});

describe("persistStringJobTranslations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    whereMock.mockImplementation(() => Object.assign(Promise.resolve([]), { limit: limitMock }));
    limitMock.mockResolvedValue([]);
  });

  it("skips hidden source keys", async () => {
    limitMock.mockResolvedValueOnce([{ id: "key_1", isHidden: true }]);

    await persistStringJobTranslations({
      organizationId: "org_1",
      projectId: "project_1",
      jobId: "job_1",
      sourceLocale: "en",
      translationKeyId: "key_1",
      translations: [{ locale: "fr", text: "Bonjour" }],
    });

    expect(insertMock).not.toHaveBeenCalled();
  });

  it("persists translations for visible source keys", async () => {
    limitMock.mockResolvedValueOnce([{ id: "key_1", isHidden: false }]);

    await persistStringJobTranslations({
      organizationId: "org_1",
      projectId: "project_1",
      jobId: "job_1",
      sourceLocale: "en",
      translationKeyId: "key_1",
      translations: [{ locale: "fr", text: "Bonjour" }],
    });

    expect(insertMock).toHaveBeenCalled();
  });
});
