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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/activity-log/file-segment-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/activity-log/file-segment-events")>()),
  enqueueFileJobAgentTranslationActivities: vi.fn(async () => []),
}));

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";

import { persistFileJobTranslations } from "./project-translation-service";

const projectFixture = createProjectTestFixture();

afterEach(async () => {
  await projectFixture.cleanup();
});

describe("file jobs on keys ingest trimmed", () => {
  it("saves a gettext string whose msgid ends in a line break, and names it as the job does", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "po/en.po",
        branchName: "main",
      })
      .returning({ id: schema.repositorySourceFiles.id });
    await db.insert(schema.projectTranslationKeys).values({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: file!.id,
      key: "Done",
      sourceText: "Done\n",
      normalizedSourceText: "Done",
    });
    const jobId = `job_${randomUUID()}`;
    await db.insert(schema.jobs).values({
      id: jobId,
      organizationId: organization.id,
      projectId: project.id,
      kind: "translation",
      status: "running",
      inputPayload: {},
    });

    const result = await persistFileJobTranslations({
      organizationId: organization.id,
      projectId: project.id,
      jobId,
      sourcePath: "po/en.po",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: { "Done\n": "Done\n", "Gone\n": "Gone\n" },
      targetEntries: { "Done\n": "Fini\n", "Gone\n": "Parti\n" },
      approvedKeys: ["Done\n"],
      fileKeyByStoredKey: { Done: "Done\n", Gone: "Gone\n" },
    });

    expect(result).toEqual({ matchedKeyCount: 1, unsavedKeys: ["Gone\n"] });
    expect(
      await db
        .select({
          text: schema.projectTranslations.text,
          status: schema.projectTranslations.status,
        })
        .from(schema.projectTranslations)
        .where(eq(schema.projectTranslations.projectId, project.id)),
    ).toEqual([{ text: "Fini\n", status: "approved" }]);
  });
});
