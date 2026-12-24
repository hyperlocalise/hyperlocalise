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

vi.hoisted(() => {
  process.env.CI = "true";
});

vi.mock("@/lib/env", () => ({
  env: {
    OPENAI_API_KEY: "test-openai-api-key",
  },
}));

const loadTranslationContextProjectMock = vi.fn();
const loadProviderCrowdinDownloadContextMock = vi.fn();
const resolveProviderSourceFileDownloadMock = vi.fn();
const reuseFileTranslationMemoryEntriesMock = vi.fn();

const createTranslationSandboxMock = vi.fn();
const prepareSandboxMock = vi.fn();
const disposeTranslationSandboxMock = vi.fn();
const downloadAttachmentMock = vi.fn();
const downloadCrowdinSourceInSandboxMock = vi.fn();
const downloadCrowdinTranslationsInSandboxMock = vi.fn();
const extractSandboxEntriesMock = vi.fn();
const readTranslatedFileMock = vi.fn();
const buildMultiFileMultiLocaleTempConfigMock = vi.fn();
const buildCrowdinMultiFileSandboxConfigMock = vi.fn();
const writeTempConfigMock = vi.fn();
const writeFileToSandboxMock = vi.fn();
const runSandboxCommandMock = vi.fn();
const readSandboxCliTokenUsageMock = vi.fn();
const getSandboxTranslationEnvMock = vi.fn();
const getOutputFilenameMock = vi.fn();
const getOutputFilenamePatternMock = vi.fn();

vi.mock("@/lib/translation/context", () => ({
  loadTranslationContextProject: (...args: unknown[]) => loadTranslationContextProjectMock(...args),
}));

vi.mock("@/lib/providers/jobs/download-provider-source-file", () => ({
  loadProviderCrowdinDownloadContext: (...args: unknown[]) =>
    loadProviderCrowdinDownloadContextMock(...args),
  resolveProviderSourceFileDownload: (...args: unknown[]) =>
    resolveProviderSourceFileDownloadMock(...args),
}));

vi.mock("@/lib/translation/file-memory", () => ({
  reuseFileTranslationMemoryEntries: (...args: unknown[]) =>
    reuseFileTranslationMemoryEntriesMock(...args),
}));

vi.mock("@/lib/glossary/query-glossary-terms", () => ({
  FILE_TRANSLATION_GLOSSARY_PAIR_LIMIT: 500,
  listGlossaryTermsForProject: vi.fn(async () => []),
}));

vi.mock("@/lib/database/client", () => ({
  db: {
    select: () => ({
      from: () => ({
        innerJoin: () => ({
          innerJoin: () => ({
            where: () => ({
              orderBy: () => ({
                limit: async () => [],
              }),
            }),
          }),
        }),
      }),
    }),
  },
  schema: {
    glossaryTerms: {
      sourceTerm: "sourceTerm",
      targetTerm: "targetTerm",
      description: "description",
      forbidden: "forbidden",
      caseSensitive: "caseSensitive",
      glossaryId: "glossaryId",
      reviewStatus: "reviewStatus",
    },
    glossaries: {
      id: "id",
      targetLocale: "targetLocale",
      sourceLocale: "sourceLocale",
      status: "status",
    },
    projectGlossaries: {
      projectId: "projectId",
      glossaryId: "glossaryId",
      priority: "priority",
    },
  },
}));

vi.mock("@/lib/translation/sandbox-byok", () => ({
  loadSandboxByokCredential: vi.fn(async () => null),
  loadSandboxByokCredentialForJob: vi.fn(async () => null),
}));

vi.mock("@/lib/translation/sandbox", async () => {
  const { hlEntriesPayloadToStringMap } = await import("@/lib/projects/files/hl-entries");

  return {
    createTranslationSandbox: (...args: unknown[]) => createTranslationSandboxMock(...args),
    prepareSandbox: (...args: unknown[]) => prepareSandboxMock(...args),
    disposeTranslationSandbox: (...args: unknown[]) => disposeTranslationSandboxMock(...args),
    downloadAttachment: (...args: unknown[]) => downloadAttachmentMock(...args),
    downloadCrowdinSourceInSandbox: (...args: unknown[]) =>
      downloadCrowdinSourceInSandboxMock(...args),
    downloadCrowdinTranslationsInSandbox: (...args: unknown[]) =>
      downloadCrowdinTranslationsInSandboxMock(...args),
    extractSandboxEntries: (...args: unknown[]) => extractSandboxEntriesMock(...args),
    readTranslatedFile: (...args: unknown[]) => readTranslatedFileMock(...args),
    buildMultiFileMultiLocaleTempConfig: (...args: unknown[]) =>
      buildMultiFileMultiLocaleTempConfigMock(...args),
    buildCrowdinMultiFileSandboxConfig: (...args: unknown[]) =>
      buildCrowdinMultiFileSandboxConfigMock(...args),
    writeTempConfig: (...args: unknown[]) => writeTempConfigMock(...args),
    writeFileToSandbox: (...args: unknown[]) => writeFileToSandboxMock(...args),
    runSandboxCommand: (...args: unknown[]) => runSandboxCommandMock(...args),
    readSandboxCliTokenUsage: (...args: unknown[]) => readSandboxCliTokenUsageMock(...args),
    getSandboxTranslationEnv: (...args: unknown[]) => getSandboxTranslationEnvMock(...args),
    getOutputFilename: (...args: unknown[]) => getOutputFilenameMock(...args),
    getOutputFilenamePattern: (...args: unknown[]) => getOutputFilenamePatternMock(...args),
    hlEntriesPayloadToStringMap,
    sandboxI18nConfigPath: ".hl-sandbox-i18n.yml",
  };
});

