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

import {
  countNativeSourceWords,
  listNativeProjectLocaleProgress,
} from "./native-project-locale-progress";

const fixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

describe("countNativeSourceWords", () => {
  it("returns zero for empty or whitespace-only source text", () => {
    expect(countNativeSourceWords("", "en")).toBe(0);
    expect(countNativeSourceWords("   \n\t  ", "en")).toBe(0);
  });
});

describe("listNativeProjectLocaleProgress", () => {
  it("returns an empty list when there are no keys and no target locales", async () => {
    const { organization, project } = await fixture.createStoredProjectFixture();

    await expect(
      listNativeProjectLocaleProgress({
        organizationId: organization.id,
        projectId: project.id,
        targetLocales: [],
      }),
    ).resolves.toEqual([]);
  });

  it("counts approved empty text toward approval but not translation, and leaves out removed locales", async () => {
    const { organization, project } = await fixture.createStoredProjectFixture();

    const [hello, save] = await db
      .insert(schema.projectTranslationKeys)
      .values([
        {
          organizationId: organization.id,
          projectId: project.id,
          key: "hello",
          sourceText: "Hello world",
          normalizedSourceText: "hello world",
        },
        {
          organizationId: organization.id,
          projectId: project.id,
          key: "save",
          sourceText: "Save",
          normalizedSourceText: "save",
        },
      ])
      .returning();

    const earlier = new Date("2026-01-01T00:00:00.000Z");
    const later = new Date("2026-02-01T00:00:00.000Z");

    await db.insert(schema.projectTranslations).values([
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: hello!.id,
        targetLocale: "fr-FR",
        text: "Bonjour le monde",
        status: "draft",
        updatedAt: earlier,
      },
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: save!.id,
        targetLocale: "fr-FR",
        text: "",
        status: "approved",
        updatedAt: later,
      },
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: hello!.id,
        targetLocale: "es-ES",
        text: "Hola mundo",
        status: "approved",
        updatedAt: later,
      },
    ]);

    const rows = await listNativeProjectLocaleProgress({
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en",
      targetLocales: ["fr-FR", "de-DE"],
    });

    expect(rows).toEqual([
      {
        locale: "fr-FR",
        translationProgress: 66.67,
        approvalProgress: 33.33,
        words: { total: 3, translated: 2, approved: 1 },
        phrases: { total: 2, translated: 1, approved: 1 },
        lastActivityAt: later.toISOString(),
      },
      {
        locale: "de-DE",
        translationProgress: 0,
        approvalProgress: 0,
        words: { total: 3, translated: 0, approved: 0 },
        phrases: { total: 2, translated: 0, approved: 0 },
        lastActivityAt: null,
      },
    ]);
  });

  it("counts one branch and leaves rejected translations untranslated", async () => {
    const { organization, project } = await fixture.createStoredProjectFixture();

    const keys = await db
      .insert(schema.projectTranslationKeys)
      .values(
        ["main", "feature"].flatMap((branchName) => [
          {
            organizationId: organization.id,
            projectId: project.id,
            branchName,
            key: "buy",
            sourceText: "Buy",
            normalizedSourceText: "buy",
          },
          {
            organizationId: organization.id,
            projectId: project.id,
            branchName,
            key: "cancel",
            sourceText: "Cancel",
            normalizedSourceText: "cancel",
          },
        ]),
      )
      .returning();
    const keyId = (branchName: string, key: string) =>
      keys.find((row) => row.branchName === branchName && row.key === key)!.id;

    await db.insert(schema.projectTranslations).values([
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: keyId("main", "buy"),
        targetLocale: "fr-FR",
        text: "Acheter",
        status: "approved",
      },
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: keyId("main", "cancel"),
        targetLocale: "fr-FR",
        text: "Annuler",
        status: "rejected",
      },
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: keyId("feature", "buy"),
        targetLocale: "fr-FR",
        text: "Acheter",
        status: "approved",
      },
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: keyId("feature", "cancel"),
        targetLocale: "fr-FR",
        text: "Annuler",
        status: "approved",
      },
    ]);

    const [mainRow] = await listNativeProjectLocaleProgress({
      organizationId: organization.id,
      projectId: project.id,
      targetLocales: ["fr-FR"],
    });
    expect(mainRow?.phrases).toEqual({ total: 2, translated: 1, approved: 1 });
    expect(mainRow?.translationProgress).toBe(50);

    const [featureRow] = await listNativeProjectLocaleProgress({
      organizationId: organization.id,
      projectId: project.id,
      targetLocales: ["fr-FR"],
      branchName: "feature",
    });
    expect(featureRow?.phrases).toEqual({ total: 2, translated: 2, approved: 2 });
    expect(featureRow?.translationProgress).toBe(100);
  });
});
