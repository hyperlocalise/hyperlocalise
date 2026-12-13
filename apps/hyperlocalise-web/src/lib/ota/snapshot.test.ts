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

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";

import { buildOtaReleaseSnapshot, type OtaReleaseSnapshot } from "./snapshot";

function unwrap(result: Awaited<ReturnType<typeof buildOtaReleaseSnapshot>>): OtaReleaseSnapshot {
  if (!result.ok) {
    throw new Error(`expected a snapshot, got ${result.error.code}`);
  }
  return result.value;
}

function fileBody(snapshot: OtaReleaseSnapshot, relativePath: string): string {
  const file = snapshot.files.find((row) => row.relativePath === relativePath);
  if (!file) {
    throw new Error(`expected ${relativePath}`);
  }
  return file.body.toString("utf8");
}

async function createMessagesFile(organizationId: string, projectId: string) {
  const [file] = await db
    .insert(schema.repositorySourceFiles)
    .values({ organizationId, projectId, sourcePath: "locales/en/messages.json" })
    .returning();
  if (!file) {
    throw new Error("expected source file");
  }
  return file;
}

const fixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

describe("buildOtaReleaseSnapshot", () => {
  it("exports approved translations and source locale text, omitting drafts and hidden keys", async () => {
    const { organization, project } = await fixture.createStoredProjectFixture();
    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "locales/en/messages.json",
      })
      .returning();
    if (!file) {
      throw new Error("expected source file");
    }

    const [greeting] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: file.id,
        key: "greeting",
        sourceText: "Hello",
        normalizedSourceText: "hello",
      })
      .returning();
    const [draft] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: file.id,
        key: "draft.key",
        sourceText: "Draft",
        normalizedSourceText: "draft",
      })
      .returning();
    const [hidden] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: file.id,
        key: "hidden.key",
        sourceText: "Hidden",
        normalizedSourceText: "hidden",
        isHidden: true,
      })
      .returning();
    if (!greeting || !draft || !hidden) {
      throw new Error("expected keys");
    }

    await db.insert(schema.projectTranslations).values([
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: greeting.id,
        targetLocale: "fr-FR",
        text: "Bonjour",
        status: "approved",
        provenance: "manual",
      },
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: draft.id,
        targetLocale: "fr-FR",
        text: "Brouillon",
        status: "draft",
        provenance: "manual",
      },
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: hidden.id,
        targetLocale: "fr-FR",
        text: "Cache",
        status: "approved",
        provenance: "manual",
      },
    ]);

    const snapshot = unwrap(
      await buildOtaReleaseSnapshot({
        organizationId: organization.id,
        projectId: project.id,
        fileIds: [file.id],
        locales: ["fr-FR", "en-US"],
        format: "json",
        sourceLocale: "en-US",
        approvedTranslationsOnSourceChange: "needs_review",
      }),
    );

    expect(snapshot.manifest.files).toEqual(["/messages.json"]);
    expect(snapshot.manifest.format).toBe("json");
    expect(snapshot.manifest.content["fr-FR"]).toEqual(["/content/fr-FR/messages.json"]);

    const fr = snapshot.files.find(
      (fileRow) => fileRow.relativePath === "/content/fr-FR/messages.json",
    );
    const en = snapshot.files.find(
      (fileRow) => fileRow.relativePath === "/content/en-US/messages.json",
    );
    expect(fr).toBeTruthy();
    expect(en).toBeTruthy();
    expect(JSON.parse(fr!.body.toString("utf8"))).toEqual({ greeting: "Bonjour" });
    expect(JSON.parse(en!.body.toString("utf8"))).toEqual({
      greeting: "Hello",
      "draft.key": "Draft",
    });
  });

  it("exports only files on the requested branch", async () => {
    const { organization, project } = await fixture.createStoredProjectFixture();
    const [mainFile] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "locales/en/messages.json",
        branchName: "main",
      })
      .returning();
    const [releaseFile] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "locales/en/messages.json",
        branchName: "release",
      })
      .returning();
    if (!mainFile || !releaseFile) {
      throw new Error("expected source files");
    }

    const [mainKey] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: mainFile.id,
        key: "cta",
        sourceText: "Buy now",
        normalizedSourceText: "buy now",
      })
      .returning();
    const [releaseKey] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: releaseFile.id,
        key: "cta",
        sourceText: "Get it",
        normalizedSourceText: "get it",
      })
      .returning();
    if (!mainKey || !releaseKey) {
      throw new Error("expected keys");
    }

    await db.insert(schema.projectTranslations).values([
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: mainKey.id,
        targetLocale: "fr-FR",
        text: "Acheter",
        status: "approved",
        provenance: "manual",
      },
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: releaseKey.id,
        targetLocale: "fr-FR",
        text: "Obtenir",
        status: "approved",
        provenance: "manual",
      },
    ]);

    const releaseSnapshot = unwrap(
      await buildOtaReleaseSnapshot({
        organizationId: organization.id,
        projectId: project.id,
        fileIds: [mainFile.id, releaseFile.id],
        locales: ["fr-FR"],
        format: "json",
        sourceLocale: "en-US",
        approvedTranslationsOnSourceChange: "needs_review",
        branchName: "release",
      }),
    );
    const fr = releaseSnapshot.files.find(
      (fileRow) => fileRow.relativePath === "/content/fr-FR/messages.json",
    );
    expect(JSON.parse(fr!.body.toString("utf8"))).toEqual({ cta: "Obtenir" });

    const mismatched = unwrap(
      await buildOtaReleaseSnapshot({
        organizationId: organization.id,
        projectId: project.id,
        fileIds: [mainFile.id],
        locales: ["fr-FR"],
        format: "json",
        sourceLocale: "en-US",
        approvedTranslationsOnSourceChange: "needs_review",
        branchName: "release",
      }),
    );
    expect(mismatched.files).toEqual([]);
    expect(mismatched.manifest.files).toEqual([]);
  });
  it("keeps leading and trailing whitespace and writes keys in file order", async () => {
    const { organization, project } = await fixture.createStoredProjectFixture();
    const file = await createMessagesFile(organization.id, project.id);

    // Inserted out of order: file positions first, then keys without one by key.
    const keys = await db
      .insert(schema.projectTranslationKeys)
      .values(
        [
          { key: "zeta", sourceText: "Zeta", position: null },
          { key: "second", sourceText: "  Indented\n", position: 2 },
          { key: "alpha", sourceText: "Alpha ", position: null },
          { key: "first", sourceText: "\nFirst", position: 1 },
        ].map((row) => ({
          ...row,
          organizationId: organization.id,
          projectId: project.id,
          repositorySourceFileId: file.id,
          normalizedSourceText: row.sourceText.trim().toLowerCase(),
        })),
      )
      .returning();
    await db.insert(schema.projectTranslations).values(
      keys.map((key) => ({
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: key.id,
        targetLocale: "fr-FR",
        text: ` fr:${key.key}\n`,
        status: "approved" as const,
        provenance: "manual" as const,
      })),
    );

    const build = () =>
      buildOtaReleaseSnapshot({
        organizationId: organization.id,
        projectId: project.id,
        fileIds: [file.id],
        locales: ["en-US", "fr-FR"],
        format: "json",
        sourceLocale: "en-US",
        approvedTranslationsOnSourceChange: "needs_review",
      });
    const snapshot = unwrap(await build());

    expect(fileBody(snapshot, "/content/en-US/messages.json")).toBe(
      JSON.stringify({
        first: "\nFirst",
        second: "  Indented\n",
        alpha: "Alpha ",
        zeta: "Zeta",
      }),
    );
    expect(fileBody(snapshot, "/content/fr-FR/messages.json")).toBe(
      JSON.stringify({
        first: " fr:first\n",
        second: " fr:second\n",
        alpha: " fr:alpha\n",
        zeta: " fr:zeta\n",
      }),
    );
    // Same content, same bytes.
    const again = unwrap(await build());
    expect(again.files.map((row) => row.body.toString("utf8"))).toEqual(
      snapshot.files.map((row) => row.body.toString("utf8")),
    );
  });

  it("ships approved translations with an outdated source only when the project keeps them approved", async () => {
    const { organization, project } = await fixture.createStoredProjectFixture();
    const file = await createMessagesFile(organization.id, project.id);
    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: file.id,
        key: "greeting",
        sourceText: "Hello there",
        normalizedSourceText: "hello there",
      })
      .returning();
    if (!key) {
      throw new Error("expected key");
    }
    await db.insert(schema.projectTranslations).values({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key.id,
      targetLocale: "fr-FR",
      text: "Bonjour",
      status: "approved",
      provenance: "manual",
      sourceOutdated: true,
    });

    const build = (approvedTranslationsOnSourceChange: "stay_approved" | "needs_review") =>
      buildOtaReleaseSnapshot({
        organizationId: organization.id,
        projectId: project.id,
        fileIds: [file.id],
        locales: ["fr-FR"],
        format: "json",
        sourceLocale: "en-US",
        approvedTranslationsOnSourceChange,
      });

    const kept = unwrap(await build("stay_approved"));
    expect(JSON.parse(fileBody(kept, "/content/fr-FR/messages.json"))).toEqual({
      greeting: "Bonjour",
    });
    const held = unwrap(await build("needs_review"));
    expect(JSON.parse(fileBody(held, "/content/fr-FR/messages.json"))).toEqual({});
  });

  it("refuses an Android bundle whose keys share a resource name", async () => {
    const { organization, project } = await fixture.createStoredProjectFixture();
    const file = await createMessagesFile(organization.id, project.id);
    await db.insert(schema.projectTranslationKeys).values(
      ["home.title", "home/title", "home_title", "home.body"].map((key) => ({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: file.id,
        key,
        sourceText: key,
        normalizedSourceText: key,
      })),
    );

    const input = {
      organizationId: organization.id,
      projectId: project.id,
      fileIds: [file.id],
      locales: ["en-US"],
      sourceLocale: "en-US",
      approvedTranslationsOnSourceChange: "needs_review" as const,
    };
    const android = await buildOtaReleaseSnapshot({ ...input, format: "android_xml" });
    expect(android.ok).toBe(false);
    if (android.ok) {
      return;
    }
    expect(android.error).toEqual({
      code: "android_resource_name_collision",
      collisions: [
        {
          name: "home_title",
          keys: ["home.title", "home/title", "home_title"],
          sourcePath: "locales/en/messages.json",
        },
      ],
    });

    // JSON keeps keys as written, so the same keys are fine there.
    expect((await buildOtaReleaseSnapshot({ ...input, format: "json" })).ok).toBe(true);
  });
});
