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

import type { ProjectTranslationService } from "@/lib/projects/translations/project-translation-service";

import { legacyHtmlSegmentKey } from "@/lib/projects/files/html-ingest-entries";

import { NativeContentEditorCommentService } from "./native-content-editor-comment-service";
import {
  fileBackedCatSegmentIds,
  isFileBackedCatSegmentId,
  NativeContentEditorService,
} from "./native-content-editor-service";

const getLatestRepositorySourceFileVersion = vi.fn();
const getStoredFileContent = vi.fn();
const getImageVariant = vi.fn();
const getVideoVariant = vi.fn();
const requeueKeylessOfficeSourceIngest = vi.fn();

vi.mock("@/lib/projects/files/office-legacy-reingest", () => ({
  requeueKeylessOfficeSourceIngest: (...args: unknown[]) =>
    requeueKeylessOfficeSourceIngest(...args),
}));

vi.mock("@/lib/file-storage/records", () => ({
  getLatestRepositorySourceFileVersion: (...args: unknown[]) =>
    getLatestRepositorySourceFileVersion(...args),
  getStoredFileContent: (...args: unknown[]) => getStoredFileContent(...args),
}));

vi.mock("@/lib/projects/files/image-variant-service", () => ({
  getImageVariant: (...args: unknown[]) => getImageVariant(...args),
  projectImageAssetPath: (input: { organizationSlug: string; projectId: string; fileId: string }) =>
    `/api/orgs/${input.organizationSlug}/projects/${input.projectId}/assets/${input.fileId}`,
}));

vi.mock("@/lib/projects/files/video-variant-service", () => ({
  getVideoVariant: (...args: unknown[]) => getVideoVariant(...args),
  projectVideoAssetPath: (input: { organizationSlug: string; projectId: string; fileId: string }) =>
    `/api/orgs/${input.organizationSlug}/projects/${input.projectId}/assets/${input.fileId}`,
}));

describe("fileBackedCatSegmentIds", () => {
  it("includes the source file id and legacy path aliases", () => {
    expect(fileBackedCatSegmentIds("file_1", "assets/hero.png")).toEqual([
      "file_1",
      "binary:assets/hero.png",
      "image:assets/hero.png",
      "video:assets/hero.png",
    ]);
  });

  it("omits a missing source file id", () => {
    expect(fileBackedCatSegmentIds(null, "assets/hero.png")).toEqual([
      "binary:assets/hero.png",
      "image:assets/hero.png",
      "video:assets/hero.png",
    ]);
  });

  it("recognizes file-backed CAT ids", () => {
    expect(isFileBackedCatSegmentId("file_1", "file_1", "docs/intro.md")).toBe(true);
    expect(isFileBackedCatSegmentId("binary:docs/intro.md", "file_1", "docs/intro.md")).toBe(true);
    expect(isFileBackedCatSegmentId("key-uuid", "file_1", "docs/intro.md")).toBe(false);
  });
});

