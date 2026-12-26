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

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import type { ApiAuthContext } from "@/api/auth/workos";
import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";

import { listFigmaPageLocaleStatuses } from "./localize-file";

const fixture = createProjectTestFixture();
const FILE_KEY = "file-1";
const PAGE_ID = "0:1";
const SOURCE_PATH = "figma/files/app/home-0-1.json";

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(() => fixture.cleanup());

/** An uploaded page with the strings `a` and `b`, and `old`, which a later upload left out. */
async function setUp() {
  const { organization, project } = await fixture.createStoredProjectFixture();
  const scope = { organizationId: organization.id, projectId: project.id };
  await db
    .update(schema.projects)
    .set({ sourceLocale: "en-US", targetLocales: ["fr-FR", "de-DE"] })
    .where(eq(schema.projects.id, project.id));
  const storedFileId = `file_${randomUUID()}`;
  await db.insert(schema.storedFiles).values({
    ...scope,
    id: storedFileId,
    role: "source",
    sourceKind: "repository_file",
    storageProvider: "test",
    storageKey: storedFileId,
    storageUrl: "https://files.test/source",
    filename: "home.json",
    contentType: "application/json",
    byteSize: 2,
    sha256: storedFileId,
    metadata: {
      integration: "figma-plugin",
      figmaFileKey: FILE_KEY,
      figmaPageId: PAGE_ID,
      sourcePath: SOURCE_PATH,
      segmentCount: 2,
    },
  });
  const [file] = await db
    .insert(schema.repositorySourceFiles)
    .values({ ...scope, sourcePath: SOURCE_PATH })
    .returning({ id: schema.repositorySourceFiles.id });
  const keys = await db
    .insert(schema.projectTranslationKeys)
    .values(
      ["a", "b", "old"].map((name) => ({
        ...scope,
        repositorySourceFileId: file!.id,
        key: `figma.k.${name}`,
        sourceText: name,
        normalizedSourceText: name,
        isHidden: name === "old",
      })),
    )
    .returning({ id: schema.projectTranslationKeys.id });

  const translate = async (index: number, status: "needs_review" | "approved") => {
    const values = {
      ...scope,
      translationKeyId: keys[index]!.id,
      targetLocale: "fr-FR",
      text: "Texte",
      status,
    };
    await db
      .insert(schema.projectTranslations)
      .values(values)
      .onConflictDoUpdate({
        target: [
          schema.projectTranslations.translationKeyId,
          schema.projectTranslations.targetLocale,
        ],
        set: { status },
      });
  };
  const addFinishedJob = () =>
    db.insert(schema.jobs).values({
      ...scope,
      id: `job_${randomUUID()}`,
      kind: "translation",
      status: "succeeded",
      inputPayload: {
        targetLocales: ["fr-FR"],
        metadata: {
          integration: "figma-plugin",
          figmaFileKey: FILE_KEY,
          figmaPageId: PAGE_ID,
        },
      },
    });
  const auth = {
    organization: { localOrganizationId: organization.id },
    activeOrganization: { localOrganizationId: organization.id },
    membership: { role: "admin" },
  } as ApiAuthContext;
  const statuses = async () => {
    const { locales } = await listFigmaPageLocaleStatuses({
      auth,
      projectId: project.id,
      fileKey: FILE_KEY,
      pageIds: [PAGE_ID],
    });
    return Object.fromEntries(
      locales.map(({ locale, pages: [page] }) => [
        locale,
        page!.stringCount === undefined
          ? page!.status
          : `${page!.status} ${page!.translatedCount}/${page!.stringCount}`,
      ]),
    );
  };
  return { translate, addFinishedJob, statuses };
}

describe("listFigmaPageLocaleStatuses", () => {
  it("goes by the page's strings, with and without an AI job", async () => {
    const { translate, addFinishedJob, statuses } = await setUp();
    const others = { "en-US": "succeeded", "de-DE": "missing 0/2" };
    expect(await statuses()).toEqual({ ...others, "fr-FR": "missing 0/2" });

    await translate(0, "approved");
    expect(await statuses()).toEqual({ ...others, "fr-FR": "waiting_for_review 1/2" });

    await translate(1, "needs_review");
    await addFinishedJob();
    expect(await statuses()).toEqual({ ...others, "fr-FR": "waiting_for_review 2/2" });

    await translate(1, "approved");
    expect(await statuses()).toEqual({ ...others, "fr-FR": "succeeded 2/2" });
  });
});
