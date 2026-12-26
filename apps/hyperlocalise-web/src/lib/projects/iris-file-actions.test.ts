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

import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { err, ok } from "@/lib/primitives/result/results";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

const mocks = vi.hoisted(() => ({ loadProjectTranslationFileDownload: vi.fn() }));

vi.mock("@/lib/projects/files/project-translation-file-download", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@/lib/projects/files/project-translation-file-download")
  >()),
  loadProjectTranslationFileDownload: mocks.loadProjectTranslationFileDownload,
}));

import { runIrisProjectAction } from "./iris-project-actions";

const fixture = createAuthTestFixture();
const enqueue = vi.fn(async () => ({ ids: ["run_1"] }));
const run = (action: string, payload: Record<string, unknown>) =>
  runIrisProjectAction(action, payload, {
    translationBuildQueue: { enqueue },
    projectContentSyncQueue: { enqueue },
    origin: "https://app.example",
  });

/** A native project with two locales and `locales/en.json`, and the person who asks. */
async function seedProject() {
  const created = await fixture.createLocalWorkosIdentity();
  const team = await ensureDefaultWorkspaceTeam(created.organization.id);
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      identifier: uniqueTestProjectIdentifier(),
      organizationId: created.organization.id,
      teamId: team.id,
      createdByUserId: created.user.id,
      name: "Iris files",
      description: "",
      translationContext: "",
      source: "native",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE"],
    })
    .returning();
  await addFile(created.organization.id, project!.id, "locales/en.json");
  return {
    ...created,
    project: project!,
    payload: {
      organizationId: created.organization.id,
      userId: created.user.id,
      projectId: project!.id,
      sourcePath: "locales/en.json",
    },
  };
}

type Seeded = Awaited<ReturnType<typeof seedProject>>;

async function addFile(organizationId: string, projectId: string, sourcePath: string) {
  await db
    .insert(schema.repositorySourceFiles)
    .values({ organizationId, projectId, sourcePath, branchName: "main" });
}

async function filePaths(projectId: string) {
  const files = await db
    .select({ sourcePath: schema.repositorySourceFiles.sourcePath })
    .from(schema.repositorySourceFiles)
    .where(eq(schema.repositorySourceFiles.projectId, projectId));
  return files.map((file) => file.sourcePath).toSorted();
}

/** Makes the person a translator in an owning team that has French only. */
async function limitToFrench(seeded: Seeded) {
  await db
    .update(schema.organizationMemberships)
    .set({ role: "translator" })
    .where(
      and(
        eq(schema.organizationMemberships.organizationId, seeded.organization.id),
        eq(schema.organizationMemberships.userId, seeded.user.id),
      ),
    );
  await db
    .insert(schema.teamMemberships)
    .values({ teamId: seeded.project.teamId!, userId: seeded.user.id, role: "member" })
    .onConflictDoNothing();
  await db
    .update(schema.projects)
    .set({ owningTeamLocales: ["fr-FR"] })
    .where(eq(schema.projects.id, seeded.project.id));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.loadProjectTranslationFileDownload.mockResolvedValue(
    ok({ content: new TextEncoder().encode("{}"), filename: "en-fr-FR.json" }),
  );
});

afterEach(async () => {
  await fixture.cleanup();
});

describe("download_file", () => {
  it("gives the file the web app gives, with the options people chose", async () => {
    const { payload } = await seedProject();

    const result = await run("download_file", {
      ...payload,
      locale: "fr-FR",
      approvedOnly: true,
      skipUntranslatedFiles: true,
    });

    expect(result).toEqual({
      status: 200,
      body: {
        result: {
          filename: "en-fr-FR.json",
          contentBase64: Buffer.from("{}").toString("base64"),
        },
      },
    });
    expect(mocks.loadProjectTranslationFileDownload).toHaveBeenCalledWith(
      expect.objectContaining({
        sourcePath: "locales/en.json",
        locale: "fr-FR",
        branchName: "main",
        pseudo: false,
        approvedOnly: true,
        skipUntranslatedStrings: false,
        skipUntranslatedFiles: true,
      }),
    );
  });

  it("reads a saved file that streams from storage", async () => {
    mocks.loadProjectTranslationFileDownload.mockResolvedValue(
      ok({ content: new Response("PDF").body, filename: "guide-fr-FR.pdf" }),
    );
    const { payload } = await seedProject();

    const result = await run("download_file", { ...payload, locale: "fr-FR" });

    expect(result.body).toEqual({
      result: {
        filename: "guide-fr-FR.pdf",
        contentBase64: Buffer.from("PDF").toString("base64"),
      },
    });
  });

  it("refuses a branch the project doesn't have instead of giving the default one", async () => {
    const { payload } = await seedProject();

    const result = await run("download_file", { ...payload, locale: "fr-FR", branch: "gone" });

    expect(result).toMatchObject({ status: 404, body: { error: "branch_not_found" } });
    expect(mocks.loadProjectTranslationFileDownload).not.toHaveBeenCalled();
  });

  it("takes a pseudo-locale only for a pseudo-translation", async () => {
    const { payload } = await seedProject();

    expect(await run("download_file", { ...payload, locale: "en-XA", pseudo: true })).toMatchObject(
      { status: 200 },
    );
    expect(await run("download_file", { ...payload, locale: "fr-FR", pseudo: true })).toMatchObject(
      { status: 400, body: { error: "invalid_request_body" } },
    );
  });

  it.each([
    [{ code: "translations_not_found" }, 404, "translation_not_found"],
    [{ code: "translation_file_unavailable" }, 422, "translation_file_unavailable"],
    [{ code: "file_untranslated" }, 404, "file_untranslated"],
    [
      { code: "export_failed", errorCode: "lottie_export_failed", message: "No" },
      500,
      "lottie_export_failed",
    ],
  ])("says why it can't be downloaded: %o", async (error, status, code) => {
    mocks.loadProjectTranslationFileDownload.mockResolvedValue(err(error));
    const { payload } = await seedProject();

    const result = await run("download_file", { ...payload, locale: "fr-FR" });

    expect(result).toMatchObject({ status, body: { error: code } });
  });

  it("refuses a language outside the owning team's limit", async () => {
    const seeded = await seedProject();
    await limitToFrench(seeded);

    expect(await run("download_file", { ...seeded.payload, locale: "de-DE" })).toMatchObject({
      status: 403,
      body: { error: "project_grant_forbidden" },
    });
    expect(await run("download_file", { ...seeded.payload, locale: "fr-FR" })).toMatchObject({
      status: 200,
    });
  });
});