import { loadSandboxByokCredential } from "@/lib/translation/sandbox-byok";

import {
  isProviderFileFullyTranslated,
  mergeLocaleKeyedPrefills,
  shouldUseProviderFileTranslation,
  summarizeProviderUnitFileIds,
  translateProviderJobFiles,
} from "./provider-agent-file-translate";

describe("summarizeProviderUnitFileIds", () => {
  it("counts units by fileId and maps blank ids to (null)", () => {
    expect(
      summarizeProviderUnitFileIds([
        {
          externalStringId: "1",
          key: "hello",
          sourceText: "Hello",
          fileId: "file-1",
          translations: [],
        },
        {
          externalStringId: "2",
          key: "bye",
          sourceText: "Bye",
          fileId: "file-1",
          translations: [],
        },
        {
          externalStringId: "3",
          key: "orphan",
          sourceText: "Orphan",
          fileId: "   ",
          translations: [],
        },
        {
          externalStringId: "4",
          key: "missing",
          sourceText: "Missing",
          fileId: null as unknown as string,
          translations: [],
        },
      ]),
    ).toEqual({
      "file-1": 2,
      "(null)": 2,
    });
  });
});

describe("shouldUseProviderFileTranslation", () => {
  it("returns true when any source file has a non-blank sourcePath", () => {
    expect(
      shouldUseProviderFileTranslation({
        sourceFiles: [
          { id: "file-1", displayName: "a.json", sourcePath: "   " },
          { id: "file-2", displayName: "b.json", sourcePath: "locales/b.json" },
        ],
      }),
    ).toBe(true);
  });

  it("returns false when every sourcePath is missing or whitespace", () => {
    expect(
      shouldUseProviderFileTranslation({
        sourceFiles: [
          { id: "file-1", displayName: "a.json", sourcePath: "" },
          { id: "file-2", displayName: "b.json", sourcePath: " \t " },
          { id: "file-3", displayName: "c.json", sourcePath: null },
        ],
      }),
    ).toBe(false);
  });
});

describe("isProviderFileFullyTranslated", () => {
  it("returns true when every unit has a translation for every locale", () => {
    expect(
      isProviderFileFullyTranslated({
        targetLocales: ["fr", "de"],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            fileId: "file-1",
            translations: [
              { locale: "fr", text: "Bonjour" },
              { locale: "de", text: "Hallo" },
            ],
          },
        ],
      }),
    ).toBe(true);
  });

  it("returns false when any unit/locale is missing a translation", () => {
    expect(
      isProviderFileFullyTranslated({
        targetLocales: ["fr", "de"],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            fileId: "file-1",
            translations: [{ locale: "fr", text: "Bonjour" }],
          },
        ],
      }),
    ).toBe(false);
  });

  it("treats blank translations as missing", () => {
    expect(
      isProviderFileFullyTranslated({
        targetLocales: ["fr"],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            fileId: "file-1",
            translations: [{ locale: "fr", text: "   " }],
          },
        ],
      }),
    ).toBe(false);
  });

  it("returns true when targetLocales is empty", () => {
    expect(
      isProviderFileFullyTranslated({
        targetLocales: [],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            fileId: "file-1",
            translations: [],
          },
        ],
      }),
    ).toBe(true);
  });
});

