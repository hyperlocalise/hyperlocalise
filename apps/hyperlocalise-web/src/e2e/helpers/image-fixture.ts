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
 * E2E helpers for projects that hold an image to translate, and its translated images.
 */
import { randomUUID } from "node:crypto";

import { asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { e2eUrl } from "../constants";
import { getE2ePage, loginAsAdmin } from "../fixtures/browser";
import { startFileJob, waitForFileJob } from "./file-job-fixture";
import { pngWithText, textInPng } from "./image-file";
import { provisionNativeProjectFixture, type NativeProjectFixture } from "./issue-sheet-fixture";
import { createApiKey, uploadSourceFile } from "./public-api";

const SOURCE_LOCALE = "en-US";

type Picture = Parameters<typeof pngWithText>[1];

/** Adds an image with this text to a project, for AI to translate into these languages. */
export async function uploadImage(
  secret: string,
  project: NativeProjectFixture,
  text: string,
  targetLocales: string[],
  picture?: Picture,
) {
  const sourcePath = `images/${randomUUID().slice(0, 8)}/banner.png`;
  const file = await uploadSourceFile(
    secret,
    project.projectId,
    sourcePath,
    pngWithText(text, picture),
    "banner.png",
  );
  return {
    project,
    secret,
    organizationId: project.organizationId,
    projectId: project.projectId,
    sourcePath,
    fileId: file.id,
    fileFormat: "png",
    sourceLocale: SOURCE_LOCALE,
    targetLocales,
  };
}

/** Signs in as a new admin with a project that holds one image with this text. */
export async function provisionImage(text: string, targetLocales: string[], picture?: Picture) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { secret } = await createApiKey(page, identity);
  const project = await provisionNativeProjectFixture(identity, "Image jobs E2E", {
    sourceLocale: SOURCE_LOCALE,
    targetLocales,
  });
  return { identity, ...(await uploadImage(secret, project, text, targetLocales, picture)) };
}

/** As `provisionImage`, with an image big enough to draw on that AI has translated already. */
export async function provisionTranslatedImage(text: string, targetLocales: string[]) {
  const image = await provisionImage(text, targetLocales, {
    width: 320,
    height: 180,
    color: [38, 92, 160],
  });
  const job = await waitForFileJob(await startFileJob(image));
  expect(job).toMatchObject({ status: "succeeded", lastError: null });
  return { page: getE2ePage(), ...image };
}

/** The translated images of a project, by language. */
export function readVariants(projectId: string) {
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

/** The translated image of one language: its review status and the file it is stored in. */
export async function readVariant(projectId: string, locale: string) {
  const variant = (await readVariants(projectId)).find((row) => row.locale === locale);
  if (!variant?.fileId) {
    throw new Error(`The project has no translated image for ${locale}`);
  }
  return { status: variant.status, fileId: variant.fileId };
}

/** What an AI edit saved about the image it made: the kind of edit, and the image it changed. */
export async function readImageEdit(fileId: string) {
  const [file] = await db
    .select({ metadata: schema.storedFiles.metadata })
    .from(schema.storedFiles)
    .where(eq(schema.storedFiles.id, fileId));
  const { imageEdit, previousStoredFileId } = file!.metadata;
  return { imageEdit, previousStoredFileId };
}

/** Requests an image as the editor does, as the person signed in on the page. */
export function requestImage(page: Page, project: NativeProjectFixture, fileId: string) {
  return page.request.get(
    e2eUrl(`/api/orgs/${project.organizationSlug}/projects/${project.projectId}/assets/${fileId}`),
  );
}

/** The bytes of a stored image, as the editor shows it to the person signed in on the page. */
export async function readImage(page: Page, project: NativeProjectFixture, fileId: string) {
  const response = await requestImage(page, project, fileId);
  expect(response.status()).toBe(200);
  return response.body();
}

/** The text in a stored image. */
export async function readImageText(page: Page, project: NativeProjectFixture, fileId: string) {
  return textInPng(await readImage(page, project, fileId));
}

/**
 * Sends a translated image, or an edit of one, to the route the editor uses, as the person signed
 * in on the page. For the requests that the editor does not offer them.
 */
export async function sendImage(
  page: Page,
  project: NativeProjectFixture,
  action: "edit" | "upload",
  form: NonNullable<NonNullable<Parameters<Page["request"]["post"]>[1]>["multipart"]>,
) {
  const response = await page.request.post(
    e2eUrl(
      `/api/orgs/${project.organizationSlug}/projects/${project.projectId}/files/detail/cat/images/${action}`,
    ),
    { multipart: form },
  );
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return { status: response.status(), error: body?.error };
}
