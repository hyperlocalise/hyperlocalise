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
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { db, schema } from "@/lib/database/client";
import { ensureRepositorySourceFile } from "@/lib/file-storage/records";
import { upsertProjectTranslationKeysFromEntries } from "@/lib/projects/translations/project-translation-service";

import { ProjectFileService } from "./project-file-service";

const projectFixture = createProjectTestFixture();
const SOURCE_PATH = "locales/en.json";

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await projectFixture.cleanup();
});

describe("ProjectFileService.listForProject locale readiness", () => {
  it("derives each locale's status from the file's strings, not its jobs", async () => {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    await db
      .update(schema.projects)
      .set({ targetLocales: ["fr-FR", "de-DE", "ja-JP", "it-IT", "es-ES"] })
      .where(eq(schema.projects.id, project.id));

    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: SOURCE_PATH,
    });
    await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        { key: "buy", text: "Buy", context: null },
        { key: "cancel", text: "Cancel", context: null },
        { key: "hidden", text: "Hidden", context: null },
      ],
    });
    await db
      .update(schema.projectTranslationKeys)
      .set({ isHidden: true })
      .where(
        and(
          eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id),
          eq(schema.projectTranslationKeys.key, "hidden"),
        ),
      );
    const keys = await db
      .select({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id));
    const keyId = (key: string) => keys.find((row) => row.key === key)!.id;

    const translation = (
      key: string,
      targetLocale: string,
      text: string,
      status: "draft" | "needs_review" | "approved" | "rejected",
    ) => ({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: keyId(key),
      targetLocale,
      text,
      status,
    });
    await db
      .insert(schema.projectTranslations)
      .values([
        translation("buy", "fr-FR", "Acheter", "approved"),
        translation("cancel", "fr-FR", "Annuler", "approved"),
        translation("buy", "de-DE", "Kaufen", "approved"),
        translation("cancel", "de-DE", "Abbrechen", "draft"),
        translation("buy", "ja-JP", "購入", "needs_review"),
        translation("buy", "it-IT", "Compra", "approved"),
        translation("cancel", "it-IT", "Annulla", "rejected"),
        translation("buy", "es-ES", "  ", "draft"),
      ]);

    const storedFile = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "en.json",
      contentType: "application/json",
      sourceKind: "repository_file",
      metadata: { sourcePath: SOURCE_PATH },
    });
    const [version] = await db
      .insert(schema.repositorySourceFileVersions)
      .values({
        repositorySourceFileId: sourceFile.id,
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: SOURCE_PATH,
        storedFileId: storedFile.id,
      })
      .returning();

    // A failed job for fr-FR no longer marks the translated locale stale.
    const [job] = await db
      .insert(schema.jobs)
      .values({
        id: `job_${crypto.randomUUID()}`,
        organizationId: organization.id,
        projectId: project.id,
        createdByUserId: user.id,
        kind: "translation",
        status: "failed",
        inputPayload: { targetLocales: ["fr-FR"] },
      })
      .returning();
    await db.insert(schema.translationJobDetails).values({
      jobId: job!.id,
      type: "file",
      sourceFileVersionId: version!.id,
    });

    const files = await new ProjectFileService().listForProject({
      organizationId: organization.id,
      projectId: project.id,
    });
    const file = files.find((row) => row.sourcePath === SOURCE_PATH);

    expect(file?.localeReadiness).toEqual({
      "fr-FR": "ready",
      "de-DE": "needs_review",
      "ja-JP": "in_progress",
      "it-IT": "in_progress",
      "es-ES": "missing",
    });
  });
});