describe("NativeContentEditorService.getCatFile", () => {
  const getRepositorySourceFileByPath = vi.fn();
  const listKeysForFile = vi.fn();
  const countKeysForFile = vi.fn();
  const getTranslationsByKeyIds = vi.fn();
  const setKeysHidden = vi.fn();
  const setKeyMaxLength = vi.fn();
  let service: NativeContentEditorService;

  beforeEach(() => {
    vi.clearAllMocks();
    getRepositorySourceFileByPath.mockResolvedValue({ id: "file_1" });
    getTranslationsByKeyIds.mockResolvedValue([]);
    getLatestRepositorySourceFileVersion.mockResolvedValue(null);
    getStoredFileContent.mockReset();
    getImageVariant.mockResolvedValue(null);
    getVideoVariant.mockResolvedValue(null);
    requeueKeylessOfficeSourceIngest.mockResolvedValue(false);
    countKeysForFile.mockImplementation(async (input) => {
      if (input.queueFilter === "reviewed") {
        return 45;
      }
      if (input.queueFilter === "untranslated") {
        return 30;
      }
      if (input.queueFilter === "needs_review") {
        return 40;
      }
      if (input.queueFilter === "has_issues") {
        return 5;
      }
      return 120;
    });

    const translations = {
      getRepositorySourceFileByPath,
      listKeysForFile,
      countKeysForFile,
      getTranslationsByKeyIds,
      setKeysHidden,
      setKeyMaxLength,
    } as unknown as ProjectTranslationService;

    service = new NativeContentEditorService(
      undefined as never,
      translations,
      {} as NativeContentEditorCommentService,
    );
  });

  it("returns null when the source file is missing", async () => {
    getRepositorySourceFileByPath.mockResolvedValue(null);

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(result).toBeNull();
  });

  it("loads a paginated page with search and pagination metadata", async () => {
    listKeysForFile.mockResolvedValue([
      {
        id: "key_51",
        key: "hero.title",
        sourceText: "Welcome",
        context: null,
        type: "text",
        maxLength: null,
        metadata: {},
      },
    ]);

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
      pagination: {
        offset: 50,
        limit: 25,
        search: "hero",
        paginated: true,
      },
    });

    expect(listKeysForFile).toHaveBeenCalledWith(
      expect.objectContaining({
        offset: 50,
        limit: 25,
        search: "hero",
        targetLocale: "fr",
      }),
    );
    expect(countKeysForFile).toHaveBeenCalledWith(
      expect.objectContaining({ search: "hero", targetLocale: "fr" }),
    );
    expect(result?.pagination).toMatchObject({
      offset: 50,
      limit: 25,
      returnedCount: 1,
      totalCount: 120,
      hasMore: true,
    });
    expect(result?.segments[0]).toMatchObject({
      externalStringId: "key_51",
      key: "hero.title",
      sourceText: "Welcome",
    });
    expect(result?.segments[0]).not.toHaveProperty("target");
    expect(getTranslationsByKeyIds).not.toHaveBeenCalled();
    expect(result?.segments[0]?.maxLength).toBeUndefined();
  });

  it("forwards untranslated-first sort to the key listing query", async () => {
    listKeysForFile.mockResolvedValue([]);

    await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
      pagination: {
        offset: 0,
        limit: 50,
        paginated: true,
        queueSort: "untranslated_first",
      },
    });

    expect(listKeysForFile).toHaveBeenCalledWith(
      expect.objectContaining({
        queueSort: "untranslated_first",
        targetLocale: "fr",
      }),
    );
    expect(countKeysForFile).toHaveBeenCalledWith(
      expect.objectContaining({
        targetLocale: "fr",
      }),
    );
    expect(countKeysForFile.mock.calls[0]?.[0]).not.toHaveProperty("queueSort");
  });

  it("includes maxLength on segments when the translation key has one", async () => {
    listKeysForFile.mockResolvedValue([
      {
        id: "key_1",
        key: "hero.cta",
        sourceText: "Get started",
        context: null,
        type: "text",
        maxLength: 24,
        metadata: {},
      },
    ]);

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(result?.segments[0]?.maxLength).toBe(24);
  });

  it("omits maxLength when the translation key has a non-positive value", async () => {
    listKeysForFile.mockResolvedValue([
      {
        id: "key_1",
        key: "hero.cta",
        sourceText: "Get started",
        context: null,
        type: "text",
        maxLength: 0,
        metadata: {},
      },
    ]);

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(result?.segments[0]?.maxLength).toBeUndefined();
  });

  it("maps isHidden onto CAT segments when the translation key is hidden", async () => {
    listKeysForFile.mockResolvedValue([
      {
        id: "key_hidden",
        key: "debug.id",
        sourceText: "Internal id",
        context: null,
        type: "text",
        maxLength: null,
        metadata: {},
        isHidden: true,
      },
      {
        id: "key_visible",
        key: "hero.title",
        sourceText: "Welcome",
        context: null,
        type: "text",
        maxLength: null,
        metadata: {},
        isHidden: false,
      },
    ]);

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(result?.segments[0]).toMatchObject({
      externalStringId: "key_hidden",
      isHidden: true,
    });
    expect(result?.segments[1]).not.toHaveProperty("isHidden");
  });

  it("returns a synthetic image_file segment for png sources", async () => {
    getLatestRepositorySourceFileVersion.mockResolvedValue({
      storedFileId: "stored_source_1",
    });
    getImageVariant.mockResolvedValue({
      id: "variant_1",
      storedFileId: "stored_target_1",
      status: "needs_review",
    });

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "assets/hero.png",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(listKeysForFile).not.toHaveBeenCalled();
    expect(result?.segments).toHaveLength(1);
    expect(result?.segments[0]).toMatchObject({
      externalStringId: "file_1",
      key: "assets/hero.png",
      sourceText: "assets/hero.png",
      contentKind: "image_file",
      sourceAssetUrl: "/api/orgs/acme/projects/project_1/assets/stored_source_1",
      targetAssetUrl: "/api/orgs/acme/projects/project_1/assets/stored_target_1",
      imageVariantId: "variant_1",
    });
  });

  it("applies advanced string-type filters to image files", async () => {
    getLatestRepositorySourceFileVersion.mockResolvedValue({
      storedFileId: "stored_source_1",
    });
    getImageVariant.mockResolvedValue({
      id: "variant_1",
      storedFileId: "stored_target_1",
      status: "needs_review",
    });
    const pagination = {
      offset: 0,
      limit: 50,
      queueFilter: "all" as const,
      queueSort: "file_order" as const,
      paginated: true,
    };

    const plain = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "assets/hero.png",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
      pagination: { ...pagination, advancedFilter: { stringType: "plain" } },
    });
    const asset = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "assets/hero.png",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
      pagination: { ...pagination, advancedFilter: { stringType: "asset" } },
    });

    expect(plain?.segments).toHaveLength(0);
    expect(asset?.segments).toHaveLength(1);
    expect(asset?.segments[0]?.contentKind).toBe("image_file");
  });

  it("returns a synthetic video_file segment for mp4 sources", async () => {
    getLatestRepositorySourceFileVersion.mockResolvedValue({
      storedFileId: "stored_source_video",
    });
    getVideoVariant.mockResolvedValue({
      id: "variant_video",
      storedFileId: "stored_target_video",
      status: "needs_review",
    });

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "assets/hero.mp4",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(listKeysForFile).not.toHaveBeenCalled();
    expect(getImageVariant).not.toHaveBeenCalled();
    expect(result?.segments).toHaveLength(1);
    expect(result?.segments[0]).toMatchObject({
      externalStringId: "file_1",
      key: "assets/hero.mp4",
      sourceText: "assets/hero.mp4",
      contentKind: "video_file",
      sourceAssetUrl: "/api/orgs/acme/projects/project_1/assets/stored_source_video",
      targetAssetUrl: "/api/orgs/acme/projects/project_1/assets/stored_target_video",
      imageVariantId: "variant_video",
    });
  });

  it("returns a synthetic office_file segment for keyless docx sources", async () => {
    listKeysForFile.mockResolvedValue([]);
    getLatestRepositorySourceFileVersion.mockResolvedValue({
      storedFileId: "stored_source_docx",
    });
    getImageVariant.mockResolvedValue({
      id: "variant_docx",
      storedFileId: "stored_target_docx",
      status: "draft",
    });

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "docs/brief.docx",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(listKeysForFile).toHaveBeenCalledTimes(1);
    expect(requeueKeylessOfficeSourceIngest).toHaveBeenCalledWith({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "docs/brief.docx",
    });
    expect(result?.segments).toHaveLength(1);
    expect(result?.segments[0]).toMatchObject({
      externalStringId: "file_1",
      key: "docs/brief.docx",
      sourceText: "docs/brief.docx",
      contentKind: "office_file",
      sourceAssetUrl: "/api/orgs/acme/projects/project_1/assets/stored_source_docx",
      targetAssetUrl: "/api/orgs/acme/projects/project_1/assets/stored_target_docx",
      imageVariantId: "variant_docx",
    });
  });

  it("returns Excel workbook keys plus a File view of the generated workbook", async () => {
    listKeysForFile.mockResolvedValue([
      {
        id: "key_xlsx",
        key: "home.title",
        sourceText: "Home",
        context: "Navigation label",
        type: "string",
        maxLength: 20,
        metadata: null,
      },
    ]);
    getLatestRepositorySourceFileVersion.mockResolvedValue({
      storedFileId: "stored_source_xlsx",
    });

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "sheets/strings v2.xlsx",
      targetLocale: "fr-FR",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(listKeysForFile).toHaveBeenCalledWith(
      expect.objectContaining({ repositorySourceFileId: "file_1", limit: 1 }),
    );
    expect(result?.segments).toHaveLength(1);
    expect(result?.segments[0]).toMatchObject({
      externalStringId: "key_xlsx",
      key: "home.title",
      sourceText: "Home",
      context: "Navigation label",
      maxLength: 20,
    });
    expect(result?.segments[0]?.contentKind).toBeUndefined();
    expect(result?.documentView).toEqual({
      externalStringId: "file_1",
      sourceAssetUrl: "/api/orgs/acme/projects/project_1/assets/stored_source_xlsx",
      targetAssetUrl:
        "/api/orgs/acme/projects/project_1/files/translations/download?sourcePath=sheets%2Fstrings+v2.xlsx&locale=fr-FR&preview=true",
      imageVariantId: null,
    });
    expect(getImageVariant).not.toHaveBeenCalled();
  });

  it("returns PDF block keys plus a document view for generated downloads", async () => {
    listKeysForFile.mockResolvedValue([
      {
        id: "key_pdf",
        key: "page-1#1",
        sourceText: "Annual report",
        context: "Page 1, block 1",
        type: "string",
        maxLength: null,
        metadata: null,
      },
    ]);
    getLatestRepositorySourceFileVersion.mockResolvedValue({
      storedFileId: "stored_source_pdf",
    });

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "docs/handbook.pdf",
      targetLocale: "fr-FR",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(result?.segments).toHaveLength(1);
    expect(result?.segments[0]).toMatchObject({
      externalStringId: "key_pdf",
      key: "page-1#1",
      sourceText: "Annual report",
    });
    expect(result?.documentView).toEqual({
      externalStringId: "file_1",
      sourceAssetUrl: "/api/orgs/acme/projects/project_1/assets/stored_source_pdf",
      targetAssetUrl:
        "/api/orgs/acme/projects/project_1/files/translations/download?sourcePath=docs%2Fhandbook.pdf&locale=fr-FR&preview=true",
      imageVariantId: null,
    });
    expect(getImageVariant).not.toHaveBeenCalled();
  });

  it("keeps the Office File view for Excel uploads with no keys", async () => {
    listKeysForFile.mockResolvedValue([]);
    getLatestRepositorySourceFileVersion.mockResolvedValue({
      storedFileId: "stored_source_xlsx",
    });
    getImageVariant.mockResolvedValue({
      id: "variant_xlsx",
      storedFileId: "stored_target_xlsx",
      status: "draft",
    });

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "sheets/rates.xlsx",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(listKeysForFile).toHaveBeenCalledTimes(1);
    expect(result?.documentView).toBeUndefined();
    expect(result?.segments).toEqual([
      expect.objectContaining({
        externalStringId: "file_1",
        key: "sheets/rates.xlsx",
        contentKind: "office_file",
        targetAssetUrl: "/api/orgs/acme/projects/project_1/assets/stored_target_xlsx",
        imageVariantId: "variant_xlsx",
      }),
    ]);
  });

  it("keeps the Office File view when requeueing a keyless .xls workbook fails", async () => {
    listKeysForFile.mockResolvedValue([]);
    requeueKeylessOfficeSourceIngest.mockRejectedValue(new Error("workflow unavailable"));

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "sheets/rates.xls",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(requeueKeylessOfficeSourceIngest).toHaveBeenCalledTimes(1);
    expect(result?.segments[0]?.contentKind).toBe("office_file");
  });

  it("returns ingested plain text keys plus a document view overlay", async () => {
    listKeysForFile.mockResolvedValue([
      {
        id: "key_txt",
        key: "txt.0001",
        sourceText: "Intro paragraph",
        context: null,
        type: "string",
        maxLength: null,
        metadata: null,
      },
    ]);
    getLatestRepositorySourceFileVersion.mockResolvedValue({
      storedFileId: "stored_source_txt",
    });
    getImageVariant.mockResolvedValue({
      id: "variant_txt",
      storedFileId: "stored_target_txt",
      status: "needs_review",
    });

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "docs/notes.txt",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(listKeysForFile).toHaveBeenCalled();
    expect(result?.segments).toHaveLength(1);
    expect(result?.segments[0]).toMatchObject({
      externalStringId: "key_txt",
      key: "txt.0001",
      sourceText: "Intro paragraph",
    });
    expect(result?.documentView).toEqual({
      externalStringId: "file_1",
      sourceAssetUrl: "/api/orgs/acme/projects/project_1/assets/stored_source_txt",
      targetAssetUrl:
        "/api/orgs/acme/projects/project_1/files/translations/download?sourcePath=docs%2Fnotes.txt&locale=fr&preview=true",
      imageVariantId: "variant_txt",
    });
  });

  it("returns ingested markdown keys plus a document view overlay", async () => {
    listKeysForFile.mockResolvedValue([
      {
        id: "key_md",
        key: "md.Heading[0]",
        sourceText: "Intro",
        context: null,
        type: "string",
        maxLength: null,
        metadata: null,
      },
    ]);
    getLatestRepositorySourceFileVersion.mockResolvedValue({
      storedFileId: "stored_source_md",
    });
    getImageVariant.mockResolvedValue({
      id: "variant_md",
      storedFileId: "stored_target_md",
      status: "needs_review",
    });

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "docs/intro.md",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(listKeysForFile).toHaveBeenCalled();
    expect(result?.segments).toHaveLength(1);
    expect(result?.segments[0]).toMatchObject({
      externalStringId: "key_md",
      key: "md.Heading[0]",
      sourceText: "Intro",
    });
    expect(result?.documentView).toEqual({
      externalStringId: "file_1",
      sourceAssetUrl: "/api/orgs/acme/projects/project_1/assets/stored_source_md",
      // The preview shows the download, which writes translated strings into the document.
      targetAssetUrl:
        "/api/orgs/acme/projects/project_1/files/translations/download?sourcePath=docs%2Fintro.md&locale=fr&preview=true",
      imageVariantId: "variant_md",
    });
  });

  it("returns a synthetic document segment when markdown has no ingested keys", async () => {
    listKeysForFile.mockResolvedValue([]);
    getLatestRepositorySourceFileVersion.mockResolvedValue({
      storedFileId: "stored_source_md",
    });
    getImageVariant.mockResolvedValue({
      id: "variant_md",
      storedFileId: "stored_target_md",
      status: "needs_review",
    });

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "docs/intro.md",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(listKeysForFile).toHaveBeenCalled();
    expect(result?.segments).toHaveLength(1);
    expect(result?.segments[0]).toMatchObject({
      externalStringId: "file_1",
      key: "docs/intro.md",
      sourceText: "docs/intro.md",
      contentKind: "document",
      sourceAssetUrl: "/api/orgs/acme/projects/project_1/assets/stored_source_md",
      targetAssetUrl: "/api/orgs/acme/projects/project_1/assets/stored_target_md",
      imageVariantId: "variant_md",
    });
    expect(result?.documentView).toBeUndefined();
  });

  it("returns ingested HTML keys plus a document view overlay", async () => {
    listKeysForFile.mockResolvedValue([
      {
        id: "key_html",
        key: "html.p[0]",
        sourceText: "Hello",
        context: null,
        type: "string",
        maxLength: null,
        metadata: null,
      },
    ]);
    getLatestRepositorySourceFileVersion.mockResolvedValue({
      storedFileId: "stored_source_html",
    });
    getImageVariant.mockResolvedValue({
      id: "variant_html",
      storedFileId: "stored_target_html",
      status: "needs_review",
    });

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "pages/formatting-test.html",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(listKeysForFile).toHaveBeenCalled();
    expect(result?.segments).toHaveLength(1);
    expect(result?.segments[0]).toMatchObject({
      externalStringId: "key_html",
      key: "html.p[0]",
      sourceText: "Hello",
    });
    expect(result?.documentView).toEqual({
      externalStringId: "file_1",
      sourceAssetUrl: "/api/orgs/acme/projects/project_1/assets/stored_source_html",
      targetAssetUrl:
        "/api/orgs/acme/projects/project_1/files/translations/download?sourcePath=pages%2Fformatting-test.html&locale=fr&preview=true",
      imageVariantId: null,
    });
  });

  it("returns a synthetic document segment and ingest state when HTML has no keys", async () => {
    listKeysForFile.mockResolvedValue([]);
    getLatestRepositorySourceFileVersion.mockResolvedValue({
      storedFileId: "stored_source_html",
      ingestState: "failed",
      ingestError: "sandbox install failed",
    });

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "pages/formatting-test.html",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(result?.segments).toHaveLength(1);
    expect(result?.segments[0]).toMatchObject({
      externalStringId: "file_1",
      key: "pages/formatting-test.html",
      sourceText: "pages/formatting-test.html",
      contentKind: "document",
      sourceAssetUrl: "/api/orgs/acme/projects/project_1/assets/stored_source_html",
    });
    expect(result?.documentView).toBeUndefined();
    expect(result?.ingestState).toBe("failed");
    expect(result?.ingestError).toBe("sandbox install failed");
  });

  it("rewrites hashed HTML CAT keys from stored source bytes", async () => {
    const html = "<html><body><h1>Welcome</h1><p>Hello world.</p></body></html>";
    const hashedTitle = legacyHtmlSegmentKey("Welcome", new Map());
    listKeysForFile.mockResolvedValue([
      {
        id: "key_html",
        key: hashedTitle,
        sourceText: "Welcome",
        context: null,
        type: "string",
        maxLength: null,
        metadata: null,
      },
    ]);
    getLatestRepositorySourceFileVersion.mockResolvedValue({
      storedFileId: "stored_source_html",
    });
    getStoredFileContent.mockResolvedValue({
      content: { toString: () => html },
    });

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "pages/home.html",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(getStoredFileContent).toHaveBeenCalledWith({
      fileId: "stored_source_html",
      organizationId: "org_1",
      projectId: "project_1",
    });
    expect(result?.segments[0]).toMatchObject({
      externalStringId: "key_html",
      key: "html.body.h1",
      sourceText: "Welcome",
    });
  });

  it("keeps hashed HTML CAT keys when stored source cannot be loaded", async () => {
    const hashedTitle = legacyHtmlSegmentKey("Welcome", new Map());
    listKeysForFile.mockResolvedValue([
      {
        id: "key_html",
        key: hashedTitle,
        sourceText: "Welcome",
        context: null,
        type: "string",
        maxLength: null,
        metadata: null,
      },
    ]);
    getLatestRepositorySourceFileVersion.mockResolvedValue({
      storedFileId: "stored_source_html",
    });
    getStoredFileContent.mockRejectedValue(new Error("object store unavailable"));

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "pages/home.html",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(result?.segments[0]).toMatchObject({
      key: hashedTitle,
      sourceText: "Welcome",
    });
  });

  it("returns pending ingest state on the HTML document fallback", async () => {
    listKeysForFile.mockResolvedValue([]);
    getLatestRepositorySourceFileVersion.mockResolvedValue({
      storedFileId: "stored_source_html",
      ingestState: "pending",
      ingestError: null,
    });

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "pages/formatting-test.html",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(result?.segments).toHaveLength(1);
    expect(result?.segments[0]?.contentKind).toBe("document");
    expect(result?.ingestState).toBe("pending");
    expect(result?.ingestError).toBeUndefined();
  });

  it("marks image URL keys with contentKind and looksLikeImageUrl", async () => {
    listKeysForFile.mockResolvedValue([
      {
        id: "key_img",
        key: "banner.url",
        sourceText: "https://cdn.example.com/banner.png",
        context: null,
        type: "text",
        maxLength: null,
        metadata: { contentKind: "image_url" },
      },
    ]);

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(result?.segments[0]).toMatchObject({
      contentKind: "image_url",
      sourceAssetUrl: "https://cdn.example.com/banner.png",
      looksLikeImageUrl: true,
    });
  });

  it("marks video URL keys with contentKind and looksLikeVideoUrl", async () => {
    listKeysForFile.mockResolvedValue([
      {
        id: "key_video",
        key: "banner.video",
        sourceText: "https://cdn.example.com/banner.mp4",
        context: null,
        type: "text",
        maxLength: null,
        metadata: { contentKind: "video_url" },
      },
    ]);

    const result = await service.getCatFile({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
      targetLocale: "fr",
      canEditTranslations: true,
      organizationSlug: "acme",
    });

    expect(result?.segments[0]).toMatchObject({
      contentKind: "video_url",
      sourceAssetUrl: "https://cdn.example.com/banner.mp4",
      looksLikeVideoUrl: true,
    });
  });

  it("scopes hidden updates to the source file when sourcePath is provided", async () => {
    setKeysHidden.mockResolvedValue({ updatedCount: 1 });

    await service.setKeysHidden({
      organizationId: "org_1",
      projectId: "project_1",
      translationKeyIds: ["key_1", "key_2"],
      isHidden: true,
      sourcePath: "locales/en.json",
      actorUserId: "user_1",
    });

    expect(getRepositorySourceFileByPath).toHaveBeenCalledWith({
      organizationId: "org_1",
      projectId: "project_1",
      sourcePath: "locales/en.json",
    });
    expect(setKeysHidden).toHaveBeenCalledWith({
      organizationId: "org_1",
      projectId: "project_1",
      translationKeyIds: ["key_1", "key_2"],
      isHidden: true,
      repositorySourceFileId: "file_1",
      actor: { actorKind: "user", actorUserId: "user_1" },
    });
  });

  it("does not update hidden state when the source file is missing", async () => {
    getRepositorySourceFileByPath.mockResolvedValueOnce(null);

    await expect(
      service.setKeysHidden({
        organizationId: "org_1",
        projectId: "project_1",
        translationKeyIds: ["key_1"],
        isHidden: true,
        sourcePath: "locales/missing.json",
        actorUserId: "user_1",
      }),
    ).resolves.toEqual({ updatedCount: 0 });

    expect(setKeysHidden).not.toHaveBeenCalled();
  });
});

