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
import { afterEach, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { db, schema } from "@/lib/database/client";
import { createRepositorySourceFileVersion } from "@/lib/file-storage/records";

import { loadYamlSourceLocaleRoot } from "./yaml-source-locale-root";

const { cleanup, createStoredProjectFixture } = createProjectTestFixture();

afterEach(cleanup);

const SOURCE_PATH = "config/locales/en.yml";

/** A project in en-US whose YAML file has these keys. */
async function createYamlFile(keys: string[]) {
  const { project } = await createStoredProjectFixture();
  const scope = { organizationId: project.organizationId, projectId: project.id };
  await db
    .update(schema.projects)
    .set({ sourceLocale: "en-US" })
    .where(eq(schema.projects.id, project.id));
  const storedFile = await insertStoredSourceFile({
    ...scope,
    filename: "en.yml",
    contentType: "application/yaml",
    sourceKind: "repository_file",
    metadata: { sourcePath: SOURCE_PATH },
  });
  const version = await createRepositorySourceFileVersion({
    storedFile,
    sourcePath: SOURCE_PATH,
    sourceHash: randomUUID(),
    uploadSurface: "test",
  });
  await db.insert(schema.projectTranslationKeys).values(
    keys.map((key) => ({
      ...scope,
      repositorySourceFileId: version.repositorySourceFileId,
      sourceFileVersionId: version.id,
      key,
      sourceText: key,
      normalizedSourceText: key,
    })),
  );
  return { ...scope, sourcePath: SOURCE_PATH };
}

describe("loadYamlSourceLocaleRoot", () => {
  it.each([
    ["the only root when it names the source locale", ["en.title", "en.days[0]"], "en"],
    ["null when the file has another root too", ["en.title", "home.title"], null],
    ["null when the only root is not the source locale", ["home.title"], null],
  ])("gives %s", async (_name, keys, expected) => {
    expect(await loadYamlSourceLocaleRoot(await createYamlFile(keys))).toBe(expected);
  });

  it("gives null for a file the project does not have", async () => {
    const file = await createYamlFile(["en.title"]);
    expect(await loadYamlSourceLocaleRoot({ ...file, sourcePath: "other.yml" })).toBeNull();
  });
});
