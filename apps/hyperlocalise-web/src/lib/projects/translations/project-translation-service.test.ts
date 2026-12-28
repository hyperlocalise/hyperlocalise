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

const { offsetMock, repoLimitMock, orderByMock, selectMock, whereMock } = vi.hoisted(() => {
  const offsetMock = vi.fn(async (): Promise<unknown[]> => []);
  const keysLimitMock = vi.fn(() => ({ offset: offsetMock }));
  const repoLimitMock = vi.fn(async (): Promise<unknown[]> => []);
  const orderByMock = vi.fn(() => ({ limit: keysLimitMock }));
  const whereMock = vi.fn(() => ({
    limit: repoLimitMock,
    orderBy: orderByMock,
  }));
  const fromMock = vi.fn(() => ({ where: whereMock }));
  const selectMock = vi.fn(() => ({ from: fromMock }));

  return { offsetMock, repoLimitMock, orderByMock, selectMock, whereMock };
});

vi.mock("drizzle-orm", () => ({
  and: vi.fn((...conditions: unknown[]) => ["and", conditions]),
  asc: vi.fn((field: unknown) => ["asc", field]),
  count: vi.fn(() => ({ count: "count" })),
  desc: vi.fn((field: unknown) => ["desc", field]),
  eq: vi.fn((field: string, value: unknown) => ["eq", field, value]),
  ilike: vi.fn((field: string, value: unknown) => ["ilike", field, value]),
  inArray: vi.fn((field: string, values: unknown[]) => ["inArray", field, values]),
  or: vi.fn((...conditions: unknown[]) => ["or", conditions]),
  sql: Object.assign(
    vi.fn((strings: TemplateStringsArray) => ({ sql: strings.join("") })),
    { raw: vi.fn((text: string) => ({ sql: text })) },
  ),
}));

vi.mock("@/lib/database/client", () => ({
  db: {
    select: selectMock,
  },
  schema: {
    repositorySourceFiles: {
      id: "id",
      sourcePath: "sourcePath",
      organizationId: "organizationId",
      projectId: "projectId",
      branchName: "branchName",
    },
    projectTranslationKeys: {
      id: "id",
      key: "key",
      sourceText: "sourceText",
      context: "context",
      type: "type",
      maxLength: "maxLength",
      isHidden: "isHidden",
      hiddenBySyncAt: "hiddenBySyncAt",
      organizationId: "organizationId",
      projectId: "projectId",
      repositorySourceFileId: "repositorySourceFileId",
    },
    translationJobDetails: { jobId: "jobId", sourceFileVersionId: "sourceFileVersionId" },
    projectTranslations: {
      id: "id",
      translationKeyId: "translationKeyId",
      text: "text",
      status: "status",
      organizationId: "organizationId",
      projectId: "projectId",
      targetLocale: "targetLocale",
    },
  },
}));

import { loadProjectTranslationsAsPrefilledEntries } from "./project-translation-service";

