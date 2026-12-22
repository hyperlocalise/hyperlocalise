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
 *
 * AI jobs on images. The AI mock changes no pixels: an image's text is in the file, and a translated
 * image is the same file with the translated text (helpers/image-file.ts).
 */
import { randomUUID } from "node:crypto";

import { and, asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { downloadJobOutput, startFileJob, waitForFileJob } from "../helpers/file-job-fixture";
import { attachGlossary } from "../helpers/glossary-access-fixture";
import { pngWithText, textInPng } from "../helpers/image-file";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { seedGlossary } from "../helpers/library-fixture";
import { createApiKey, uploadSourceFile } from "../helpers/public-api";

const TEST_TIMEOUT_MS = 300_000;
const SOURCE_LOCALE = "en-US";

/** Signs in as a new admin with a project that holds one image with this text. */
async function provisionImage(text: string, targetLocales: string[]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { secret } = await createApiKey(page, identity);
  const { organizationId, projectId } = await provisionNativeProjectFixture(
    identity,
    "Image jobs E2E",
    { sourceLocale: SOURCE_LOCALE, targetLocales },
  );
  const sourcePath = `images/${randomUUID().slice(0, 8)}/banner.png`;
  const file = await uploadSourceFile(
    secret,
    projectId,
    sourcePath,
    pngWithText(text),
    "banner.png",
  );
  return {
    secret,
    organizationId,
    projectId,
    sourcePath,
    fileId: file.id,
    fileFormat: "png",
    sourceLocale: SOURCE_LOCALE,
    targetLocales,
  };
}

/** The translated images of a project, by language. */
function readVariants(projectId: string) {
  return db
    .select({
      locale: schema.projectImageVariants.targetLocale,
      status: schema.projectImageVariants.status,
      fileId: schema.projectImageVariants.storedFileId,
      jobId: schema.projectImageVariants.sourceJobId,
    })
    .from(schema.projectImageVariants)
    .where(eq(schema.projectImageVariants.projectId, projectId))
    .orderBy(asc(schema.projectImageVariants.targetLocale));
}

describe("image jobs", () => {
  useE2eBrowser();

  it(
    "translates an image into two languages, and leaves both for review",
    async () => {
      const image = await provisionImage("Sign out\nSee you soon", ["de-DE", "fr-FR"]);
      const jobId = await startFileJob(image);
      const job = await waitForFileJob(jobId);
      expect(job).toMatchObject({ status: "succeeded", lastError: null });

      const outputs = job.outcome.outputFiles ?? [];
      expect(outputs.map(({ locale }) => locale)).toEqual(["de-DE", "fr-FR"]);
      for (const locale of image.targetLocales) {
        const { content } = await downloadJobOutput(image.secret, job.outcome, locale);
        expect(textInPng(content)).toBe(`[${locale}] Sign out\n[${locale}] See you soon`);
      }
      expect(await readVariants(image.projectId)).toEqual(
        outputs.map(({ locale, fileId }) => ({ locale, status: "needs_review", fileId, jobId })),
      );
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "reads the text in an image, and tries once more when a glossary term is missing",
    async () => {
      const image = await provisionImage("Open your cart", ["fr-FR"]);
      const glossary = await seedGlossary(image.organizationId, {
        concepts: { cart: { "en-US": "cart", "fr-FR": "panier" } },
      });
      await attachGlossary(image, glossary.id);

      const jobId = await startFileJob(image);
      const job = await waitForFileJob(jobId);
      expect(job).toMatchObject({ status: "succeeded", lastError: null });
      const { content } = await downloadJobOutput(image.secret, job.outcome, "fr-FR");
      expect(textInPng(content)).toBe("[fr-FR] Open your cart");

      // The mock never uses the French term, so the second try misses it as well.
      const events = await db
        .select({ type: schema.jobEvents.type, payload: schema.jobEvents.payload })
        .from(schema.jobEvents)
        .where(and(eq(schema.jobEvents.jobId, jobId), eq(schema.jobEvents.locale, "fr-FR")));
      expect(events.filter(({ type }) => type === "locale_retrying")).toHaveLength(1);
      expect(events.filter(({ type }) => type === "locale_completed")).toEqual([
        { type: "locale_completed", payload: expect.objectContaining({ glossaryIssueCount: 1 }) },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "fails with a reason and saves no image when the AI service refuses it",
    async () => {
      const image = await provisionImage("MOCK_AI_FAIL", ["fr-FR"]);
      const job = await waitForFileJob(await startFileJob(image));
      expect(job.status).toBe("failed");
      expect(job.lastError).toBeTruthy();
      expect(job.outcome.code).toBe("image_translation_failed");
      expect(job.outcome.outputFiles).toBeUndefined();
      for (const variant of await readVariants(image.projectId)) {
        expect(variant).toMatchObject({ status: "draft", fileId: null });
      }
    },
    TEST_TIMEOUT_MS,
  );
});
