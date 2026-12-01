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
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

const mocks = vi.hoisted(() => ({
  loadProjectOfficeTranslationDownload: vi.fn(),
  loadProjectPdfTranslationDownload: vi.fn(),
  loadProjectSourceFormatTranslationDownload: vi.fn(),
  loadProjectTranslationsAsPrefilledEntries: vi.fn(),
  loadProjectLottieTranslationDownload: vi.fn(),
}));

vi.mock("@/lib/projects/files/office-translation-download", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/projects/files/office-translation-download")>()),
  loadProjectOfficeTranslationDownload: (...args: unknown[]) =>
    mocks.loadProjectOfficeTranslationDownload(...args),
}));

vi.mock("@/lib/projects/files/pdf-translation-download", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/projects/files/pdf-translation-download")>()),
  loadProjectPdfTranslationDownload: (...args: unknown[]) =>
    mocks.loadProjectPdfTranslationDownload(...args),
}));

vi.mock("@/lib/projects/files/source-format-translation-download", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/projects/files/source-format-translation-download")
  >()),
  loadProjectSourceFormatTranslationDownload: (...args: unknown[]) =>
    mocks.loadProjectSourceFormatTranslationDownload(...args),
}));

vi.mock("@/lib/projects/translations/project-translation-service", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/projects/translations/project-translation-service")
  >()),
  loadProjectTranslationsAsPrefilledEntries: (...args: unknown[]) =>
    mocks.loadProjectTranslationsAsPrefilledEntries(...args),
}));

vi.mock("@/lib/projects/files/lottie-translation-download", () => ({
  loadProjectLottieTranslationDownload: (...args: unknown[]) =>
    mocks.loadProjectLottieTranslationDownload(...args),
}));

import { runIrisProjectAction } from "./iris-project-actions";

const fixture = createAuthTestFixture();
const unusedDeps = {
  jobQueue: { enqueue: async () => ({ ids: [] }) },
  qaQueue: { enqueue: async () => ({ ids: [] }) },
  importQueue: { enqueue: async () => ({ ids: [] }) },
};

async function seedNativeProject() {
  const created = await fixture.createLocalWorkosIdentity();
  const team = await ensureDefaultWorkspaceTeam(created.organization.id);
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      identifier: uniqueTestProjectIdentifier(),
      organizationId: created.organization.id,
      teamId: team.id,
      createdByUserId: created.user.id,
      name: "Iris download",
      description: "",
      translationContext: "",
      source: "native",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    })
    .returning();
  return { ...created, project: project! };
}

function downloadPayload(
  seeded: Awaited<ReturnType<typeof seedNativeProject>>,
  sourcePath: string,
) {
  return {
    organizationId: seeded.organization.id,
    userId: seeded.user.id,
    projectId: seeded.project.id,
    sourcePath,
    locale: "fr-FR",
  };
}

describe("runIrisProjectAction download_file", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadProjectOfficeTranslationDownload.mockResolvedValue({ ok: true, value: null });
    mocks.loadProjectPdfTranslationDownload.mockResolvedValue({ ok: true, value: null });
    mocks.loadProjectSourceFormatTranslationDownload.mockResolvedValue(null);
    mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue({
      truncated: false,
      maxKeyCount: 5_000,
      loadedKeyCount: 1,
      prefilled: { hello: "bonjour" },
    });
    mocks.loadProjectLottieTranslationDownload.mockResolvedValue({ ok: true, value: null });
  });

  afterEach(async () => {
    await fixture.cleanup();
  });

  it("returns only prefilled entries as JSON, not the loader wrapper", async () => {
    const seeded = await seedNativeProject();

    const result = await runIrisProjectAction(
      "download_file",
      downloadPayload(seeded, "locales/app.json"),
      unusedDeps,
    );

    expect(result).toEqual({
      status: 200,
      body: {
        result: {
          filename: "app.json.json",
          contentBase64: Buffer.from(JSON.stringify({ hello: "bonjour" })).toString("base64"),
        },
      },
    });
    expect(mocks.loadProjectLottieTranslationDownload).toHaveBeenCalledWith({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      sourcePath: "locales/app.json",
      prefilled: { hello: "bonjour" },
    });
  });

  it("returns translation_not_found when the locale has no keys", async () => {
    mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue({
      truncated: false,
      maxKeyCount: 5_000,
      loadedKeyCount: 0,
      prefilled: {},
    });
    const seeded = await seedNativeProject();

    const result = await runIrisProjectAction(
      "download_file",
      downloadPayload(seeded, "locales/app.json"),
      unusedDeps,
    );

    expect(result).toEqual({
      status: 404,
      body: {
        error: "translation_not_found",
        message: "No translations found for this locale",
      },
    });
    expect(mocks.loadProjectLottieTranslationDownload).not.toHaveBeenCalled();
  });

  it("returns the Lottie export bytes under the source filename", async () => {
    const lottieBytes = Buffer.from("PK\x03\x04lottie");
    mocks.loadProjectLottieTranslationDownload.mockResolvedValue({
      ok: true,
      value: {
        kind: "dotlottie",
        contentType: "application/zip+dotlottie",
        content: lottieBytes,
      },
    });
    const seeded = await seedNativeProject();

    const result = await runIrisProjectAction(
      "download_file",
      downloadPayload(seeded, "animations/intro.lottie"),
      unusedDeps,
    );

    expect(result).toEqual({
      status: 200,
      body: {
        result: {
          filename: "intro.lottie",
          contentBase64: lottieBytes.toString("base64"),
        },
      },
    });
  });

  it("maps a Lottie export failure to lottie_export_failed", async () => {
    mocks.loadProjectLottieTranslationDownload.mockResolvedValue({
      ok: false,
      error: { code: "source_content_not_found" },
    });
    const seeded = await seedNativeProject();

    const result = await runIrisProjectAction(
      "download_file",
      downloadPayload(seeded, "animations/intro.lottie"),
      unusedDeps,
    );

    expect(result).toEqual({
      status: 500,
      body: {
        error: "lottie_export_failed",
        message: "Could not write translations into the Lottie animation.",
      },
    });
  });

  it("returns an office translation before Lottie or JSON fallback", async () => {
    const officeBytes = Buffer.from("PK\x03\x04xlsx");
    mocks.loadProjectOfficeTranslationDownload.mockResolvedValue({
      ok: true,
      value: {
        content: officeBytes,
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        extension: ".xlsx",
        translatedKeyCount: 1,
      },
    });
    const seeded = await seedNativeProject();

    const result = await runIrisProjectAction(
      "download_file",
      downloadPayload(seeded, "copy/strings.xlsx"),
      unusedDeps,
    );

    expect(result).toEqual({
      status: 200,
      body: {
        result: {
          filename: "strings.xlsx",
          contentBase64: officeBytes.toString("base64"),
        },
      },
    });
    expect(mocks.loadProjectTranslationsAsPrefilledEntries).not.toHaveBeenCalled();
    expect(mocks.loadProjectLottieTranslationDownload).not.toHaveBeenCalled();
  });
});
