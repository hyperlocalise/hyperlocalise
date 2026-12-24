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

import { err, isOk, ok } from "@/lib/primitives/result/results";

const mocks = vi.hoisted(() => ({
  loadProjectTranslationsAsPrefilledEntries: vi.fn(),
  getLatestRepositorySourceFileVersion: vi.fn(),
  getStoredFileContent: vi.fn(),
}));

vi.mock("@/lib/projects/translations/project-translation-service", () => ({
  loadProjectTranslationsAsPrefilledEntries: (...args: unknown[]) =>
    mocks.loadProjectTranslationsAsPrefilledEntries(...args),
}));

vi.mock("@/lib/file-storage/records", () => ({
  getLatestRepositorySourceFileVersion: (...args: unknown[]) =>
    mocks.getLatestRepositorySourceFileVersion(...args),
  getStoredFileContent: (...args: unknown[]) => mocks.getStoredFileContent(...args),
}));

import { extractHtmlIngestEntriesInOrder } from "./html-ingest-entries";
import {
  htmlTranslationDownloadFailure,
  loadProjectHtmlTranslationDownload,
  projectHtmlTranslationDownloadPath,
} from "./html-translation-download";
import { segmentJoinKey, segmentJoinText } from "./segment-edits";

const INPUT = {
  organizationId: "org_1",
  projectId: "project_1",
  sourcePath: "emails/welcome.html",
  targetLocale: "zh-CN",
};

beforeEach(() => {
  vi.resetAllMocks();
});

