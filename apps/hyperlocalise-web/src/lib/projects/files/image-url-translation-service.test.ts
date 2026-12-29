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

import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { createStoredFile, fetchImageBytesFromUrl, regenerateImageFromAttachment } = vi.hoisted(
  () => ({
    createStoredFile: vi.fn(),
    fetchImageBytesFromUrl: vi.fn(),
    regenerateImageFromAttachment: vi.fn(),
  }),
);

vi.mock("@/lib/file-storage/records", () => ({
  createStoredFile,
}));

vi.mock("@/lib/projects/files/image-variant-service", () => ({
  fetchImageBytesFromUrl,
}));

vi.mock("@/lib/agents/image-generation", () => ({
  regenerateImageFromAttachment,
}));

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { err, isErr, isOk } from "@/lib/primitives/result/results";

import {
  localizeImageUrlTranslation,
  replaceImageUrlTranslationBytes,
} from "./image-url-translation-service";

const projectFixture = createProjectTestFixture();
const { cleanup, createStoredProjectFixture } = projectFixture;

beforeAll(async () => {
  await db.$client.query("select 1");
});

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(async () => {
  await cleanup();
});

async function createApprovedImageUrlTranslationFixture() {
  const { organization, project } = await createStoredProjectFixture();
  const [key] = await db
    .insert(schema.projectTranslationKeys)
    .values({
      organizationId: organization.id,
      projectId: project.id,
      key: "hero.image",
      sourceText: "https://cdn.example.com/assets/hero.png",
      normalizedSourceText: "https://cdn.example.com/assets/hero.png",
      metadata: { contentKind: "image_url" },
    })
    .returning();

  if (!key) {
    throw new Error("expected translation key fixture to be created");
  }

  const [translation] = await db
    .insert(schema.projectTranslations)
    .values({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key.id,
      targetLocale: "fr-FR",
      text: "https://cdn.example.com/assets/hero-approved-fr.png",
      status: "approved",
      provenance: "manual",
      metadata: {
        contentKind: "image_url",
        storedFileId: "file_existing",
      },
    })
    .returning();

  if (!translation) {
    throw new Error("expected approved translation fixture to be created");
  }

  return { key, organization, project, translation };
}

async function getTranslation(input: { translationKeyId: string; targetLocale: string }) {
  const [translation] = await db
    .select()
    .from(schema.projectTranslations)
    .where(
      and(
        eq(schema.projectTranslations.translationKeyId, input.translationKeyId),
        eq(schema.projectTranslations.targetLocale, input.targetLocale),
      ),
    )
    .limit(1);
  return translation;
}

describe("image URL translation approved locks", () => {
  it("does not localize over an approved image URL translation unless forced", async () => {
    const { key, organization, project } = await createApprovedImageUrlTranslationFixture();

    const result = await localizeImageUrlTranslation({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key.id,
      targetLocale: "fr-FR",
      sourceLocale: "en-US",
      origin: "https://app.example.com",
    });

    expect(isErr(result)).toBe(true);
    if (isOk(result)) {
      throw new Error("expected approved image URL translation to remain locked");
    }
    expect(result.error).toEqual({ code: "approved_locked" });
    expect(fetchImageBytesFromUrl).not.toHaveBeenCalled();
    expect(regenerateImageFromAttachment).not.toHaveBeenCalled();
    expect(createStoredFile).not.toHaveBeenCalled();

    await expect(
      getTranslation({ translationKeyId: key.id, targetLocale: "fr-FR" }),
    ).resolves.toMatchObject({
      text: "https://cdn.example.com/assets/hero-approved-fr.png",
      status: "approved",
      metadata: {
        contentKind: "image_url",
        storedFileId: "file_existing",
      },
    });
  });

  it("does not replace the translation when the request is aborted during generation", async () => {
    const { key, organization, project } = await createApprovedImageUrlTranslationFixture();
    fetchImageBytesFromUrl.mockResolvedValue({
      ok: true,
      value: {
        content: Buffer.from("source-image"),
        contentType: "image/png",
        filename: "hero.png",
      },
    });
    const abort = new AbortController();
    regenerateImageFromAttachment.mockImplementation(async () => {
      abort.abort();
      return { image: Buffer.from("localized-image"), mimeType: "image/png" };
    });

    const result = await localizeImageUrlTranslation({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key.id,
      targetLocale: "fr-FR",
      sourceLocale: "en-US",
      origin: "https://app.example.com",
      force: true,
      signal: abort.signal,
    });

    expect(isErr(result)).toBe(true);
    if (isOk(result)) {
      throw new Error("expected aborted generation to be discarded");
    }
    expect(result.error).toEqual({ code: "aborted" });
    expect(fetchImageBytesFromUrl).toHaveBeenCalledWith(key.sourceText, {
      signal: abort.signal,
    });
    expect(createStoredFile).not.toHaveBeenCalled();

    await expect(
      getTranslation({ translationKeyId: key.id, targetLocale: "fr-FR" }),
    ).resolves.toMatchObject({
      text: "https://cdn.example.com/assets/hero-approved-fr.png",
      status: "approved",
    });
  });

  it("does not replace approved image URL translation bytes unless forced", async () => {
    const { key, organization, project } = await createApprovedImageUrlTranslationFixture();

    const result = await replaceImageUrlTranslationBytes({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key.id,
      targetLocale: "fr-FR",
      origin: "https://app.example.com",
      content: Buffer.from("manual-image"),
      contentType: "image/png",
      filename: "hero-fr.png",
    });

    expect(isErr(result)).toBe(true);
    if (isOk(result)) {
      throw new Error("expected approved image URL translation to remain locked");
    }
    expect(result.error).toEqual({ code: "approved_locked" });
    expect(createStoredFile).not.toHaveBeenCalled();

    await expect(
      getTranslation({ translationKeyId: key.id, targetLocale: "fr-FR" }),
    ).resolves.toMatchObject({
      text: "https://cdn.example.com/assets/hero-approved-fr.png",
      status: "approved",
      metadata: {
        contentKind: "image_url",
        storedFileId: "file_existing",
      },
    });
  });

  it.each(["generated", "uploaded"] as const)(
    "keeps an approval made while the %s image was being stored",
    async (how) => {
      const { key, organization, project, translation } =
        await createApprovedImageUrlTranslationFixture();
      const setStatus = (status: "approved" | "needs_review") =>
        db
          .update(schema.projectTranslations)
          .set({ status })
          .where(eq(schema.projectTranslations.id, translation.id));
      await setStatus("needs_review");
      createStoredFile.mockImplementationOnce(async () => {
        await setStatus("approved");
        return { id: "file_new" };
      });
      const file = {
        content: Buffer.from("new-image"),
        contentType: "image/png",
        filename: "hero.png",
      };
      fetchImageBytesFromUrl.mockResolvedValue({ ok: true, value: file });
      regenerateImageFromAttachment.mockResolvedValue({
        image: file.content,
        mimeType: "image/png",
      });

      const target = {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: key.id,
        targetLocale: "fr-FR",
        origin: "https://app.example.com",
      };
      const result =
        how === "generated"
          ? await localizeImageUrlTranslation({
              ...target,
              sourceLocale: "en-US",
              contextLines: [],
            })
          : await replaceImageUrlTranslationBytes({ ...target, ...file });

      expect(createStoredFile).toHaveBeenCalledOnce();
      expect(result).toEqual(err({ code: "approved_locked" }));
      await expect(
        getTranslation({ translationKeyId: key.id, targetLocale: "fr-FR" }),
      ).resolves.toMatchObject({ text: translation.text, status: "approved" });
    },
  );
});
