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
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { createStoredFile } from "@/lib/file-storage/records";

import { markFileVariantsSourceOutdated } from "./file-variant-source-outdated";

const { cleanup, createStoredProjectFixture } = createProjectTestFixture();
const SOURCE_PATH = "assets/hero.png";

let scope: { organizationId: string; projectId: string };
let repositorySourceFileId: string;

beforeAll(async () => {
  await db.$client.query("select 1");
});

beforeEach(async () => {
  const { organization, project } = await createStoredProjectFixture();
  scope = { organizationId: organization.id, projectId: project.id };
  repositorySourceFileId = await addSourceFile("main");
});

afterEach(async () => {
  await cleanup();
});

async function addSourceFile(branchName: string) {
  const [file] = await db
    .insert(schema.repositorySourceFiles)
    .values({ ...scope, sourcePath: SOURCE_PATH, branchName })
    .returning();
  return file!.id;
}

async function storeFile(content: string, role: "source" | "output") {
  const file = await createStoredFile({
    ...scope,
    role,
    sourceKind: role === "source" ? "repository_file" : "job_output",
    filename: "hero.png",
    contentType: "image/png",
    content: Buffer.from(content),
    metadata: {},
  });
  return file.id;
}

async function upload(content: string, minute: number, keepApprovedTranslations = false) {
  const [version] = await db
    .insert(schema.repositorySourceFileVersions)
    .values({
      ...scope,
      repositorySourceFileId,
      sourcePath: SOURCE_PATH,
      storedFileId: await storeFile(content, "source"),
      keepApprovedTranslations,
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, minute)),
    })
    .returning();
  return version!.id;
}

async function addVariant(
  targetLocale: string,
  status: "approved" | "needs_review" | "draft",
  sourceFileId = repositorySourceFileId,
) {
  await db.insert(schema.projectImageVariants).values({
    ...scope,
    repositorySourceFileId: sourceFileId,
    sourcePath: SOURCE_PATH,
    targetLocale,
    status,
    provenance: "agent",
    storedFileId: status === "draft" ? null : await storeFile(targetLocale, "output"),
  });
}

async function variants() {
  const rows = await db
    .select()
    .from(schema.projectImageVariants)
    .where(eq(schema.projectImageVariants.projectId, scope.projectId));
  return Object.fromEntries(
    rows.map((row) => [row.targetLocale, [row.status, row.sourceOutdated] as const]),
  );
}

const mark = (sourceFileVersionId: string) =>
  markFileVariantsSourceOutdated({
    kind: "image",
    ...scope,
    sourcePath: SOURCE_PATH,
    repositorySourceFileId,
    sourceFileVersionId,
  });

describe("markFileVariantsSourceOutdated", () => {
  it("flags translated images and sends approved ones back to review", async () => {
    await upload("first", 1);
    await addVariant("fr-FR", "approved");
    await addVariant("de-DE", "needs_review");
    await addVariant("ja-JP", "draft");

    expect(await mark(await upload("second", 2))).toBe(2);
    expect(await variants()).toEqual({
      "fr-FR": ["needs_review", true],
      "de-DE": ["needs_review", true],
      "ja-JP": ["draft", false],
    });
  });

  it("keeps approvals when the upload asks for it or the image is locked", async () => {
    await upload("first", 1);
    await addVariant("fr-FR", "approved");
    await addVariant("de-DE", "approved");
    await mark(await upload("second", 2, true));
    expect(await variants()).toEqual({
      "fr-FR": ["approved", true],
      "de-DE": ["approved", true],
    });

    await db.insert(schema.projectContentEditorSegmentLocks).values({
      ...scope,
      externalStringId: repositorySourceFileId,
      targetLocale: "fr-FR",
    });
    await mark(await upload("third", 3));
    expect(await variants()).toEqual({
      "fr-FR": ["approved", true],
      "de-DE": ["needs_review", true],
    });
  });

  it("changes nothing for a first, identical or superseded upload", async () => {
    const first = await upload("first", 1);
    await addVariant("fr-FR", "approved");
    expect(await mark(first)).toBe(0);
    const same = await upload("first", 2);
    expect(await mark(same)).toBe(0);
    await upload("second", 3);
    expect(await mark(same)).toBe(0);
    expect(await variants()).toEqual({ "fr-FR": ["approved", false] });
  });

  it("leaves the images of the same path on another branch", async () => {
    await upload("first", 1);
    await addVariant("fr-FR", "approved", await addSourceFile("feature"));
    expect(await mark(await upload("second", 2))).toBe(0);
    expect(await variants()).toEqual({ "fr-FR": ["approved", false] });
  });
});