describe("mergeLocaleKeyedPrefills", () => {
  it("keeps prefills for keys owned by a single file", () => {
    expect(
      mergeLocaleKeyedPrefills([
        { entryKeys: ["hello"], prefillsByLocale: { fr: { hello: "Bonjour" } } },
        { entryKeys: ["bye"], prefillsByLocale: { fr: { bye: "Au revoir" } } },
      ]),
    ).toEqual({
      fr: { hello: "Bonjour", bye: "Au revoir" },
    });
  });

  it("drops keys shared by more than one file even when the values agree", () => {
    expect(
      mergeLocaleKeyedPrefills([
        {
          entryKeys: ["hello", "save"],
          prefillsByLocale: { fr: { hello: "Bonjour", save: "Enregistrer" } },
        },
        {
          entryKeys: ["hello", "save"],
          prefillsByLocale: { fr: { hello: "Bonjour", save: "Sauver" } },
        },
      ]),
    ).toEqual({
      fr: {},
    });
  });

  it("drops a key another file owns even when only one file has a prefill for it", () => {
    expect(
      mergeLocaleKeyedPrefills([
        { entryKeys: ["title"], prefillsByLocale: { fr: { title: "Titre" } } },
        { entryKeys: ["title"], prefillsByLocale: { fr: {} } },
      ]),
    ).toEqual({
      fr: {},
    });
  });
});

