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
import { testClient } from "hono/testing";
import JSZip from "jszip";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createApp } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { defaultApiKeyPermissions } from "@/api/routes/api-key/api-key.schema";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { createRepositorySourceFileVersion, createStoredFile } from "@/lib/file-storage/records";
import { recordTranslationFileImportState } from "@/lib/projects/files/translation-file-import-state";
import { runProjectTranslationBuild } from "@/lib/projects/translation-builds/project-translation-build-service";
import { upsertProjectTranslationKeysFromEntries } from "@/lib/projects/translations/project-translation-service";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";
import type {
  TranslationBuildEventData,
  TranslationFileImportEventData,
} from "@/lib/workflow/types";

import {
  cleanupPublicApiFixture,
  createPublicApiFixture,
  hashApiKey,
} from "../public-jobs/public-jobs.fixture";

const { renderTranslationFileMock, pseudoTranslateMock, enqueuedBuilds, enqueuedImports } =
  vi.hoisted(() => ({
    renderTranslationFileMock: vi.fn(),
    pseudoTranslateMock: vi.fn(),
    enqueuedBuilds: [] as TranslationBuildEventData[],
    enqueuedImports: [] as TranslationFileImportEventData[],
  }));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({
    translationFile: { render: renderTranslationFileMock },
    pseudo: { translate: pseudoTranslateMock },
  }),
}));

vi.mock("@/workflows/adapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/workflows/adapters")>()),
  createTranslationBuildQueue: () => ({
    async enqueue(event: TranslationBuildEventData) {
      enqueuedBuilds.push(event);
      return { ids: ["run_build"] };
    },
  }),
  createTranslationFileImportQueue: () => ({
    async enqueue(event: TranslationFileImportEventData) {
      enqueuedImports.push(event);
      return { ids: ["run_import"] };
    },
  }),
}));

const client = testClient<AppType>(createApp());

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  renderTranslationFileMock.mockReset();
  pseudoTranslateMock.mockReset();
  enqueuedBuilds.length = 0;
  enqueuedImports.length = 0;
  await cleanupPublicApiFixture();
});

type Project = Awaited<ReturnType<typeof createPublicApiFixture>>["project"];

const SOURCE = '{\n  "title": "Orders",\n  "about": "About"\n}\n';

async function setup(targetLocales: string[] = ["fr"], role?: OrganizationMembershipRole) {
  const fixture = await createPublicApiFixture(role ? { role } : undefined);
  await db
    .update(schema.organizationApiKeys)
    .set({ permissions: [...defaultApiKeyPermissions] })
    .where(eq(schema.organizationApiKeys.keyHash, hashApiKey(fixture.apiKey)));
  await db
    .update(schema.projects)
    .set({ targetLocales })
    .where(eq(schema.projects.id, fixture.project.id));
  return fixture;
}

async function seedSource(project: Project, sourcePath: string, source = SOURCE) {
  const storedFile = await createStoredFile({
    organizationId: project.organizationId,
    projectId: project.id,
    role: "source",
    sourceKind: "repository_file",
    filename: sourcePath.split("/").at(-1)!,
    contentType: "application/json",
    content: Buffer.from(source),
    metadata: { sourcePath },
  });
  const version = await createRepositorySourceFileVersion({ storedFile, sourcePath });
  await upsertProjectTranslationKeysFromEntries({
    organizationId: project.organizationId,
    projectId: project.id,
    repositorySourceFileId: version.repositorySourceFileId,
    entries: [
      { key: "title", text: "Orders", context: null },
      { key: "about", text: "About", context: null },
    ],
  });
}

async function addTranslation(
  project: Project,
  key: string,
  text: string,
  status: "approved" | "draft",
  targetLocale = "fr",
) {
  // Every file's key of that name.
  const translationKeys = await db
    .select({ id: schema.projectTranslationKeys.id })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.projectId, project.id),
        eq(schema.projectTranslationKeys.key, key),
      ),
    );
  await db.insert(schema.projectTranslations).values(
    translationKeys.map((translationKey) => ({
      organizationId: project.organizationId,
      projectId: project.id,
      translationKeyId: translationKey.id,
      targetLocale,
      text,
      status,
      provenance: "import" as const,
    })),
  );
}