describe("loadProjectHtmlTranslationDownload", () => {
  it("returns null for non-HTML paths", async () => {
    const result = await loadProjectHtmlTranslationDownload({
      ...INPUT,
      sourcePath: "messages/en.json",
    });
    expect(result).toEqual(ok(null));
    expect(mocks.loadProjectTranslationsAsPrefilledEntries).not.toHaveBeenCalled();
  });

  it("returns source HTML when the file has no ready translation keys", async () => {
    mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue({
      prefilled: {},
      loadedKeyCount: 0,
      translatedKeyCount: 0,
      editedSegmentSources: {},
    });
    mocks.getLatestRepositorySourceFileVersion.mockResolvedValue({ storedFileId: "stored_1" });
    mocks.getStoredFileContent.mockResolvedValue({
      content: Buffer.from("<td>&nbsp;</td><p>Welcome</p>", "utf-8"),
    });

    const result = await loadProjectHtmlTranslationDownload(INPUT);
    expect(isOk(result)).toBe(true);
    if (!isOk(result) || !result.value) {
      throw new Error("expected HTML download");
    }
    expect(result.value.content.toString("utf-8")).toBe("<td>&nbsp;</td><p>Welcome</p>");
    expect(result.value.translatedKeyCount).toBe(0);
  });

  it("composes translated HTML from ready entries", async () => {
    mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue({
      prefilled: { "html.p": "欢迎" },
      loadedKeyCount: 1,
      translatedKeyCount: 1,
      editedSegmentSources: {},
    });
    mocks.getLatestRepositorySourceFileVersion.mockResolvedValue({ storedFileId: "stored_1" });
    mocks.getStoredFileContent.mockResolvedValue({
      content: Buffer.from("<p>Welcome</p>", "utf-8"),
    });

    const result = await loadProjectHtmlTranslationDownload(INPUT);
    expect(isOk(result)).toBe(true);
    if (!isOk(result) || !result.value) {
      throw new Error("expected HTML download");
    }
    expect(result.value).toMatchObject({
      contentType: "text/html",
      extension: ".html",
      translatedKeyCount: 1,
    });
    expect(result.value.content.toString("utf-8")).toContain("欢迎");
    expect(result.value.content.toString("utf-8")).not.toContain("Welcome");
    expect(mocks.loadProjectTranslationsAsPrefilledEntries).toHaveBeenCalledWith(
      expect.objectContaining({ readyTranslationsOnly: true, targetLocale: "zh-CN" }),
    );
  });

  it("leaves omitted keys as the source has them", async () => {
    mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue({
      prefilled: { "html.p": "欢迎", "html.p[1]": "品牌" },
      loadedKeyCount: 2,
      translatedKeyCount: 2,
      editedSegmentSources: {},
    });
    mocks.getLatestRepositorySourceFileVersion.mockResolvedValue({ storedFileId: "stored_1" });
    mocks.getStoredFileContent.mockResolvedValue({
      content: Buffer.from("<p>Welcome</p><p>Brand</p>", "utf-8"),
    });

    const result = await loadProjectHtmlTranslationDownload({
      ...INPUT,
      omitKeys: new Set(["html.p[1]"]),
    });
    if (!isOk(result) || !result.value) {
      throw new Error("expected HTML download");
    }
    const html = result.value.content.toString("utf-8");
    expect(html).toContain("欢迎");
    expect(html).toContain("Brand");
    expect(html).not.toContain("品牌");
  });

  it("writes split and joined segments into their own paragraphs", async () => {
    const html = "<p>The quick brown fox</p><p>jumps.</p><p>First. Second.</p>";
    const [fox, jumps, sentences] = extractHtmlIngestEntriesInOrder(html).map(({ key }) => key);
    const joinKey = segmentJoinKey([fox!, jumps!]);
    mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue({
      prefilled: {
        [joinKey]: segmentJoinText(["Le vif renard", "saute."]),
        [`${sentences}#srx.0`]: "Un. ",
        [`${sentences}#srx.1`]: "Deux.",
      },
      loadedKeyCount: 3,
      translatedKeyCount: 3,
      editedSegmentSources: {
        [joinKey]: segmentJoinText(["The quick brown fox", "jumps."]),
        [`${sentences}#srx.0`]: "First. ",
        [`${sentences}#srx.1`]: "Second.",
      },
    });
    mocks.getLatestRepositorySourceFileVersion.mockResolvedValue({ storedFileId: "stored_1" });
    mocks.getStoredFileContent.mockResolvedValue({ content: Buffer.from(html, "utf-8") });

    const result = await loadProjectHtmlTranslationDownload(INPUT);
    if (!isOk(result) || !result.value) {
      throw new Error("expected HTML download");
    }
    expect(result.value.content.toString("utf-8")).toBe(
      "<p>Le vif renard</p><p>saute.</p><p>Un. Deux.</p>",
    );
  });

  it("keeps the .htm extension", async () => {
    mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue({
      prefilled: { "html.p": "欢迎" },
      loadedKeyCount: 1,
      translatedKeyCount: 1,
      editedSegmentSources: {},
    });
    mocks.getLatestRepositorySourceFileVersion.mockResolvedValue({ storedFileId: "stored_1" });
    mocks.getStoredFileContent.mockResolvedValue({
      content: Buffer.from("<p>Hello</p>", "utf-8"),
    });

    const result = await loadProjectHtmlTranslationDownload({
      ...INPUT,
      sourcePath: "emails/legacy.htm",
    });
    expect(isOk(result)).toBe(true);
    if (!isOk(result) || !result.value) {
      throw new Error("expected HTML download");
    }
    expect(result.value.extension).toBe(".htm");
  });

  it("respects excludedElements including self-closing img tags when rendering HTML", async () => {
    mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue({
      prefilled: { "html.p": "欢迎" },
      loadedKeyCount: 1,
      translatedKeyCount: 1,
      editedSegmentSources: {},
    });
    mocks.getLatestRepositorySourceFileVersion.mockResolvedValue({ storedFileId: "stored_1" });
    mocks.getStoredFileContent.mockResolvedValue({
      content: Buffer.from('<img src="badge.png" alt="App Store" /><p>Welcome</p>', "utf-8"),
    });

    const result = await loadProjectHtmlTranslationDownload({
      ...INPUT,
      excludedElements: ["img"],
    });
    expect(isOk(result)).toBe(true);
    if (!isOk(result) || !result.value) {
      throw new Error("expected HTML download");
    }
    expect(result.value.content.toString("utf-8")).toBe(
      '<img src="badge.png" alt="App Store" /><p>欢迎</p>',
    );
  });

  it("reports source_content_not_found when the source version is missing", async () => {
    mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue({
      prefilled: { "html.p": "欢迎" },
      loadedKeyCount: 1,
      translatedKeyCount: 1,
      editedSegmentSources: {},
    });
    mocks.getLatestRepositorySourceFileVersion.mockResolvedValue(null);

    const result = await loadProjectHtmlTranslationDownload(INPUT);
    expect(result).toEqual(err({ code: "source_content_not_found" }));
  });
});

describe("projectHtmlTranslationDownloadPath", () => {
  it("builds the translations download URL", () => {
    expect(
      projectHtmlTranslationDownloadPath({
        organizationSlug: "acme",
        projectId: "project_1",
        sourcePath: "emails/welcome.html",
        targetLocale: "zh-CN",
      }),
    ).toBe(
      "/api/orgs/acme/projects/project_1/files/translations/download?sourcePath=emails%2Fwelcome.html&locale=zh-CN&preview=true",
    );
  });

  it("keeps a version branch other than main, so the preview shows that branch's file", () => {
    const base = {
      organizationSlug: "acme",
      projectId: "project_1",
      sourcePath: "guide.md",
      targetLocale: "fr-FR",
    };
    expect(projectHtmlTranslationDownloadPath({ ...base, branchName: "main" })).toBe(
      projectHtmlTranslationDownloadPath(base),
    );
    expect(projectHtmlTranslationDownloadPath({ ...base, branchName: "release/2.0" })).toBe(
      "/api/orgs/acme/projects/project_1/files/translations/download?sourcePath=guide.md&locale=fr-FR&branch=release%2F2.0&preview=true",
    );
  });
});

describe("htmlTranslationDownloadFailure", () => {
  it("reports the html export failure", () => {
    expect(htmlTranslationDownloadFailure()).toEqual({
      code: "html_export_failed",
      message: "Could not write translations into the HTML file.",
    });
  });
});