describe("NativeContentEditorService.setKeyMaxLength", () => {
  const getRepositorySourceFileByPath = vi.fn();
  const setKeyMaxLength = vi.fn();
  let service: NativeContentEditorService;

  beforeEach(() => {
    vi.clearAllMocks();
    getRepositorySourceFileByPath.mockResolvedValue({ id: "file_1" });
    setKeyMaxLength.mockResolvedValue({ updated: true, maxLength: 42 });

    const translations = {
      getRepositorySourceFileByPath,
      setKeyMaxLength,
    } as unknown as ProjectTranslationService;

    service = new NativeContentEditorService(
      undefined as never,
      translations,
      {} as NativeContentEditorCommentService,
    );
  });

  it("scopes max length updates to the source file when sourcePath is provided", async () => {
    await service.setKeyMaxLength({
      organizationId: "org_1",
      projectId: "project_1",
      translationKeyId: "key_1",
      maxLength: 42,
      sourcePath: "locales/en.json",
      actorUserId: "user_1",
    });

    expect(setKeyMaxLength).toHaveBeenCalledWith({
      organizationId: "org_1",
      projectId: "project_1",
      translationKeyId: "key_1",
      maxLength: 42,
      repositorySourceFileId: "file_1",
      actor: { actorKind: "user", actorUserId: "user_1" },
    });
  });

  it("does not update max length when the source file is missing", async () => {
    getRepositorySourceFileByPath.mockResolvedValueOnce(null);

    await expect(
      service.setKeyMaxLength({
        organizationId: "org_1",
        projectId: "project_1",
        translationKeyId: "key_1",
        maxLength: 42,
        sourcePath: "locales/missing.json",
        actorUserId: "user_1",
      }),
    ).resolves.toEqual({ updated: false, maxLength: null });

    expect(setKeyMaxLength).not.toHaveBeenCalled();
  });
});