function rendered(content: string) {
  return {
    blob: new Blob([content]),
    contentType: "application/octet-stream",
    filename: null,
    extension: null,
    warningCount: 0,
  };
}

function download(apiKey: string, projectId: string, query: Record<string, string>) {
  return client.api.v1.projects[":projectId"].translations.download.$get(
    {
      param: { projectId },
      query: query as { sourcePath: string; locale: string },
    },
    { headers: { "x-api-key": apiKey } },
  );
}

describe("public translation export options", () => {
  it("writes only approved translations with approvedOnly", async () => {
    const { apiKey, project } = await setup();
    await seedSource(project, "lang/en.json");
    await addTranslation(project, "title", "Commandes", "approved");
    await addTranslation(project, "about", "À propos", "draft");
    renderTranslationFileMock.mockResolvedValue(rendered(SOURCE));

    const all = await download(apiKey, project.id, { sourcePath: "lang/en.json", locale: "fr" });
    expect(all.status).toBe(200);
    expect(renderTranslationFileMock.mock.calls[0]![0].request.values).toEqual({
      title: "Commandes",
      about: "À propos",
    });

    const approved = await download(apiKey, project.id, {
      sourcePath: "lang/en.json",
      locale: "fr",
      approvedOnly: "true",
    });
    expect(approved.status).toBe(200);
    expect(renderTranslationFileMock.mock.calls[1]![0].request.values).toEqual({
      title: "Commandes",
    });
  });

  it("asks the writer to leave untranslated strings out of JSON", async () => {
    const { apiKey, project } = await setup();
    await seedSource(project, "lang/en.json");
    await addTranslation(project, "title", "Commandes", "approved");
    renderTranslationFileMock.mockResolvedValue(rendered('{\n  "title": "Commandes"\n}\n'));

    const response = await download(apiKey, project.id, {
      sourcePath: "lang/en.json",
      locale: "fr",
      skipUntranslatedStrings: "true",
    });

    expect(response.status).toBe(200);
    expect(renderTranslationFileMock.mock.calls[0]![0].request).toMatchObject({
      skipUntranslated: true,
    });
  });

  it("refuses skipUntranslatedStrings for formats that cannot leave strings out", async () => {
    const { apiKey, project } = await setup();
    await seedSource(project, "res/messages.properties", "title=Orders\nabout=About\n");

    const response = await download(apiKey, project.id, {
      sourcePath: "res/messages.properties",
      locale: "fr",
      skipUntranslatedStrings: "true",
    });

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      error: "skip_untranslated_strings_unsupported",
    });
    expect(renderTranslationFileMock).not.toHaveBeenCalled();
  });

  it("answers file_untranslated for a file without translations when asked to skip it", async () => {
    const { apiKey, project } = await setup();
    await seedSource(project, "lang/en.json");
    await addTranslation(project, "title", "Commandes", "draft");

    const skipped = await download(apiKey, project.id, {
      sourcePath: "lang/en.json",
      locale: "fr",
      approvedOnly: "true",
      skipUntranslatedFiles: "true",
    });
    expect(skipped.status).toBe(404);
    await expect(skipped.json()).resolves.toMatchObject({ error: "file_untranslated" });
    expect(renderTranslationFileMock).not.toHaveBeenCalled();
  });

  it("answers branch_not_found for a branch the project does not have", async () => {
    const { apiKey, project } = await setup();
    await seedSource(project, "lang/en.json");

    const response = await download(apiKey, project.id, {
      sourcePath: "lang/en.json",
      locale: "fr",
      branch: "release/9",
    });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: "branch_not_found" });
  });

  it("rejects an export flag that is not true or false", async () => {
    const { apiKey, project } = await setup();
    const response = await download(apiKey, project.id, {
      sourcePath: "lang/en.json",
      locale: "fr",
      approvedOnly: "yes",
    });
    expect(response.status).toBe(400);
  });

  it("names the download by the project's locale code mapping", async () => {
    const { apiKey, project } = await setup(["pt-BR"]);
    await db
      .update(schema.projects)
      .set({ localeCodeMapping: { "pt-BR": "pt_BR" } })
      .where(eq(schema.projects.id, project.id));
    await seedSource(project, "lang/en.json");
    await addTranslation(project, "title", "Pedidos", "approved", "pt-BR");
    renderTranslationFileMock.mockResolvedValue(rendered(SOURCE));

    const response = await download(apiKey, project.id, {
      sourcePath: "lang/en.json",
      locale: "pt-BR",
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename*=UTF-8''en-pt_BR.json",
    );
    // The writer still gets the project locale.
    expect(renderTranslationFileMock.mock.calls[0]![0].request.targetLocale).toBe("pt-BR");
  });
});

