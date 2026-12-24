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

const mocks = vi.hoisted(() => ({
  loadProjectDeliveryRequirement: vi.fn(),
  getRepositorySourceFileByPath: vi.fn(),
  listKeysForFile: vi.fn(),
  loadAsPrefilledEntries: vi.fn(),
  getAccessibleSanityProject: vi.fn(),
  findCollectedSanitySourcePath: vi.fn(),
}));

vi.mock("./localize-document", () => ({
  getAccessibleSanityProject: mocks.getAccessibleSanityProject,
  findCollectedSanitySourcePath: mocks.findCollectedSanitySourcePath,
}));

vi.mock("@/lib/projects/delivery/delivery-requirement", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/projects/delivery/delivery-requirement")>()),
  loadProjectDeliveryRequirement: (...args: unknown[]) =>
    mocks.loadProjectDeliveryRequirement(...args),
}));

vi.mock("@/lib/projects/translations/project-translation-service", () => ({
  ProjectTranslationService: class {
    getRepositorySourceFileByPath = mocks.getRepositorySourceFileByPath;
    listKeysForFile = mocks.listKeysForFile;
    loadAsPrefilledEntries = mocks.loadAsPrefilledEntries;
  },
}));

import { buildSanityPluginWritePlan } from "./build-write-plan";

const auth = {
  organization: { localOrganizationId: "org_1" },
} as never;

describe("buildSanityPluginWritePlan", () => {
  beforeEach(() => {
    mocks.getRepositorySourceFileByPath.mockReset();
    mocks.listKeysForFile.mockReset();
    mocks.loadAsPrefilledEntries.mockReset();
    mocks.loadProjectDeliveryRequirement.mockReset().mockResolvedValue("any");
    mocks.getAccessibleSanityProject.mockReset().mockResolvedValue({ id: "proj_1" });
    mocks.findCollectedSanitySourcePath.mockReset().mockResolvedValue(null);
  });

  it("includes unapproved translations and does not list them as missing", async () => {
    mocks.getRepositorySourceFileByPath.mockResolvedValue({ id: "file_1" });
    mocks.listKeysForFile.mockResolvedValue([
      { key: "sanity.k.title", sourceText: "Hello" },
      { key: "sanity.k.body", sourceText: "World" },
    ]);
    mocks.loadAsPrefilledEntries.mockResolvedValue({
      prefilled: { "sanity.k.title": "Bonjour" },
      translatedKeyCount: 1,
    });

    const write = await buildSanityPluginWritePlan({
      auth,
      projectId: "proj_1",
      sourcePath: "sanity-plugin/p/d/product/hello.json",
      document: { _type: "product", title: "Hello", body: "World" },
      i18nMode: "document",
      sourceSanityLocale: "en-US",
      targetSanityLocale: "fr-FR",
    });

    expect(mocks.loadAsPrefilledEntries).toHaveBeenCalledWith(
      expect.objectContaining({
        approvedTranslationsOnly: false,
        readyTranslationsOnly: false,
        targetLocale: "fr-FR",
      }),
    );
    expect(write.translatedKeyCount).toBe(1);
    expect(write.missingKeys).toEqual(["sanity.k.body"]);
    expect(write.document.title).toBe("Bonjour");
    expect(write.document.language).toBe("fr-FR");
  });

  it("asks for deliverable translations only when the project waits for reviews", async () => {
    mocks.loadProjectDeliveryRequirement.mockResolvedValue("one_review");
    mocks.getRepositorySourceFileByPath.mockResolvedValue({ id: "file_1" });
    mocks.listKeysForFile.mockResolvedValue([{ key: "sanity.k.title", sourceText: "Hello" }]);
    mocks.loadAsPrefilledEntries.mockResolvedValue({ prefilled: {}, translatedKeyCount: 0 });

    const write = await buildSanityPluginWritePlan({
      auth,
      projectId: "proj_1",
      sourcePath: "sanity-plugin/p/d/product/hello.json",
      document: { _type: "product", title: "Hello" },
      i18nMode: "document",
      sourceSanityLocale: "en-US",
      targetSanityLocale: "fr-FR",
    });

    expect(mocks.loadAsPrefilledEntries).toHaveBeenCalledWith(
      expect.objectContaining({ approvedTranslationsOnly: true }),
    );
    expect(write.missingKeys).toEqual(["sanity.k.title"]);
  });

  it("leaves out translations of text that Sanity no longer has at that place", async () => {
    mocks.findCollectedSanitySourcePath.mockResolvedValue("sanity-plugin/p/d/product/old.json");
    mocks.getRepositorySourceFileByPath.mockResolvedValue({ id: "file_1" });
    mocks.listKeysForFile.mockResolvedValue([
      // Edited in Hyperlocalise after the import: Sanity still has the imported text.
      { key: "sanity.k.title", sourceText: "Hi", importedSourceText: "Hello  there" },
      { key: "sanity.k.steps.0", sourceText: "Open the box" },
      { key: "sanity.k.steps.1", sourceText: "Charge it" },
    ]);
    mocks.loadAsPrefilledEntries.mockResolvedValue({
      prefilled: {
        "sanity.k.title": "Bonjour",
        "sanity.k.steps.0": "Ouvrez la boîte",
        "sanity.k.steps.1": "Chargez-le",
      },
    });

    const write = await buildSanityPluginWritePlan({
      auth,
      projectId: "proj_1",
      sourcePath: "sanity-plugin/p/d/product/new.json",
      document: { _type: "product", title: "Hello there", steps: ["Read this", "Open the box"] },
      i18nMode: "document",
      sourceSanityLocale: "en-US",
      targetSanityLocale: "fr-FR",
    });

    expect(mocks.getRepositorySourceFileByPath).toHaveBeenCalledWith(
      expect.objectContaining({ sourcePath: "sanity-plugin/p/d/product/old.json" }),
    );
    expect(write).toMatchObject({
      translatedKeyCount: 1,
      missingKeys: ["sanity.k.steps.0", "sanity.k.steps.1"],
      document: { title: "Bonjour", steps: ["Read this", "Open the box"] },
    });
  });

  it("refuses a project that the key's owner cannot open", async () => {
    mocks.getAccessibleSanityProject.mockResolvedValue(null);

    await expect(
      buildSanityPluginWritePlan({
        auth,
        projectId: "proj_2",
        sourcePath: "sanity-plugin/p/d/product/hello.json",
        document: { _type: "product", title: "Hello" },
        i18nMode: "document",
        sourceSanityLocale: "en-US",
        targetSanityLocale: "fr-FR",
      }),
    ).rejects.toThrow("sanity_project_not_found");
    expect(mocks.loadAsPrefilledEntries).not.toHaveBeenCalled();
  });
});
