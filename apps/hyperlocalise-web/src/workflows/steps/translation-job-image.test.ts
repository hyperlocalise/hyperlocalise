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

const {
  getImageVariantMock,
  localizeAndStoreImageVariantMock,
  readStoredImageTextMock,
  getRepositorySourceFileVersionMock,
  listGlossaryTermsMock,
  projectSearchesGuidelinesMock,
  knowledgeFlagMock,
} = vi.hoisted(() => ({
  getImageVariantMock: vi.fn(),
  localizeAndStoreImageVariantMock: vi.fn(),
  readStoredImageTextMock: vi.fn(),
  getRepositorySourceFileVersionMock: vi.fn(),
  listGlossaryTermsMock: vi.fn(),
  projectSearchesGuidelinesMock: vi.fn(),
  knowledgeFlagMock: vi.fn(),
}));

vi.mock("@/lib/file-storage/records", () => ({
  getRepositorySourceFileVersionForStoredFile: getRepositorySourceFileVersionMock,
}));

vi.mock("@/lib/glossary/query-glossary-terms", () => ({
  listGlossaryTermsForProject: listGlossaryTermsMock,
}));

vi.mock("@/lib/knowledge-memory/live-project-guidelines", () => ({
  projectSearchesGuidelines: projectSearchesGuidelinesMock,
}));

vi.mock("@/lib/flags/workspace-flags", () => ({
  resolveWorkspaceKnowledgeFlag: knowledgeFlagMock,
}));

vi.mock("@/lib/projects/files/image-variant-service", () => ({
  getImageVariant: getImageVariantMock,
  localizeAndStoreImageVariant: localizeAndStoreImageVariantMock,
  readStoredImageText: readStoredImageTextMock,
}));

vi.mock("@/lib/agents/image-localization", () => ({
  localizedImageOutputFilename: vi.fn(
    (filename: string, targetLocale: string) =>
      `${filename.replace(/\.[^.]+$/, "")}-${targetLocale.toLowerCase()}.png`,
  ),
}));

import type { SandboxTranslationContext } from "@/lib/translation/domain";
import {
  localizeImageVariantForJobStep,
  readImageSourceTextForJobStep,
} from "@/workflows/steps/translation-job";

const glossaryContext: SandboxTranslationContext = {
  projectName: "Project",
  projectTranslationContext: "Marketing copy.",
  knowledgeMemory: "Use formal address.",
  glossaryTerms: [
    {
      sourceTerm: "Futures",
      targetTerm: "Contrats à terme",
      targetLocale: "fr-FR",
      forbidden: false,
    },
    { sourceTerm: "Futures", targetTerm: "Futurs", targetLocale: "fr-FR", forbidden: true },
  ],
};

const baseInput = {
  organizationId: "org_1",
  projectId: "project_1",
  sourcePath: "assets/banner.png",
  targetLocale: "fr-FR",
  sourceLocale: "en-US",
  sourceStoredFileId: "file_source",
  sourceJobId: "job_1",
};

describe("localizeImageVariantForJobStep", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRepositorySourceFileVersionMock.mockResolvedValue({ repositorySourceFileId: "repo_file_1" });
  });

  it("reuses an approved locale output instead of failing the whole job", async () => {
    localizeAndStoreImageVariantMock.mockResolvedValue({
      ok: false,
      error: { code: "approved_locked" },
    });
    getImageVariantMock.mockResolvedValue({
      storedFileId: "file_approved_fr",
      status: "approved",
    });

    await expect(localizeImageVariantForJobStep(baseInput)).resolves.toEqual({
      fileId: "file_approved_fr",
      locale: "fr-FR",
      filename: "banner-fr-fr.png",
      glossaryFailures: [],
      glossaryChecked: false,
    });
  });

  it("binds the image to the file on the job's branch", async () => {
    localizeAndStoreImageVariantMock.mockResolvedValue({
      ok: true,
      value: { storedFileId: "file_fr" },
    });

    await localizeImageVariantForJobStep({ ...baseInput, branchName: "release" });

    expect(getRepositorySourceFileVersionMock).toHaveBeenCalledWith({
      fileId: "file_source",
      organizationId: "org_1",
      branchName: "release",
    });
  });

  it("passes project context to the image prompt and runs glossary QA on the output", async () => {
    localizeAndStoreImageVariantMock.mockResolvedValue({
      ok: true,
      value: { storedFileId: "file_fr" },
    });
    readStoredImageTextMock.mockResolvedValue({ ok: true, value: "Tradez les Futurs" });

    const output = await localizeImageVariantForJobStep({
      ...baseInput,
      context: glossaryContext,
      instructions: "Keep it short.",
      sourceText: "Trade Futures",
    });

    const call = localizeAndStoreImageVariantMock.mock.calls[0]![0];
    const prompt = call.contextLines.join("\n");
    expect(prompt).toContain("Project translation context: Marketing copy.");
    expect(prompt).toContain("Workspace guidelines (style guide): Use formal address.");
    expect(prompt).toContain("Project instructions: Keep it short.");
    expect(prompt).toContain("- Futures -> Contrats à terme (fr-FR)");
    expect(readStoredImageTextMock).toHaveBeenCalledWith(
      expect.objectContaining({ storedFileId: "file_fr" }),
    );
    expect(output.glossaryChecked).toBe(true);
    expect(output.glossaryFailures.map((failure) => failure.reason).sort()).toEqual([
      "contains_forbidden_term",
      "missing_preferred_term",
    ]);
  });

  it("skips reading the output when no glossary term applies", async () => {
    localizeAndStoreImageVariantMock.mockResolvedValue({
      ok: true,
      value: { storedFileId: "file_fr" },
    });

    const output = await localizeImageVariantForJobStep({
      ...baseInput,
      context: glossaryContext,
      sourceText: "Spot trading",
    });

    expect(readStoredImageTextMock).not.toHaveBeenCalled();
    expect(output).toMatchObject({ glossaryChecked: false, glossaryFailures: [] });
  });
});

describe("readImageSourceTextForJobStep", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    readStoredImageTextMock.mockResolvedValue({ ok: true, value: "Trade Futures" });
  });

  it.each([
    { glossary: true, knowledge: false, guidelines: false, extracts: true },
    { glossary: false, knowledge: true, guidelines: true, extracts: true },
    { glossary: false, knowledge: true, guidelines: false, extracts: false },
    { glossary: false, knowledge: false, guidelines: true, extracts: false },
  ])(
    "reads the pixels only when the text is matched against something: %o",
    async ({ glossary, knowledge, guidelines, extracts }) => {
      listGlossaryTermsMock.mockResolvedValue(glossary ? [{ sourceTerm: "Futures" }] : []);
      knowledgeFlagMock.mockResolvedValue(knowledge);
      projectSearchesGuidelinesMock.mockResolvedValue(guidelines);

      await readImageSourceTextForJobStep({
        organizationId: "org_1",
        projectId: "project_1",
        storedFileId: "file_source",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      });

      expect(readStoredImageTextMock).toHaveBeenCalledWith(
        expect.objectContaining({ allowExtraction: extracts }),
      );
    },
  );
});