describe("public translation builds", () => {
  it("builds every file in every locale into one zip", async () => {
    const { apiKey, project } = await setup(["fr", "pt-BR"]);
    await db
      .update(schema.projects)
      .set({ localeCodeMapping: { "pt-BR": "pt_BR" } })
      .where(eq(schema.projects.id, project.id));
    await seedSource(project, "lang/en.json");
    await seedSource(project, "lang/other.json");
    await addTranslation(project, "title", "Commandes", "approved");
    renderTranslationFileMock.mockImplementation(async ({ request }) =>
      rendered(JSON.stringify({ locale: request.targetLocale })),
    );

    const created = await client.api.v1.projects[":projectId"].translations.builds.$post(
      {
        param: { projectId: project.id },
        json: {
          skipUntranslatedFiles: true,
          pathTemplate: "{{target}}/{{sourceName}}{{sourceExt}}",
        },
      },
      { headers: { "x-api-key": apiKey } },
    );
    expect(created.status).toBe(202);
    const { build } = (await created.json()) as { build: { id: string; status: string } };
    expect(build.status).toBe("queued");
    expect(enqueuedBuilds).toEqual([
      { organizationId: project.organizationId, projectId: project.id, buildId: build.id },
    ]);

    const notReady = await client.api.v1.projects[":projectId"].translations.builds[
      ":buildId"
    ].download.$get(
      { param: { projectId: project.id, buildId: build.id } },
      { headers: { "x-api-key": apiKey } },
    );
    expect(notReady.status).toBe(409);

    await expect(runProjectTranslationBuild(enqueuedBuilds[0]!)).resolves.toBe("finished");

    const status = await client.api.v1.projects[":projectId"].translations.builds[":buildId"].$get(
      { param: { projectId: project.id, buildId: build.id } },
      { headers: { "x-api-key": apiKey } },
    );
    expect(status.status).toBe(200);
    const finished = ((await status.json()) as { build: Record<string, unknown> }).build;
    expect(finished).toMatchObject({
      status: "finished",
      progress: { total: 4, done: 4 },
      fileCount: 2,
    });
    // pt-BR has no translation at all, so both files are skipped there.
    expect(finished.skipped).toEqual([
      { sourcePath: "lang/en.json", locale: "pt-BR", reason: "file_untranslated" },
      { sourcePath: "lang/other.json", locale: "pt-BR", reason: "file_untranslated" },
    ]);

    const archive = await client.api.v1.projects[":projectId"].translations.builds[
      ":buildId"
    ].download.$get(
      { param: { projectId: project.id, buildId: build.id } },
      { headers: { "x-api-key": apiKey } },
    );
    expect(archive.status).toBe(200);
    expect(archive.headers.get("content-type")).toBe("application/zip");
    const zip = await JSZip.loadAsync(await archive.arrayBuffer());
    expect(
      Object.keys(zip.files)
        .filter((name) => !zip.files[name]!.dir)
        .sort(),
    ).toEqual(["fr/en.json", "fr/other.json"]);
  });

  it("keeps both files when two locales resolve to the same zip path", async () => {
    const { apiKey, project } = await setup(["fr", "pt-BR"]);
    // Stored before mappings were checked: both locales write to one folder.
    await db
      .update(schema.projects)
      .set({ localeCodeMapping: { fr: "shared", "pt-BR": "shared" } })
      .where(eq(schema.projects.id, project.id));
    await seedSource(project, "lang/en.json");
    renderTranslationFileMock.mockImplementation(async ({ request }) =>
      rendered(JSON.stringify({ locale: request.targetLocale })),
    );

    const created = await client.api.v1.projects[":projectId"].translations.builds.$post(
      { param: { projectId: project.id }, json: {} },
      { headers: { "x-api-key": apiKey } },
    );
    expect(created.status).toBe(202);
    const { build } = (await created.json()) as { build: { id: string } };
    await expect(runProjectTranslationBuild(enqueuedBuilds[0]!)).resolves.toBe("finished");

    const archive = await client.api.v1.projects[":projectId"].translations.builds[
      ":buildId"
    ].download.$get(
      { param: { projectId: project.id, buildId: build.id } },
      { headers: { "x-api-key": apiKey } },
    );
    const zip = await JSZip.loadAsync(await archive.arrayBuffer());
    const names = Object.keys(zip.files)
      .filter((name) => !zip.files[name]!.dir)
      .sort();
    expect(names).toEqual(["pt-BR/lang/en.json", "shared/lang/en.json"]);
  });

  it("refuses a locale the project does not translate into", async () => {
    const { apiKey, project } = await setup();
    await seedSource(project, "lang/en.json");
    const response = await client.api.v1.projects[":projectId"].translations.builds.$post(
      { param: { projectId: project.id }, json: { locales: ["de"] } },
      { headers: { "x-api-key": apiKey } },
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "locale_not_in_project" });
    expect(enqueuedBuilds).toHaveLength(0);
  });
});

