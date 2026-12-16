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

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";

import { documentStringsChangedSince } from "./document-strings-changed";

const fixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

/** An HTML file with one string translated into French. */
async function setUp(sourcePath = "pages/welcome.html") {
  const { organization, project } = await fixture.createStoredProjectFixture();
  const scope = { organizationId: organization.id, projectId: project.id };
  const [file] = await db
    .insert(schema.repositorySourceFiles)
    .values({ ...scope, sourcePath, branchName: "main" })
    .returning({ id: schema.repositorySourceFiles.id });
  const [key] = await db
    .insert(schema.projectTranslationKeys)
    .values({
      ...scope,
      repositorySourceFileId: file!.id,
      key: `html.${randomUUID()}`,
      sourceText: "Hello",
      normalizedSourceText: "hello",
    })
    .returning({ id: schema.projectTranslationKeys.id });
  const [translation] = await db
    .insert(schema.projectTranslations)
    .values({ ...scope, translationKeyId: key!.id, targetLocale: "fr-FR", text: "Bonjour" })
    .returning({
      id: schema.projectTranslations.id,
      updatedAt: schema.projectTranslations.updatedAt,
    });
  return {
    input: { ...scope, sourcePath, repositorySourceFileId: file!.id, targetLocale: "fr-FR" },
    translation: translation!,
  };
}

describe("documentStringsChangedSince", () => {
  it("is false when every translation is older than the saved file", async () => {
    const { input, translation } = await setUp();
    const since = new Date(translation.updatedAt.getTime() + 1_000);

    await expect(documentStringsChangedSince({ ...input, since })).resolves.toBe(false);
  });

  it("is true once a translation is corrected after the saved file", async () => {
    const { input, translation } = await setUp();
    const since = new Date(translation.updatedAt.getTime() + 1_000);
    await db
      .update(schema.projectTranslations)
      .set({ text: "Bienvenue", status: "approved", updatedAt: new Date(since.getTime() + 1) })
      .where(eq(schema.projectTranslations.id, translation.id));

    await expect(documentStringsChangedSince({ ...input, since })).resolves.toBe(true);
  });

  it("does not count a translation written in the same millisecond as the saved file", async () => {
    const { input, translation } = await setUp();

    await expect(
      documentStringsChangedSince({ ...input, since: translation.updatedAt }),
    ).resolves.toBe(false);
  });

  it("only looks at the locale asked for", async () => {
    const { input, translation } = await setUp();
    const since = new Date(translation.updatedAt.getTime() - 1_000);

    await expect(
      documentStringsChangedSince({ ...input, targetLocale: "de-DE", since }),
    ).resolves.toBe(false);
  });

  it("is false for formats that are not documents", async () => {
    const { input, translation } = await setUp("images/banner.png");
    const since = new Date(translation.updatedAt.getTime() - 1_000);

    await expect(documentStringsChangedSince({ ...input, since })).resolves.toBe(false);
  });
});