describe("translateProviderJobFiles", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadTranslationContextProjectMock.mockResolvedValue({
      name: "Demo",
      translationContext: "App UI",
    });
    loadProviderCrowdinDownloadContextMock.mockResolvedValue({
      ok: true,
      externalProjectId: "123",
      secretMaterial: "secret",
      baseUrl: null,
    });
    resolveProviderSourceFileDownloadMock.mockResolvedValue({
      ok: true,
      downloadUrl: "https://example.com/file.json",
      filename: "messages.json",
      fileFormat: "json",
    });
    reuseFileTranslationMemoryEntriesMock.mockResolvedValue({ prefilled: {}, matchesByKey: {} });
    createTranslationSandboxMock.mockResolvedValue({ sandboxId: "sandbox_shared" });
    prepareSandboxMock.mockResolvedValue(undefined);
    disposeTranslationSandboxMock.mockResolvedValue(undefined);
    downloadAttachmentMock.mockResolvedValue(undefined);
    downloadCrowdinSourceInSandboxMock.mockResolvedValue({ ok: true });
    downloadCrowdinTranslationsInSandboxMock.mockResolvedValue({ ok: false });
    buildCrowdinMultiFileSandboxConfigMock.mockReturnValue("crowdin-config");
    buildMultiFileMultiLocaleTempConfigMock.mockReturnValue("i18n-config");
    writeTempConfigMock.mockResolvedValue(undefined);
    writeFileToSandboxMock.mockResolvedValue(undefined);
    getSandboxTranslationEnvMock.mockReturnValue({});
    runSandboxCommandMock.mockResolvedValue({ exitCode: 0, output: "" });
    readSandboxCliTokenUsageMock.mockResolvedValue({
      inputTokens: 12,
      outputTokens: 4,
      totalTokens: 16,
    });
    getOutputFilenamePatternMock.mockImplementation(
      (filename: string) => `${filename.replace(/\.json$/, "")}-{{target}}.json`,
    );
    getOutputFilenameMock.mockImplementation(
      (filename: string, locale: string) => `${filename.replace(/\.json$/, "")}-${locale}.json`,
    );
    readTranslatedFileMock.mockImplementation(async (_sandboxId: string, path: string) => {
      if (path.includes("file-1") && path.includes("-fr")) {
        return Buffer.from('{"hello":"Bonjour"}', "utf8");
      }
      if (path.includes("file-2") && path.includes("-fr")) {
        return Buffer.from('{"bye":"Au revoir"}', "utf8");
      }
      if (path.includes("file-pending") && path.includes("-fr")) {
        return Buffer.from('{"bye":"Au revoir"}', "utf8");
      }
      if (path.includes("file-1")) {
        return Buffer.from('{"hello":"Hello"}', "utf8");
      }
      if (path.includes("file-2") || path.includes("file-pending")) {
        return Buffer.from('{"bye":"Goodbye"}', "utf8");
      }
      return Buffer.from("{}", "utf8");
    });
    extractSandboxEntriesMock.mockImplementation(async (_sandboxId: string, path: string) => {
      if (path.includes("file-1") && path.includes("-fr")) {
        return { ok: true, entries: { hello: "Bonjour" } };
      }
      if ((path.includes("file-2") || path.includes("file-pending")) && path.includes("-fr")) {
        return { ok: true, entries: { bye: "Au revoir" } };
      }
      if (path.includes("file-1")) {
        return { ok: true, entries: { hello: "Hello" } };
      }
      if (path.includes("file-2") || path.includes("file-pending")) {
        return { ok: true, entries: { bye: "Goodbye" } };
      }
      return { ok: true, entries: {} };
    });
  });

  it("skips sandbox creation when every source file is already fully translated", async () => {
    const result = await translateProviderJobFiles({
      organizationId: "org_1",
      projectId: "project_1",
      providerKind: "crowdin",
      sourceFiles: [
        {
          id: "file-1",
          displayName: "messages.json",
          sourcePath: "locales/messages.json",
        },
      ],
      content: {
        externalJobId: "task-1",
        sourceLocale: "en",
        targetLocales: ["fr"],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            fileId: "file-1",
            translations: [{ locale: "fr", text: "Bonjour" }],
          },
        ],
      },
    });

    expect(result).toMatchObject({
      filesProcessed: 0,
      unitsProcessed: 0,
      skippedExistingLocales: 1,
      changedItems: [],
    });
    expect(createTranslationSandboxMock).not.toHaveBeenCalled();
    expect(disposeTranslationSandboxMock).not.toHaveBeenCalled();
  });

  it("runs one multi-file hl config for multiple pending files", async () => {
    const result = await translateProviderJobFiles({
      organizationId: "org_1",
      projectId: "project_1",
      providerKind: "crowdin",
      sourceFiles: [
        {
          id: "file-1",
          displayName: "a.json",
          sourcePath: "locales/a.json",
        },
        {
          id: "file-2",
          displayName: "b.json",
          sourcePath: "locales/b.json",
        },
      ],
      content: {
        externalJobId: "task-1",
        sourceLocale: "en",
        targetLocales: ["fr"],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            fileId: "file-1",
            translations: [],
          },
          {
            externalStringId: "2",
            key: "bye",
            sourceText: "Goodbye",
            fileId: "file-2",
            translations: [],
          },
        ],
      },
    });

    expect(createTranslationSandboxMock).toHaveBeenCalledTimes(1);
    expect(prepareSandboxMock).toHaveBeenCalledTimes(1);
    expect(disposeTranslationSandboxMock).toHaveBeenCalledTimes(1);
    expect(buildMultiFileMultiLocaleTempConfigMock).toHaveBeenCalledTimes(1);
    expect(buildMultiFileMultiLocaleTempConfigMock).toHaveBeenCalledWith(
      [
        {
          from: "work_file-1_c2bb3ccfff6a_a.json",
          to: "work_file-1_c2bb3ccfff6a_a-{{target}}.json",
        },
        {
          from: "work_file-2_69453e62c1ee_b.json",
          to: "work_file-2_69453e62c1ee_b-{{target}}.json",
        },
      ],
      "en",
      ["fr"],
      null,
      expect.objectContaining({ projectName: "Demo" }),
      null,
    );
    expect(runSandboxCommandMock).toHaveBeenCalledTimes(1);
    expect(runSandboxCommandMock).toHaveBeenCalledWith(
      "sandbox_shared",
      "bash",
      ["-lc", expect.stringMatching(/--output '.+' --output-detail summary$/)],
      expect.any(Object),
    );
    expect(result.tokenUsage).toEqual({
      inputTokens: 12,
      outputTokens: 4,
      totalTokens: 16,
      modelId: "openai/gpt-6-luna",
      credentialSource: "gateway",
    });
    expect(result.filesProcessed).toBe(2);
    expect(result.unitsProcessed).toBe(2);
    expect(result.changedItems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "hello", to: "Bonjour", fileId: "file-1" }),
        expect.objectContaining({ key: "bye", to: "Au revoir", fileId: "file-2" }),
      ]),
    );
  });

  it("shell-escapes apostrophes in locale flags for the batched hl run", async () => {
    await translateProviderJobFiles({
      organizationId: "org_1",
      projectId: "project_1",
      providerKind: "crowdin",
      targetLocales: ["fr'x"],
      sourceFiles: [
        {
          id: "file-1",
          displayName: "a.json",
          sourcePath: "locales/a.json",
        },
      ],
      content: {
        externalJobId: "task-1",
        sourceLocale: "en",
        targetLocales: ["fr'x"],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            fileId: "file-1",
            translations: [],
          },
        ],
      },
    });

    expect(runSandboxCommandMock).toHaveBeenCalledWith(
      "sandbox_shared",
      "bash",
      ["-lc", expect.stringContaining("--locale 'fr'\\''x'")],
      expect.any(Object),
    );
  });

  it("uses distinct download and config filenames when sanitized provider file IDs collide", async () => {
    await translateProviderJobFiles({
      organizationId: "org_1",
      projectId: "project_1",
      providerKind: "crowdin",
      sourceFiles: [
        {
          id: "web::a/b/foo.json",
          displayName: "foo.json",
          sourcePath: "a/b/foo.json",
        },
        {
          id: "web::a_b/foo.json",
          displayName: "foo.json",
          sourcePath: "a_b/foo.json",
        },
      ],
      content: {
        externalJobId: "task-1",
        sourceLocale: "en",
        targetLocales: ["fr"],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            fileId: "web::a/b/foo.json",
            translations: [],
          },
          {
            externalStringId: "2",
            key: "bye",
            sourceText: "Goodbye",
            fileId: "web::a_b/foo.json",
            translations: [],
          },
        ],
      },
    });

    const downloadFilenames = downloadCrowdinSourceInSandboxMock.mock.calls.map(
      ([call]) => call.sourceFilename,
    );
    expect(downloadFilenames).toHaveLength(2);
    expect(new Set(downloadFilenames).size).toBe(2);
    expect(downloadFilenames).toEqual([
      "work_web__a_b_foo.json_236fd0ec964e_foo.json",
      "work_web__a_b_foo.json_0ac26f21cf33_foo.json",
    ]);

    const [configuredFiles] = buildMultiFileMultiLocaleTempConfigMock.mock.calls[0]!;
    const configFilenames = configuredFiles.map((file: { from: string }) => file.from);
    expect(new Set(configFilenames).size).toBe(2);
    expect(configFilenames).toEqual(downloadFilenames);
  });

  it("preserves readable outputs when the multi-file hl run reports a partial failure", async () => {
    runSandboxCommandMock.mockResolvedValue({
      exitCode: 1,
      output: "run completed with failures: 1",
    });
    readTranslatedFileMock.mockImplementation(async (_sandboxId: string, path: string) => {
      if (path.includes("file-1") && path.includes("-fr")) {
        return Buffer.from('{"hello":"Bonjour"}', "utf8");
      }
      if (path.includes("file-2") && path.includes("-fr")) {
        throw new Error("translated output not found");
      }
      if (path.includes("file-1")) {
        return Buffer.from('{"hello":"Hello"}', "utf8");
      }
      if (path.includes("file-2")) {
        return Buffer.from('{"bye":"Goodbye"}', "utf8");
      }
      return Buffer.from("{}", "utf8");
    });

    const result = await translateProviderJobFiles({
      organizationId: "org_1",
      projectId: "project_1",
      providerKind: "crowdin",
      sourceFiles: [
        {
          id: "file-1",
          displayName: "a.json",
          sourcePath: "locales/a.json",
        },
        {
          id: "file-2",
          displayName: "b.json",
          sourcePath: "locales/b.json",
        },
      ],
      content: {
        externalJobId: "task-1",
        sourceLocale: "en",
        targetLocales: ["fr"],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            fileId: "file-1",
            translations: [],
          },
          {
            externalStringId: "2",
            key: "bye",
            sourceText: "Goodbye",
            fileId: "file-2",
            translations: [],
          },
        ],
      },
    });

    expect(result.changedItems).toEqual([expect.objectContaining({ key: "hello", to: "Bonjour" })]);
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Batch file translation failed"),
        expect.stringContaining("File translation failed for b.json (fr)"),
      ]),
    );
  });

  it("does not create a sandbox for fully translated files mixed with pending files", async () => {
    const result = await translateProviderJobFiles({
      organizationId: "org_1",
      projectId: "project_1",
      providerKind: "crowdin",
      sourceFiles: [
        {
          id: "file-done",
          displayName: "done.json",
          sourcePath: "locales/done.json",
        },
        {
          id: "file-pending",
          displayName: "pending.json",
          sourcePath: "locales/pending.json",
        },
      ],
      content: {
        externalJobId: "task-1",
        sourceLocale: "en",
        targetLocales: ["fr"],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            fileId: "file-done",
            translations: [{ locale: "fr", text: "Bonjour" }],
          },
          {
            externalStringId: "2",
            key: "bye",
            sourceText: "Goodbye",
            fileId: "file-pending",
            translations: [],
          },
        ],
      },
    });

    expect(createTranslationSandboxMock).toHaveBeenCalledTimes(1);
    expect(downloadCrowdinSourceInSandboxMock).toHaveBeenCalledTimes(1);
    expect(downloadCrowdinSourceInSandboxMock).toHaveBeenCalledWith(
      expect.objectContaining({ externalFileId: "file-pending" }),
    );
    expect(buildMultiFileMultiLocaleTempConfigMock).toHaveBeenCalledWith(
      [
        {
          from: "work_file-pending_074d1b841541_pending.json",
          to: "work_file-pending_074d1b841541_pending-{{target}}.json",
        },
      ],
      "en",
      ["fr"],
      null,
      expect.any(Object),
      null,
    );
    expect(result.filesProcessed).toBe(1);
    expect(result.skippedExistingLocales).toBe(1);
  });

  it("skips sandbox work when requested locales do not intersect content locales", async () => {
    const result = await translateProviderJobFiles({
      organizationId: "org_1",
      projectId: "project_1",
      providerKind: "crowdin",
      targetLocales: ["ja"],
      sourceFiles: [
        {
          id: "file-1",
          displayName: "messages.json",
          sourcePath: "locales/messages.json",
        },
      ],
      content: {
        externalJobId: "task-1",
        sourceLocale: "en",
        targetLocales: ["fr"],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            fileId: "file-1",
            translations: [],
          },
        ],
      },
    });

    expect(result).toMatchObject({
      filesProcessed: 0,
      unitsProcessed: 0,
      changedItems: [],
    });
    expect(createTranslationSandboxMock).not.toHaveBeenCalled();
    expect(disposeTranslationSandboxMock).not.toHaveBeenCalled();
  });

  it("stops the sandbox and proposes nothing when a failed batch flushes no outputs", async () => {
    runSandboxCommandMock.mockResolvedValue({
      exitCode: 1,
      output: "hl run crashed",
    });
    readTranslatedFileMock.mockImplementation(async (_sandboxId: string, path: string) => {
      if (path.includes("-fr")) {
        throw new Error("translated output not found");
      }
      return Buffer.from('{"hello":"Hello"}', "utf8");
    });

    const result = await translateProviderJobFiles({
      organizationId: "org_1",
      projectId: "project_1",
      providerKind: "crowdin",
      sourceFiles: [
        {
          id: "file-1",
          displayName: "a.json",
          sourcePath: "locales/a.json",
        },
      ],
      content: {
        externalJobId: "task-1",
        sourceLocale: "en",
        targetLocales: ["fr"],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            fileId: "file-1",
            translations: [],
          },
        ],
      },
    });

    expect(createTranslationSandboxMock).toHaveBeenCalledTimes(1);
    expect(disposeTranslationSandboxMock).toHaveBeenCalledTimes(1);
    expect(result.changedItems).toEqual([]);
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.stringContaining("Batch file translation failed"),
        expect.stringContaining("File translation failed for a.json (fr)"),
      ]),
    );
  });

  it("carries translation memory provenance into file proposals", async () => {
    reuseFileTranslationMemoryEntriesMock.mockResolvedValue({
      prefilled: { hello: "Bonjour" },
      matchesByKey: {
        hello: [
          {
            memoryId: "memory_1",
            memoryName: "Project TM",
            sourceText: "Hello",
            targetText: "Bonjour",
            targetLocale: "fr",
            matchScore: 100,
            matchSource: "synced_database",
            providerKind: null,
            resourceId: "memory_1",
            externalResourceId: null,
          },
        ],
      },
    });
    readTranslatedFileMock.mockImplementation(async (_sandboxId: string, path: string) => {
      if (path.includes("file-1") && path.includes("-fr")) {
        return Buffer.from('{"hello":"Bonjour"}', "utf8");
      }
      if (path.includes("file-1")) {
        return Buffer.from('{"hello":"Hello"}', "utf8");
      }
      return Buffer.from("{}", "utf8");
    });
    extractSandboxEntriesMock.mockImplementation(async (_sandboxId: string, path: string) => {
      if (path.includes("file-1") && path.includes("-fr")) {
        return { ok: true, entries: { hello: "Bonjour" } };
      }
      if (path.includes("file-1")) {
        return { ok: true, entries: { hello: "Hello" } };
      }
      return { ok: true, entries: {} };
    });

    const result = await translateProviderJobFiles({
      organizationId: "org_1",
      projectId: "project_1",
      providerKind: "crowdin",
      sourceFiles: [
        {
          id: "file-1",
          displayName: "a.json",
          sourcePath: "locales/a.json",
        },
      ],
      content: {
        externalJobId: "task-1",
        sourceLocale: "en",
        targetLocales: ["fr"],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            fileId: "file-1",
            translations: [],
          },
        ],
      },
    });

    expect(result.changedItems).toEqual([
      expect.objectContaining({
        key: "hello",
        to: "Bonjour",
        translationMemoryMatchesUsed: [
          expect.objectContaining({
            memoryId: "memory_1",
            memoryName: "Project TM",
            matchSource: "synced_database",
          }),
        ],
      }),
    ]);
  });

  it("filters untranslated units from crowdin prefill while keeping translated exports", async () => {
    downloadCrowdinTranslationsInSandboxMock.mockResolvedValue({ ok: true });
    let mixedFrenchExtractCount = 0;
    readTranslatedFileMock.mockImplementation(async (_sandboxId: string, path: string) => {
      if (path.includes("file-mixed") && path.includes("-fr")) {
        return Buffer.from('{"hello":"Bonjour","pending":"En attente"}', "utf8");
      }
      if (path.includes("file-mixed")) {
        return Buffer.from('{"hello":"Hello","pending":"Pending"}', "utf8");
      }
      return Buffer.from("{}", "utf8");
    });
    extractSandboxEntriesMock.mockImplementation(async (_sandboxId: string, path: string) => {
      if (path.includes("file-mixed") && path.includes("-fr")) {
        mixedFrenchExtractCount += 1;
        if (mixedFrenchExtractCount === 1) {
          return {
            ok: true,
            entries: { hello: "Bonjour (crowdin)", pending: "En attente (crowdin)" },
          };
        }
        return { ok: true, entries: { hello: "Bonjour", pending: "En attente" } };
      }
      if (path.includes("file-mixed")) {
        return { ok: true, entries: { hello: "Hello", pending: "Pending" } };
      }
      return { ok: true, entries: {} };
    });

    const result = await translateProviderJobFiles({
      organizationId: "org_1",
      projectId: "project_1",
      providerKind: "crowdin",
      sourceFiles: [
        {
          id: "file-mixed",
          displayName: "messages.json",
          sourcePath: "locales/messages.json",
        },
      ],
      content: {
        externalJobId: "task-1",
        sourceLocale: "en",
        targetLocales: ["fr"],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            fileId: "file-mixed",
            translations: [{ locale: "fr", text: "Bonjour" }],
          },
          {
            externalStringId: "2",
            key: "pending",
            sourceText: "Pending",
            fileId: "file-mixed",
            translations: [],
          },
        ],
      },
    });

    expect(downloadCrowdinTranslationsInSandboxMock).toHaveBeenCalledWith(
      expect.objectContaining({ targetLocale: "fr", mergeApproved: true }),
    );
    const prefillWrite = writeFileToSandboxMock.mock.calls.find(
      ([, path]) => path === "/tmp/prefilled-by-locale.json",
    );
    expect(prefillWrite).toBeDefined();
    expect(JSON.parse(prefillWrite![2].toString("utf8"))).toEqual({
      fr: { hello: "Bonjour" },
    });
    expect(result.changedItems).toEqual([
      expect.objectContaining({ key: "pending", to: "En attente", fileId: "file-mixed" }),
    ]);
    expect(result.changedItems.some((item) => item.key === "hello")).toBe(false);
  });

  it("does not crowdin-prefill shared keys for files that still need translation", async () => {
    downloadCrowdinTranslationsInSandboxMock.mockResolvedValue({ ok: true });
    const frenchExtractCountByFile = new Map<string, number>();
    readTranslatedFileMock.mockImplementation(async (_sandboxId: string, path: string) => {
      if (path.includes("-fr")) {
        if (path.includes("file-a")) {
          return Buffer.from('{"save":"Enregistrer","greeting":"Salut"}', "utf8");
        }
        if (path.includes("file-b")) {
          return Buffer.from('{"save":"Sauver"}', "utf8");
        }
      }
      if (path.includes("file-a")) {
        return Buffer.from('{"save":"Save","greeting":"Hello"}', "utf8");
      }
      if (path.includes("file-b")) {
        return Buffer.from('{"save":"Save"}', "utf8");
      }
      return Buffer.from("{}", "utf8");
    });
    extractSandboxEntriesMock.mockImplementation(async (_sandboxId: string, path: string) => {
      const fileId = path.includes("file-a") ? "file-a" : path.includes("file-b") ? "file-b" : null;
      if (fileId && path.includes("-fr")) {
        const count = (frenchExtractCountByFile.get(fileId) ?? 0) + 1;
        frenchExtractCountByFile.set(fileId, count);
        if (count === 1) {
          return {
            ok: true,
            entries: { save: "Enregistrer (crowdin)", greeting: "Salut (crowdin)" },
          };
        }
        if (fileId === "file-a") {
          return { ok: true, entries: { save: "Enregistrer", greeting: "Salut" } };
        }
        return { ok: true, entries: { save: "Sauver" } };
      }
      if (path.includes("file-a")) {
        return { ok: true, entries: { save: "Save", greeting: "Hello" } };
      }
      if (path.includes("file-b")) {
        return { ok: true, entries: { save: "Save" } };
      }
      return { ok: true, entries: {} };
    });

    const result = await translateProviderJobFiles({
      organizationId: "org_1",
      projectId: "project_1",
      providerKind: "crowdin",
      sourceFiles: [
        {
          id: "file-a",
          displayName: "a.json",
          sourcePath: "locales/a.json",
        },
        {
          id: "file-b",
          displayName: "b.json",
          sourcePath: "locales/b.json",
        },
      ],
      content: {
        externalJobId: "task-1",
        sourceLocale: "en",
        targetLocales: ["fr"],
        units: [
          {
            externalStringId: "1",
            key: "save",
            sourceText: "Save",
            fileId: "file-a",
            translations: [{ locale: "fr", text: "Enregistrer" }],
          },
          {
            externalStringId: "2",
            key: "greeting",
            sourceText: "Hello",
            fileId: "file-a",
            translations: [],
          },
          {
            externalStringId: "3",
            key: "save",
            sourceText: "Save",
            fileId: "file-b",
            translations: [],
          },
        ],
      },
    });

    const prefillWrite = writeFileToSandboxMock.mock.calls.find(
      ([, path]) => path === "/tmp/prefilled-by-locale.json",
    );
    expect(prefillWrite).toBeUndefined();
    expect(result.changedItems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "greeting", to: "Salut", fileId: "file-a" }),
        expect.objectContaining({ key: "save", to: "Sauver", fileId: "file-b" }),
      ]),
    );
    expect(
      result.changedItems.some((item) => item.fileId === "file-a" && item.key === "save"),
    ).toBe(false);
    expect(result.skippedExistingLocales).toBe(1);
  });

  it("continues the batch when one sandbox source download fails", async () => {
    downloadCrowdinSourceInSandboxMock.mockImplementation(
      async (input: { externalFileId: string }) => {
        if (input.externalFileId === "file-1") {
          throw new Error("download boom");
        }
        return { ok: true };
      },
    );

    const result = await translateProviderJobFiles({
      organizationId: "org_1",
      projectId: "project_1",
      providerKind: "crowdin",
      sourceFiles: [
        {
          id: "file-1",
          displayName: "a.json",
          sourcePath: "locales/a.json",
        },
        {
          id: "file-2",
          displayName: "b.json",
          sourcePath: "locales/b.json",
        },
      ],
      content: {
        externalJobId: "task-1",
        sourceLocale: "en",
        targetLocales: ["fr"],
        units: [
          {
            externalStringId: "1",
            key: "hello",
            sourceText: "Hello",
            fileId: "file-1",
            translations: [],
          },
          {
            externalStringId: "2",
            key: "bye",
            sourceText: "Goodbye",
            fileId: "file-2",
            translations: [],
          },
        ],
      },
    });

    expect(createTranslationSandboxMock).toHaveBeenCalledTimes(1);
    expect(disposeTranslationSandboxMock).toHaveBeenCalledTimes(1);
    expect(buildMultiFileMultiLocaleTempConfigMock).toHaveBeenCalledWith(
      [
        {
          from: "work_file-2_69453e62c1ee_b.json",
          to: "work_file-2_69453e62c1ee_b-{{target}}.json",
        },
      ],
      "en",
      ["fr"],
      null,
      expect.any(Object),
      null,
    );
    expect(result.warnings.some((warning) => warning.includes("Skipped file a.json"))).toBe(true);
    expect(result.changedItems).toEqual([expect.objectContaining({ key: "bye", to: "Au revoir" })]);
    expect(result.changedItems.some((item) => item.key === "hello")).toBe(false);
  });

  it("keeps what Lara translated, counts it, and proposes nothing for a failed string", async () => {
    vi.mocked(loadSandboxByokCredential).mockResolvedValueOnce({
      managed: true,
      provider: "lara",
      engineId: "lara",
    });
    // The CLI exits with an error when any string failed.
    runSandboxCommandMock.mockResolvedValueOnce({ exitCode: 1, output: "SECRET" });
    const [first, second] = ["work_file-1_c2bb3ccfff6a_a", "work_file-2_69453e62c1ee_b"];
    const fileEntries = (source: string, entry: object) => ({
      source: `${source}.json`,
      target: `${source}-fr.json`,
      locale: "fr",
      entries: [entry],
    });
    const readFile = readTranslatedFileMock.getMockImplementation()!;
    readTranslatedFileMock.mockImplementation(async (sandboxId: string, path: string) =>
      path.includes("hl-run-entries")
        ? Buffer.from(
            JSON.stringify({
              schemaVersion: 1,
              files: [
                fileEntries(first!, { key: "hello", status: "translated", value: "Bonjour" }),
                fileEntries(second!, {
                  key: "bye",
                  status: "failed",
                  error: { code: "validation_failed" },
                }),
              ],
            }),
          )
        : readFile(sandboxId, path),
    );

    const unit = (key: string, sourceText: string, fileId: string) => ({
      externalStringId: key,
      key,
      sourceText,
      fileId,
      translations: [],
    });
    const result = await translateProviderJobFiles({
      organizationId: "org_1",
      projectId: "project_1",
      providerKind: "crowdin",
      sourceFiles: [
        { id: "file-1", displayName: "a.json", sourcePath: "locales/a.json" },
        { id: "file-2", displayName: "b.json", sourcePath: "locales/b.json" },
      ],
      content: {
        externalJobId: "task-1",
        sourceLocale: "en",
        targetLocales: ["fr"],
        units: [unit("hello", "Hello", "file-1"), unit("bye", "Goodbye", "file-2")],
      },
    });

    expect(result.changedItems.map((item) => item.key)).toEqual(["hello"]);
    expect(result.laraCharacters).toEqual({ lara: { fr: 5 } });
    expect(result.tokenUsage).toBeNull();
    expect(result.warnings).toEqual([expect.stringMatching(/^1 string in b\.json \(fr\)/)]);
  });
});