describe("pseudo-translation builds", () => {
  const post = (apiKey: string, projectId: string, body: object) =>
    createApp().request(`/api/v1/projects/${encodeURIComponent(projectId)}/translations/builds`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "x-api-key": apiKey, "Content-Type": "application/json" },
    });

  it("fills every string from its source text, whatever is translated or approved", async () => {
    const { apiKey, project } = await setup([]);
    await db
      .update(schema.projects)
      .set({
        sourceLocale: "en-US",
        deliveryRequirement: "two_reviews",
        placeholderPatterns: ["__[A-Z]+__"],
      })
      .where(eq(schema.projects.id, project.id));
    await seedSource(project, "lang/en.json");
    await db
      .update(schema.projectTranslationKeys)
      .set({ isHidden: true })
      .where(
        and(
          eq(schema.projectTranslationKeys.projectId, project.id),
          eq(schema.projectTranslationKeys.key, "about"),
        ),
      );
    pseudoTranslateMock.mockImplementation(async ({ texts }: { texts: string[] }) => ({
      texts: texts.map((text) => `[${text}]`),
    }));
    renderTranslationFileMock.mockResolvedValue(rendered("{}"));

    const created = await post(apiKey, project.id, {
      approvedOnly: true,
      skipUntranslatedStrings: true,
      skipUntranslatedFiles: true,
      pseudo: true,
      locales: ["en-XA", "en-XB"],
    });
    expect(created.status).toBe(202);
    await expect(created.json()).resolves.toMatchObject({
      build: { locales: ["en-XA", "en-XB"], pseudo: true },
    });

    await expect(runProjectTranslationBuild(enqueuedBuilds[0]!)).resolves.toBe("finished");
    expect(pseudoTranslateMock).toHaveBeenCalledTimes(2);
    expect(pseudoTranslateMock).toHaveBeenCalledWith(
      {
        locale: "en-XA",
        sourcePath: "lang/en.json",
        placeholderPatterns: ["__[A-Z]+__"],
        texts: ["Orders"],
      },
      expect.anything(),
    );
    const { request } = renderTranslationFileMock.mock.calls[0]![0];
    expect(request).toMatchObject({
      targetLocale: "en-XA",
      values: { title: "[Orders]", about: "About" },
    });
    expect(request).not.toHaveProperty("skipUntranslated");
    const saved = await db
      .select()
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.projectId, project.id));
    expect(saved).toEqual([]);
  });

  it("builds en-XC by default, and refuses real languages and locales of the project", async () => {
    const { apiKey, project } = await setup(["fr", "en-XB"]);
    await seedSource(project, "lang/en.json");

    const taken = await post(apiKey, project.id, { pseudo: true, locales: ["en-XB"] });
    expect(taken.status).toBe(400);
    await expect(taken.json()).resolves.toMatchObject({ error: "pseudo_locale_in_project" });

    for (const body of [
      { pseudo: true, locales: ["fr"] },
      { pseudo: true, locales: ["en-XA", "../en-XA"] },
      { pseudo: true, locales: ["en-XE"] },
    ]) {
      expect((await post(apiKey, project.id, body)).status).toBe(400);
    }
    expect(enqueuedBuilds).toHaveLength(0);

    const created = await post(apiKey, project.id, { pseudo: true });
    await expect(created.json()).resolves.toMatchObject({ build: { locales: ["en-XC"] } });
  });
});