describe("translation builds", () => {
  const buildOf = (result: Awaited<ReturnType<typeof run>>) =>
    (result.body.result as { build: { id: string; locales: string[]; status: string } }).build;

  it("starts a zip and says where it stands", async () => {
    const { payload, project } = await seedProject();

    const started = await run("translation_build_create", {
      ...payload,
      sourcePaths: ["locales/en.json"],
    });

    expect(started.status).toBe(202);
    const build = buildOf(started);
    expect(build).toMatchObject({ status: "queued", locales: ["fr-FR", "de-DE"] });
    expect(enqueue).toHaveBeenCalledWith({
      organizationId: payload.organizationId,
      projectId: project.id,
      buildId: build.id,
    });
    const read = await run("translation_build_get", { ...payload, buildId: build.id });
    expect(buildOf(read).id).toBe(build.id);
    expect(await run("translation_build_archive", { ...payload, buildId: build.id })).toMatchObject(
      { status: 409, body: { error: "build_not_finished" } },
    );
  });

  it("marks a zip that could not be started as failed", async () => {
    enqueue.mockRejectedValueOnce(new Error("queue down"));
    const { payload, project } = await seedProject();

    const started = await run("translation_build_create", payload);

    expect(started).toMatchObject({ status: 503, body: { error: "build_not_started" } });
    const [build] = await db
      .select()
      .from(schema.projectTranslationBuilds)
      .where(eq(schema.projectTranslationBuilds.projectId, project.id));
    expect(build).toMatchObject({ status: "failed", error: "build_not_started" });
  });

  it("holds people to their languages and to the zips they started", async () => {
    const seeded = await seedProject();
    const everyone = buildOf(await run("translation_build_create", seeded.payload));
    await db
      .update(schema.projectTranslationBuilds)
      .set({ createdByUserId: null })
      .where(eq(schema.projectTranslationBuilds.id, everyone.id));
    await limitToFrench(seeded);

    expect(
      await run("translation_build_create", { ...seeded.payload, locales: ["de-DE"] }),
    ).toMatchObject({ status: 403 });
    const own = buildOf(await run("translation_build_create", seeded.payload));
    expect(own.locales).toEqual(["fr-FR"]);
    expect(
      await run("translation_build_get", { ...seeded.payload, buildId: own.id }),
    ).toMatchObject({ status: 200 });
    expect(
      await run("translation_build_get", { ...seeded.payload, buildId: everyone.id }),
    ).toMatchObject({ status: 404 });
  });

  it("refuses a file or a locale the project doesn't have", async () => {
    const { payload } = await seedProject();

    expect(
      await run("translation_build_create", { ...payload, sourcePaths: ["gone.json"] }),
    ).toMatchObject({ status: 404, body: { error: "source_file_not_found" } });
    expect(await run("translation_build_create", { ...payload, locales: ["ja-JP"] })).toMatchObject(
      { status: 400, body: { error: "locale_not_in_project" } },
    );
  });
});

describe("delete_file and move_file", () => {
  it("deletes only the file it names", async () => {
    const { payload, project } = await seedProject();
    await addFile(payload.organizationId, project.id, "locales/home.json");

    expect(await run("delete_file", payload)).toMatchObject({ status: 200 });
    expect(await filePaths(project.id)).toEqual(["locales/home.json"]);
    expect(await run("delete_file", payload)).toMatchObject({
      status: 404,
      body: { error: "source_file_not_found" },
    });
  });

  it("moves a file, and refuses a path that is taken or has another format", async () => {
    const { payload, project } = await seedProject();
    await addFile(payload.organizationId, project.id, "locales/home.json");
    const move = (newSourcePath: string) => run("move_file", { ...payload, newSourcePath });

    expect(await move("locales/home.json")).toMatchObject({
      status: 409,
      body: { error: "source_path_taken" },
    });
    expect(await move("locales/en.yaml")).toMatchObject({
      status: 400,
      body: { error: "source_path_format_mismatch" },
    });
    expect(await move("app/en.json")).toEqual({
      status: 200,
      body: { result: { file: { sourcePath: "app/en.json" } } },
    });
    expect(await filePaths(project.id)).toEqual(["app/en.json", "locales/home.json"]);
  });

  it("changes nothing on a protected branch or for a translator", async () => {
    const seeded = await seedProject();
    // A first write makes the default branch.
    await run("move_file", { ...seeded.payload, newSourcePath: "locales/en.json" });
    await db
      .update(schema.projectBranches)
      .set({ isProtected: true })
      .where(eq(schema.projectBranches.projectId, seeded.project.id));

    expect(await run("delete_file", seeded.payload)).toMatchObject({
      status: 409,
      body: { error: "protected_branch" },
    });
    await limitToFrench(seeded);
    expect(await run("delete_file", seeded.payload)).toMatchObject({ status: 403 });
    expect(await filePaths(seeded.project.id)).toEqual(["locales/en.json"]);
  });
});
