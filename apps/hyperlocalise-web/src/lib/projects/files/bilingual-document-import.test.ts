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
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";

import { importBilingualDocumentTranslations } from "./bilingual-document-import";

const projectFixture = createProjectTestFixture();

afterEach(async () => {
  await projectFixture.cleanup();
});

describe("importBilingualDocumentTranslations", () => {
  it("approves only confirmed segments and locks the locked ones", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const files = await db
      .insert(schema.repositorySourceFiles)
      .values(
        ["main", "feature"].map((branchName) => ({
          organizationId: organization.id,
          projectId: project.id,
          sourcePath: "menu.sdlxliff",
          branchName,
        })),
      )
      .returning({
        id: schema.repositorySourceFiles.id,
        branchName: schema.repositorySourceFiles.branchName,
      });
    await db.insert(schema.projectTranslationKeys).values(
      files.flatMap((file) =>
        ["Trados", "Bread", "Cheese"].map((sourceText) => ({
          organizationId: organization.id,
          projectId: project.id,
          repositorySourceFileId: file.id,
          key: sourceText.toLowerCase(),
          sourceText,
          normalizedSourceText: sourceText,
        })),
      ),
    );

    const result = await importBilingualDocumentTranslations({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "menu.sdlxliff",
      branchName: "main",
      targetLocale: "fr-FR",
      actorUserId: null,
      status: "approve_changed",
      protections: {},
      segments: [
        { key: "trados", target: "Trados", confirmed: true, locked: true },
        { key: "bread", target: "Pain", confirmed: false, locked: false },
        { key: "cheese", target: "", confirmed: false, locked: true },
        { key: "gone", target: "Parti", confirmed: true, locked: false },
        { key: "lost", target: "Perdu", confirmed: false, locked: false },
      ],
    });

    expect(result).toMatchObject({
      matched: 2,
      imported: 2,
      skippedKeys: { unmatched: ["gone", "lost"] },
    });
    const translations = await db
      .select({
        key: schema.projectTranslationKeys.key,
        text: schema.projectTranslations.text,
        status: schema.projectTranslations.status,
      })
      .from(schema.projectTranslations)
      .innerJoin(
        schema.projectTranslationKeys,
        eq(schema.projectTranslationKeys.id, schema.projectTranslations.translationKeyId),
      )
      .where(eq(schema.projectTranslations.projectId, project.id))
      .orderBy(schema.projectTranslationKeys.key);
    expect(translations).toEqual([
      { key: "bread", text: "Pain", status: "needs_review" },
      { key: "trados", text: "Trados", status: "approved" },
    ]);

    const mainFileId = files.find((file) => file.branchName === "main")!.id;
    const keys = await db
      .select({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, mainFileId));
    const locks = await db
      .select({
        id: schema.projectContentEditorSegmentLocks.externalStringId,
        targetLocale: schema.projectContentEditorSegmentLocks.targetLocale,
      })
      .from(schema.projectContentEditorSegmentLocks)
      .where(eq(schema.projectContentEditorSegmentLocks.projectId, project.id));
    expect(new Set(locks)).toEqual(
      new Set(
        keys.filter(({ key }) => key !== "bread").map(({ id }) => ({ id, targetLocale: "fr-FR" })),
      ),
    );
  });
});