describe("public translation imports", () => {
  it("queues an import of a translated file in the project's locale spelling", async () => {
    const { apiKey, project } = await setup(["pt-BR"]);
    await seedSource(project, "lang/en.json");

    const form = new FormData();
    form.set("sourcePath", "lang/en.json");
    form.set("locale", "pt_br");
    form.set("file", new File(['{"title":"Pedidos"}'], "pt-BR.json", { type: "application/json" }));
    const response = await createApp().request(
      `/api/v1/projects/${encodeURIComponent(project.id)}/translations/imports`,
      { method: "POST", body: form, headers: { "x-api-key": apiKey } },
    );

    expect(response.status).toBe(202);
    const body = (await response.json()) as { import: { id: string; locale: string } };
    expect(body.import).toMatchObject({ status: "queued", locale: "pt-BR" });
    expect(enqueuedImports).toEqual([
      expect.objectContaining({
        projectId: project.id,
        storedFileId: body.import.id,
        sourcePath: "lang/en.json",
        targetLocale: "pt-BR",
        branchName: "main",
        importStatus: "needs_review",
      }),
    ]);

    const readImport = async () => {
      const response = await client.api.v1.projects[":projectId"].translations.imports[
        ":importId"
      ].$get(
        { param: { projectId: project.id, importId: body.import.id } },
        { headers: { "x-api-key": apiKey } },
      );
      expect(response.status).toBe(200);
      return ((await response.json()) as { import: Record<string, unknown> }).import;
    };
    expect(await readImport()).toMatchObject({ status: "queued", state: { status: "queued" } });

    // `hl sync push --wait` reads `status`, and waits only while it is `queued` or `running`.
    const imported = { status: "imported", imported: 1, empty: 0, unmatched: 0 } as const;
    const failed = { status: "failed", error: "import_failed" } as const;
    for (const [state, progress] of [
      [{ status: "waiting_for_source" }, { status: "queued", error: null }],
      [{ status: "importing" }, { status: "running", error: null }],
      [imported, { status: "imported", error: null }],
      [failed, { status: "failed", error: "import_failed" }],
    ] as const) {
      await recordTranslationFileImportState({
        organizationId: project.organizationId,
        storedFileId: body.import.id,
        state,
      });
      expect(await readImport()).toMatchObject({ ...progress, state });
    }
  });

  async function importWith(
    apiKey: string,
    project: Project,
    fields: Record<string, string>,
  ): Promise<Response> {
    const form = new FormData();
    form.set("sourcePath", "lang/en.json");
    form.set("locale", "fr");
    form.set("file", new File(['{"title":"Commandes"}'], "fr.json", { type: "application/json" }));
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    return createApp().request(
      `/api/v1/projects/${encodeURIComponent(project.id)}/translations/imports`,
      { method: "POST", body: form, headers: { "x-api-key": apiKey } },
    );
  }

  it("lets an approver replace approved translations", async () => {
    const { apiKey, project } = await setup();
    await seedSource(project, "lang/en.json");

    const response = await importWith(apiKey, project, {
      status: "approve_changed",
      overwriteApproved: "true",
    });

    expect(response.status).toBe(202);
    expect(enqueuedImports).toEqual([
      expect.objectContaining({
        importStatus: "approve_changed",
        protections: { allowEqualToSource: false, overwriteApproved: true },
      }),
    ]);
  });

  it("refuses to replace approved translations for someone who may not approve", async () => {
    const { apiKey, project, user } = await setup(["fr"], "developer");
    // A developer reaches the project through its team, as in a real workspace.
    await ensureDefaultWorkspaceTeamMembership({
      organizationId: project.organizationId,
      userId: user.id,
    });
    await seedSource(project, "lang/en.json");

    const refused = await importWith(apiKey, project, { overwriteApproved: "true" });

    expect(refused.status).toBe(403);
    await expect(refused.json()).resolves.toMatchObject({ error: "overwrite_approved_forbidden" });
    expect(enqueuedImports).toHaveLength(0);

    // Without the option the same person still imports, for review only.
    const allowed = await importWith(apiKey, project, { status: "approved" });
    expect(allowed.status).toBe(202);
    expect(enqueuedImports).toEqual([
      expect.objectContaining({
        importStatus: "needs_review",
        protections: { allowEqualToSource: false, overwriteApproved: false },
      }),
    ]);
  });

  it("answers source_file_not_found for a file the project does not have", async () => {
    const { apiKey, project } = await setup();
    const form = new FormData();
    form.set("sourcePath", "lang/missing.json");
    form.set("locale", "fr");
    form.set("file", new File(["{}"], "fr.json", { type: "application/json" }));
    const response = await createApp().request(
      `/api/v1/projects/${encodeURIComponent(project.id)}/translations/imports`,
      { method: "POST", body: form, headers: { "x-api-key": apiKey } },
    );
    expect(response.status).toBe(404);
    expect(enqueuedImports).toHaveLength(0);
  });
});