describe("loadProjectTranslationsAsPrefilledEntries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    repoLimitMock.mockResolvedValue([]);
    offsetMock.mockResolvedValue([]);
  });

  it("returns an empty map when the source file is not linked to the project", async () => {
    const result = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
    });

    expect(result).toEqual({
      prefilled: {},
      retryKeys: [],
      waitingKeys: [],
      approvedKeys: [],
      truncated: false,
      loadedKeyCount: 0,
      maxKeyCount: 5_000,
      translatedKeyCount: 0,
      openKeyCount: 0,
      editedSegmentSources: {},
    });
    expect(selectMock).toHaveBeenCalledTimes(1);
  });

  it("maps existing project translations to entry keys", async () => {
    repoLimitMock.mockResolvedValueOnce([{ id: "repo_file_1", sourcePath: "locales/en.json" }]);
    offsetMock.mockResolvedValueOnce([
      { id: "key_1", key: "greeting", sourceText: "Hello", hiddenBySyncAt: null },
      { id: "key_2", key: "farewell", sourceText: "Goodbye", hiddenBySyncAt: null },
      { id: "key_3", key: "empty", sourceText: "Pending", hiddenBySyncAt: null },
    ]);

    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(
      () =>
        Promise.resolve([
          { id: "translation_1", translationKeyId: "key_1", text: "Bonjour", status: "approved" },
          { id: "translation_2", translationKeyId: "key_2", text: "Au revoir", status: "draft" },
          { id: "translation_3", translationKeyId: "key_3", text: "   ", status: "draft" },
        ]) as unknown as { limit: typeof repoLimitMock; orderBy: typeof orderByMock },
    );

    const result = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
    });

    expect(result).toEqual({
      prefilled: {
        greeting: "Bonjour",
        farewell: "Au revoir",
      },
      retryKeys: [],
      waitingKeys: [],
      approvedKeys: ["greeting"],
      truncated: false,
      loadedKeyCount: 3,
      maxKeyCount: 5_000,
      translatedKeyCount: 2,
      openKeyCount: 1,
      editedSegmentSources: {},
    });
    expect(selectMock).toHaveBeenCalledTimes(3);
  });

  it("returns the source text of split and joined segments the file still has", async () => {
    repoLimitMock.mockResolvedValueOnce([{ id: "repo_file_1", sourcePath: "guide.html" }]);
    offsetMock.mockResolvedValueOnce([
      { id: "key_1", key: "a", sourceText: "Whole", hiddenBySyncAt: null },
      { id: "key_2", key: "b#srx.0", sourceText: "First.", hiddenBySyncAt: null },
      { id: "key_3", key: "c#join.d", sourceText: "Joined", hiddenBySyncAt: null },
      { id: "key_4", key: "e#srx.0", sourceText: "Dropped.", hiddenBySyncAt: new Date(0) },
    ]);
    whereMock.mockImplementationOnce(() => ({ limit: repoLimitMock, orderBy: orderByMock }));
    whereMock.mockImplementationOnce(() => ({ limit: repoLimitMock, orderBy: orderByMock }));
    whereMock.mockImplementationOnce(
      () =>
        Promise.resolve([]) as unknown as {
          limit: typeof repoLimitMock;
          orderBy: typeof orderByMock;
        },
    );

    const result = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "guide.html",
      targetLocale: "fr",
    });

    expect(result.editedSegmentSources).toEqual({ "b#srx.0": "First.", "c#join.d": "Joined" });
  });

  it("omits needs-review copies of multi-word source text so translate-with-agent can retry", async () => {
    repoLimitMock.mockResolvedValueOnce([{ id: "repo_file_1", sourcePath: "locales/en.json" }]);
    offsetMock.mockResolvedValueOnce([
      { id: "key_1", key: "workspace_knowledge", sourceText: "Enable workspace knowledge" },
      { id: "key_2", key: "brand", sourceText: "Hyperlocalise" },
      { id: "key_3", key: "view_automations", sourceText: "View automations" },
    ]);

    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(
      () =>
        Promise.resolve([
          {
            id: "translation_1",
            translationKeyId: "key_1",
            text: "Enable workspace knowledge",
            status: "needs_review",
          },
          {
            id: "translation_2",
            translationKeyId: "key_2",
            text: "Hyperlocalise",
            status: "needs_review",
          },
          {
            id: "translation_3",
            translationKeyId: "key_3",
            text: "Xem tự động hóa",
            status: "needs_review",
          },
        ]) as unknown as { limit: typeof repoLimitMock; orderBy: typeof orderByMock },
    );

    const result = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "vi",
    });

    expect(result.prefilled).toEqual({
      brand: "Hyperlocalise",
      view_automations: "Xem tự động hóa",
    });
    expect(result.retryKeys).toEqual(["workspace_knowledge"]);
    expect(result.translatedKeyCount).toBe(2);
    expect(result.loadedKeyCount).toBe(3);
  });

  it("keeps approved copies of multi-word source text", async () => {
    repoLimitMock.mockResolvedValueOnce([{ id: "repo_file_1", sourcePath: "locales/en.json" }]);
    offsetMock.mockResolvedValueOnce([
      { id: "key_1", key: "view_automations", sourceText: "View automations" },
    ]);

    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(
      () =>
        Promise.resolve([
          {
            id: "translation_1",
            translationKeyId: "key_1",
            text: "View automations",
            status: "approved",
          },
        ]) as unknown as { limit: typeof repoLimitMock; orderBy: typeof orderByMock },
    );

    const result = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "vi",
    });

    expect(result.prefilled).toEqual({
      view_automations: "View automations",
    });
    expect(result.retryKeys).toEqual([]);
    expect(result.translatedKeyCount).toBe(1);
  });

  it("excludes rejected translations even when text is present", async () => {
    repoLimitMock.mockResolvedValueOnce([{ id: "repo_file_1", sourcePath: "locales/en.json" }]);
    offsetMock.mockResolvedValueOnce([{ id: "key_1", key: "greeting", sourceText: "Hello" }]);

    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(
      () =>
        Promise.resolve([
          {
            id: "translation_1",
            translationKeyId: "key_1",
            text: "Mauvais",
            status: "rejected",
          },
        ]) as unknown as { limit: typeof repoLimitMock; orderBy: typeof orderByMock },
    );

    const result = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
    });

    expect(result.prefilled).toEqual({});
    expect(result.retryKeys).toEqual([]);
    expect(result.truncated).toBe(false);
    expect(result.loadedKeyCount).toBe(1);
    expect(result.translatedKeyCount).toBe(0);
  });

  it("has a job translate outdated text of a plugin's document again, unless it is approved", async () => {
    const load = async (sourcePath: string) => {
      const translations = [
        { id: "t_1", translationKeyId: "key_1", text: "Vieux", status: "needs_review" },
        { id: "t_2", translationKeyId: "key_2", text: "Approuvé", status: "approved" },
      ].map((translation) => ({ ...translation, sourceOutdated: true }));
      // The job names no file version, so the file is found by its path.
      repoLimitMock.mockResolvedValueOnce([]);
      repoLimitMock.mockResolvedValueOnce([{ id: "repo_file_1", sourcePath }]);
      offsetMock.mockResolvedValueOnce([
        { id: "key_1", key: "title", sourceText: "New title" },
        { id: "key_2", key: "excerpt", sourceText: "New excerpt" },
      ]);
      const chain = { limit: repoLimitMock, orderBy: orderByMock };
      whereMock.mockReturnValueOnce(chain).mockReturnValueOnce(chain).mockReturnValueOnce(chain);
      whereMock.mockReturnValueOnce(Promise.resolve(translations) as unknown as typeof chain);
      const { prefilled, retryKeys } = await loadProjectTranslationsAsPrefilledEntries({
        organizationId: "org_1",
        projectId: "project_1",
        sourcePath,
        targetLocale: "fr",
        jobId: "job_1",
      });
      return { prefilled, retryKeys };
    };

    expect(await load("wordpress/blog-1a2b/post/42.json")).toEqual({
      prefilled: { excerpt: "Approuvé" },
      retryKeys: ["title"],
    });
    expect(await load("locales/en.json")).toEqual({
      prefilled: { title: "Vieux", excerpt: "Approuvé" },
      retryKeys: [],
    });
  });

  it("prefills hidden keys with source text for file translation jobs", async () => {
    repoLimitMock.mockResolvedValueOnce([{ id: "repo_file_1", sourcePath: "locales/en.json" }]);
    offsetMock.mockResolvedValueOnce([
      { id: "key_1", key: "hidden.copy", sourceText: "Do not translate", isHidden: true },
      { id: "key_2", key: "greeting", sourceText: "Hello", isHidden: false },
    ]);

    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(
      () =>
        Promise.resolve([]) as unknown as {
          limit: typeof repoLimitMock;
          orderBy: typeof orderByMock;
        },
    );

    const result = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
    });

    expect(result.prefilled).toEqual({
      "hidden.copy": "Do not translate",
    });
    expect(result.retryKeys).toEqual([]);
    expect(result.translatedKeyCount).toBe(0);
    expect(result.loadedKeyCount).toBe(2);
  });

  it("omits source fallbacks when exporting ready translations only", async () => {
    repoLimitMock.mockResolvedValueOnce([{ id: "repo_file_1", sourcePath: "locales/en.json" }]);
    offsetMock.mockResolvedValueOnce([
      { id: "key_1", key: "hidden.copy", sourceText: "Do not translate", isHidden: true },
      { id: "key_2", key: "greeting", sourceText: "Hello", isHidden: false },
      { id: "key_3", key: "farewell", sourceText: "Goodbye", isHidden: false },
    ]);

    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(
      () =>
        Promise.resolve([
          { id: "translation_1", translationKeyId: "key_2", text: "Bonjour", status: "approved" },
        ]) as unknown as { limit: typeof repoLimitMock; orderBy: typeof orderByMock },
    );

    const result = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      includeAllSourceKeys: true,
      readyTranslationsOnly: true,
    });

    expect(result.prefilled).toEqual({
      greeting: "Bonjour",
    });
    expect(result.translatedKeyCount).toBe(1);
    expect(result.loadedKeyCount).toBe(3);
  });

  it("prefills hidden keys with existing translation or source fallback on export", async () => {
    repoLimitMock.mockResolvedValueOnce([{ id: "repo_file_1", sourcePath: "locales/en.json" }]);
    offsetMock.mockResolvedValueOnce([
      { id: "key_1", key: "debug.id", sourceText: "Internal id", isHidden: true },
      { id: "key_2", key: "hidden.copy", sourceText: "Do not translate", isHidden: true },
      { id: "key_3", key: "greeting", sourceText: "Hello", isHidden: false },
    ]);

    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(
      () =>
        Promise.resolve([
          {
            id: "translation_1",
            translationKeyId: "key_1",
            text: "Id interne",
            status: "approved",
          },
        ]) as unknown as { limit: typeof repoLimitMock; orderBy: typeof orderByMock },
    );

    const result = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      includeAllSourceKeys: true,
    });

    expect(result.prefilled).toEqual({
      "debug.id": "Id interne",
      "hidden.copy": "Do not translate",
      greeting: "Hello",
    });
    expect(result.loadedKeyCount).toBe(3);
    expect(result.translatedKeyCount).toBe(1);
  });

  it("exports every source key with source fallback when includeAllSourceKeys is enabled", async () => {
    repoLimitMock.mockResolvedValueOnce([{ id: "repo_file_1", sourcePath: "locales/en.json" }]);
    offsetMock.mockResolvedValueOnce([
      { id: "key_1", key: "greeting", sourceText: "Hello" },
      { id: "key_2", key: "farewell", sourceText: "Goodbye" },
      { id: "key_3", key: "empty", sourceText: "Pending" },
    ]);

    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(
      () =>
        Promise.resolve([
          { id: "translation_1", translationKeyId: "key_1", text: "Bonjour", status: "approved" },
        ]) as unknown as { limit: typeof repoLimitMock; orderBy: typeof orderByMock },
    );

    const result = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      includeAllSourceKeys: true,
    });

    expect(result.prefilled).toEqual({
      greeting: "Bonjour",
      farewell: "Goodbye",
      empty: "Pending",
    });
    expect(result.retryKeys).toEqual([]);
    expect(result.translatedKeyCount).toBe(1);
  });

  it("falls back to source text for omitted same-as-source reviews when exporting all keys", async () => {
    repoLimitMock.mockResolvedValueOnce([{ id: "repo_file_1", sourcePath: "locales/en.json" }]);
    offsetMock.mockResolvedValueOnce([
      { id: "key_1", key: "workspace_knowledge", sourceText: "Enable workspace knowledge" },
    ]);

    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(
      () =>
        Promise.resolve([
          {
            id: "translation_1",
            translationKeyId: "key_1",
            text: "Enable workspace knowledge",
            status: "needs_review",
          },
        ]) as unknown as { limit: typeof repoLimitMock; orderBy: typeof orderByMock },
    );

    const result = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "vi",
      includeAllSourceKeys: true,
    });

    expect(result.prefilled).toEqual({
      workspace_knowledge: "Enable workspace knowledge",
    });
    expect(result.retryKeys).toEqual(["workspace_knowledge"]);
    expect(result.translatedKeyCount).toBe(0);
  });

  it("keeps same-as-source reviews when asked, as a download does", async () => {
    repoLimitMock.mockResolvedValueOnce([{ id: "repo_file_1", sourcePath: "locales/en.json" }]);
    offsetMock.mockResolvedValueOnce([
      { id: "key_1", key: "workspace_knowledge", sourceText: "Enable workspace knowledge" },
    ]);

    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(
      () =>
        Promise.resolve([
          {
            id: "translation_1",
            translationKeyId: "key_1",
            text: "Enable workspace knowledge",
            status: "needs_review",
          },
        ]) as unknown as { limit: typeof repoLimitMock; orderBy: typeof orderByMock },
    );

    const result = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "vi",
      readyTranslationsOnly: true,
      keepSameAsSource: true,
    });

    expect(result.prefilled).toEqual({
      workspace_knowledge: "Enable workspace knowledge",
    });
    expect(result.retryKeys).toEqual([]);
    expect(result.translatedKeyCount).toBe(1);
  });

  it("exports source fallback entries when no target translations exist", async () => {
    repoLimitMock.mockResolvedValueOnce([{ id: "repo_file_1", sourcePath: "locales/en.json" }]);
    offsetMock.mockResolvedValueOnce([
      { id: "key_1", key: "greeting", sourceText: "Hello", hiddenBySyncAt: null },
      { id: "key_2", key: "farewell", sourceText: "Goodbye", hiddenBySyncAt: null },
    ]);

    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(
      () =>
        Promise.resolve([]) as unknown as {
          limit: typeof repoLimitMock;
          orderBy: typeof orderByMock;
        },
    );

    const result = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      includeAllSourceKeys: true,
    });

    expect(result).toEqual({
      prefilled: {
        greeting: "Hello",
        farewell: "Goodbye",
      },
      retryKeys: [],
      waitingKeys: [],
      approvedKeys: [],
      truncated: false,
      loadedKeyCount: 2,
      maxKeyCount: 5_000,
      translatedKeyCount: 0,
      openKeyCount: 2,
      editedSegmentSources: {},
    });
  });

  it("loads all keys across paginated fetches when the source file exceeds one page", async () => {
    const pageOneKeys = Array.from({ length: 5_000 }, (_, index) => ({
      id: `key_${index}`,
      key: `entry_${index}`,
      sourceText: `Source ${index}`,
    }));
    const pageTwoKeys = [{ id: "key_5000", key: "entry_5000", sourceText: "Source 5000" }];

    repoLimitMock.mockResolvedValueOnce([{ id: "repo_file_1", sourcePath: "locales/en.json" }]);
    offsetMock.mockResolvedValueOnce(pageOneKeys).mockResolvedValueOnce(pageTwoKeys);

    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(
      () =>
        Promise.resolve([]) as unknown as {
          limit: typeof repoLimitMock;
          orderBy: typeof orderByMock;
        },
    );
    whereMock.mockImplementationOnce(() => ({
      limit: repoLimitMock,
      orderBy: orderByMock,
    }));
    whereMock.mockImplementationOnce(
      () =>
        Promise.resolve([]) as unknown as {
          limit: typeof repoLimitMock;
          orderBy: typeof orderByMock;
        },
    );

    const result = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      includeAllSourceKeys: true,
    });

    expect(result.truncated).toBe(false);
    expect(result.loadedKeyCount).toBe(5_001);
    expect(result.maxKeyCount).toBe(5_000);
    expect(result.translatedKeyCount).toBe(0);
    expect(Object.keys(result.prefilled)).toHaveLength(5_001);
    expect(result.prefilled.entry_0).toBe("Source 0");
    expect(result.prefilled.entry_5000).toBe("Source 5000");
    expect(offsetMock).toHaveBeenCalledTimes(2);
  });
});