describe("NativeContentEditorService.getSegmentTarget", () => {
  const getRepositorySourceFileByPath = vi.fn();
  const getTranslationsByKeyIds = vi.fn();
  const selectLimit = vi.fn();
  let service: NativeContentEditorService;

  const segmentInput = {
    organizationId: "org_1",
    projectId: "project_1",
    targetLocale: "fr",
    organizationSlug: "acme",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    getRepositorySourceFileByPath.mockResolvedValue({ id: "file_1" });
    getTranslationsByKeyIds.mockResolvedValue([]);
    getImageVariant.mockResolvedValue(null);
    getVideoVariant.mockResolvedValue(null);
    selectLimit.mockResolvedValue([]);

    const translations = {
      getRepositorySourceFileByPath,
      getTranslationsByKeyIds,
    } as unknown as ProjectTranslationService;
    const database = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: selectLimit,
          })),
        })),
      })),
    };

    service = new NativeContentEditorService(
      database as never,
      translations,
      {} as NativeContentEditorCommentService,
    );
  });

  it("returns not_found when a whole-file source path has no repository file", async () => {
    getRepositorySourceFileByPath.mockResolvedValue(null);

    await expect(
      service.getSegmentTarget({
        ...segmentInput,
        sourcePath: "docs/intro.md",
        externalStringId: "file_1",
      }),
    ).resolves.toBe("not_found");
  });

  it("loads a markdown document variant when the CAT id is the source file", async () => {
    getImageVariant.mockResolvedValue({
      id: "variant_1",
      storedFileId: "file_fr",
      status: "approved",
    });

    await expect(
      service.getSegmentTarget({
        ...segmentInput,
        sourcePath: "docs/intro.md",
        externalStringId: "file_1",
      }),
    ).resolves.toEqual({
      text: "/api/orgs/acme/projects/project_1/assets/file_fr",
      externalTranslationId: "variant_1",
      isApproved: true,
      contentKind: "document",
      targetAssetUrl: "/api/orgs/acme/projects/project_1/assets/file_fr",
      imageVariantId: "variant_1",
      status: "approved",
    });
    expect(getTranslationsByKeyIds).not.toHaveBeenCalled();
  });

  it("loads an image file variant for binary CAT ids", async () => {
    await expect(
      service.getSegmentTarget({
        ...segmentInput,
        sourcePath: "assets/hero.png",
        externalStringId: "binary:assets/hero.png",
      }),
    ).resolves.toEqual({
      text: "",
      externalTranslationId: null,
      isApproved: false,
      contentKind: "image_file",
      targetAssetUrl: null,
      imageVariantId: null,
      status: "draft",
    });
  });

  it("rejects a key UUID on a non-document whole file", async () => {
    await expect(
      service.getSegmentTarget({
        ...segmentInput,
        sourcePath: "assets/hero.png",
        externalStringId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      }),
    ).resolves.toBe("not_found");
    expect(getTranslationsByKeyIds).not.toHaveBeenCalled();
  });

  it("resolves an Excel workbook segment key instead of the whole-file variant", async () => {
    selectLimit.mockResolvedValue([{ id: "key-uuid", metadata: null }]);
    getTranslationsByKeyIds.mockResolvedValue([
      { id: "translation_1", text: "Accueil", status: "approved" },
    ]);

    await expect(
      service.getSegmentTarget({
        ...segmentInput,
        sourcePath: "sheets/strings.xlsx",
        externalStringId: "key-uuid",
      }),
    ).resolves.toEqual({
      text: "Accueil",
      externalTranslationId: "translation_1",
      isApproved: true,
      status: "approved",
    });
    expect(getImageVariant).not.toHaveBeenCalled();
  });

  it("rejects a key UUID on a legacy .xls workbook", async () => {
    await expect(
      service.getSegmentTarget({
        ...segmentInput,
        sourcePath: "sheets/strings.xls",
        externalStringId: "key-uuid",
      }),
    ).resolves.toBe("not_found");
    expect(getTranslationsByKeyIds).not.toHaveBeenCalled();
  });

  it("resolves a markdown segment key instead of the whole-file variant", async () => {
    selectLimit.mockResolvedValue([{ id: "key-uuid", metadata: {} }]);
    getTranslationsByKeyIds.mockResolvedValue([
      {
        id: "translation_1",
        text: "Bienvenue",
        status: "needs_review",
      },
    ]);

    await expect(
      service.getSegmentTarget({
        ...segmentInput,
        sourcePath: "docs/intro.md",
        externalStringId: "key-uuid",
      }),
    ).resolves.toEqual({
      text: "Bienvenue",
      externalTranslationId: "translation_1",
      isApproved: false,
      status: "needs_review",
    });
    expect(getImageVariant).not.toHaveBeenCalled();
    expect(getTranslationsByKeyIds).toHaveBeenCalledWith({
      organizationId: "org_1",
      projectId: "project_1",
      translationKeyIds: ["key-uuid"],
      targetLocale: "fr",
    });
  });
});