describe("a key limited to some of the project's languages", () => {
  it("downloads, builds and imports only those languages", async () => {
    const { apiKey, project, user } = await setup(["fr", "de"], "reviewer");
    await ensureDefaultWorkspaceTeamMembership({
      organizationId: project.organizationId,
      userId: user.id,
    });
    await seedSource(project, "lang/en.json");
    renderTranslationFileMock.mockImplementation(async () => rendered(SOURCE));
    const base = `/api/v1/projects/${encodeURIComponent(project.id)}/translations`;
    const send = (path: string, init: RequestInit = {}) =>
      createApp().request(`${base}${path}`, {
        ...init,
        headers: { ...(init.headers as Record<string, string>), "x-api-key": apiKey },
      });
    const build = (body: object) =>
      send("/builds", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const importInto = (locale: string) => {
      const form = new FormData();
      form.set("sourcePath", "lang/en.json");
      form.set("locale", locale);
      form.set("file", new File(['{"title":"X"}'], "x.json", { type: "application/json" }));
      return send("/imports", { method: "POST", body: form });
    };

    // Started while the team still had every language.
    const both = await build({});
    expect(both.status).toBe(202);
    const { build: bothBuild } = (await both.json()) as { build: { id: string } };
    await runProjectTranslationBuild(enqueuedBuilds[0]!);
    await db
      .update(schema.projects)
      .set({ owningTeamLocales: ["fr"] })
      .where(eq(schema.projects.id, project.id));
    enqueuedBuilds.length = 0;

    for (const refused of [
      await download(apiKey, project.id, { sourcePath: "lang/en.json", locale: "de" }),
      await build({ locales: ["de"] }),
      await build({ locales: ["fr", "de"] }),
      await build({}),
      await send(`/builds/${bothBuild.id}`),
      await send(`/builds/${bothBuild.id}/download`),
      await importInto("de"),
    ]) {
      expect(refused.status).toBe(403);
      await expect(refused.json()).resolves.toMatchObject({ error: "locale_forbidden" });
    }
    expect(enqueuedBuilds).toHaveLength(0);
    expect(enqueuedImports).toHaveLength(0);

    expect(
      (await download(apiKey, project.id, { sourcePath: "lang/en.json", locale: "fr" })).status,
    ).toBe(200);
    expect((await build({ locales: ["fr"] })).status).toBe(202);
    // A pseudo-translation has only source text, which people of any language read.
    const pseudo = await build({ pseudo: true });
    expect(pseudo.status).toBe(202);
    const { build: pseudoBuild } = (await pseudo.json()) as { build: { id: string } };
    expect((await send(`/builds/${pseudoBuild.id}`)).status).toBe(200);
    expect((await importInto("fr")).status).toBe(202);
  });
});
