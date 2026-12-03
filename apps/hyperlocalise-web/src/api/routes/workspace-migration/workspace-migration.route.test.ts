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
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { app } from "@/api/app";
import type { WorkosAuthIdentity } from "@/api/auth/workos";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import type { AppType } from "@/api/typed-app";
import { db, schema } from "@/lib/database/client";
import { err, ok } from "@/lib/primitives/result/results";
import {
  finishProjectMigration,
  importMigrationSourceFile,
  importMigrationTranslation,
  nativeBranchNames,
  prepareProjectMigration,
  startMigrationTranslations,
} from "@/lib/projects/migration/workspace-migration-service";
import type {
  TmsMigrationFile,
  TmsProjectMigrationSource,
} from "@/lib/providers/contracts/tms-project-migration";

const mocks = vi.hoisted(() => ({
  resolveApiAuthContextFromSession: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
  enqueueMigration: vi.fn(async (_event: unknown) => ({ ids: ["run_migration"] })),
  uploadSourceFile: vi.fn(),
  createStoredFile: vi.fn(async () => ({ id: "stored_translation" })),
  source: null as TmsProjectMigrationSource | null,
  resolveSecret: vi.fn(async () => "test-secret"),
  limitError: null as null | { code: string },
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return { ...actual, resolveApiAuthContextFromSession: mocks.resolveApiAuthContextFromSession };
});

vi.mock("@/workflows/adapters", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/workflows/adapters")>();
  return {
    ...actual,
    createProjectMigrationQueue: () => ({ enqueue: mocks.enqueueMigration }),
  };
});

vi.mock("@/lib/providers/adapters/tms-provider-registry", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/providers/adapters/tms-provider-registry")>();
  return {
    ...actual,
    getTmsProvider: (kind: Parameters<typeof actual.getTmsProvider>[0]) => {
      const provider = actual.getTmsProvider(kind);
      return Object.assign(Object.create(provider), { projectMigration: () => mocks.source });
    },
  };
});

vi.mock("@/lib/providers/shared/tms-provider-content", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/providers/shared/tms-provider-content")>();
  return { ...actual, resolveExternalTmsSecretMaterialForActor: mocks.resolveSecret };
});

vi.mock("@/lib/projects/files/source-file-upload-service", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/projects/files/source-file-upload-service")>();
  return { ...actual, uploadSourceFile: mocks.uploadSourceFile };
});

vi.mock("@/lib/file-storage/records", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/file-storage/records")>();
  return { ...actual, createStoredFile: mocks.createStoredFile };
});

vi.mock("@/lib/billing/workspace-resource-limits", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/billing/workspace-resource-limits")>();
  return {
    ...actual,
    withWorkspaceResourceLimit: async (_input: unknown, fn: (tx: unknown) => Promise<unknown>) =>
      mocks.limitError ? err(mocks.limitError) : ok(await db.transaction((tx) => fn(tx))),
  };
});

const client = testClient<AppType>(app);
const fixture = createAuthTestFixture();
const migrations = client.api.orgs[":organizationSlug"].migrations;

const files: TmsMigrationFile[] = [
  {
    externalFileId: "1",
    sourcePath: "locales/app.json",
    filename: "app.json",
    branch: null,
    format: "json",
  },
  {
    externalFileId: "2",
    sourcePath: "app.json",
    filename: "app.json",
    branch: "release/2.0",
    format: "json",
  },
  {
    externalFileId: "3",
    sourcePath: "design.sketch",
    filename: "design.sketch",
    branch: null,
    format: "sketch",
  },
];

function fakeSource(): TmsProjectMigrationSource {
  const project = {
    externalProjectId: "42",
    name: "Website",
    description: "Marketing site",
    sourceLocale: "en",
    targetLocales: ["en", "fr", "de"],
    lastActivityAt: null,
  };
  return {
    listProjects: vi.fn(async () => [project]),
    getInventory: vi.fn(async () => ({ project, branches: ["release/2.0"], files })),
    downloadSourceFile: vi.fn(async () => new TextEncoder().encode('{"hello":"Hello"}')),
    downloadTranslationFile: vi.fn(async (_scope, _file, locale) =>
      locale === "fr" ? new TextEncoder().encode('{"hello":"Bonjour"}') : null,
    ),
  };
}

function param(identity: WorkosAuthIdentity) {
  return { organizationSlug: identity.organization.slug ?? "missing-slug" };
}

async function headers(identity: WorkosAuthIdentity) {
  return { headers: await fixture.authHeadersFor(identity) };
}

async function connect(identity: WorkosAuthIdentity) {
  const context = await fixture.authContextFor(identity);
  const organizationId = context.organization.localOrganizationId;
  await db.insert(schema.organizationExternalTmsProviderCredentials).values({
    organizationId,
    providerKind: "crowdin",
    displayName: "Old platform",
    authMode: "pat",
    encryptionAlgorithm: "aes-256-gcm",
    ciphertext: "x",
    iv: "x",
    authTag: "x",
    maskedSecretSuffix: "1234",
  });
  return { organizationId, userId: context.user.localUserId };
}

describe("workspaceMigrationRoutes", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    vi.clearAllMocks();
    mocks.source = null;
    mocks.limitError = null;
    mocks.resolveSecret.mockImplementation(async () => "test-secret");
    await fixture.cleanup();
  });

  it("asks for a connection before anything can move", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    const response = await migrations.projects.$get({ param: param(admin) }, await headers(admin));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "migration_not_connected" });
  });

  it("says when the connected platform cannot export projects yet", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    await connect(admin);
    const response = await migrations.projects.$get({ param: param(admin) }, await headers(admin));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "migration_unsupported" });
  });

  it("keeps the page to workspace managers", async () => {
    const developer = fixture.createWorkosIdentityWithRole("developer");
    const response = await migrations.$get({ param: param(developer) }, await headers(developer));
    expect(response.status).toBe(403);
  });

  it("lists, previews and starts a project move, refusing a second active move", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    await connect(admin);
    mocks.source = fakeSource();

    const listed = await migrations.projects.$get({ param: param(admin) }, await headers(admin));
    expect(listed.status).toBe(200);
    expect(await listed.json()).toMatchObject({
      connection: { displayName: "Old platform" },
      projects: [{ externalProjectId: "42", name: "Website", latestMigration: null }],
    });

    const preview = await migrations.projects[":externalProjectId"].preview.$get(
      { param: { ...param(admin), externalProjectId: "42" } },
      await headers(admin),
    );
    expect(await preview.json()).toMatchObject({
      preview: { fileCount: 2, unsupportedFileCount: 1, branchFileCount: 1 },
    });

    const started = await migrations.projects.$post(
      {
        param: param(admin),
        json: { externalProjectIds: ["42"], includeBranches: true },
      },
      await headers(admin),
    );
    expect(started.status).toBe(202);
    const body = (await started.json()) as {
      migrations: Array<{ id: string; status: string }>;
      skippedExternalIds: string[];
    };
    expect(body.migrations).toHaveLength(1);
    expect(body.migrations[0]?.status).toBe("queued");
    expect(mocks.enqueueMigration).toHaveBeenCalledWith(
      expect.objectContaining({ migrationId: body.migrations[0]?.id }),
    );

    const again = await migrations.projects.$post(
      {
        param: param(admin),
        json: { externalProjectIds: ["42"], includeBranches: true },
      },
      await headers(admin),
    );
    expect(await again.json()).toMatchObject({ migrations: [], skippedExternalIds: ["42"] });
  });

  it("runs a move into a native project and records what did not come across", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    const { organizationId } = await connect(admin);
    mocks.source = fakeSource();
    const started = await migrations.projects.$post(
      {
        param: param(admin),
        json: { externalProjectIds: ["42"], includeBranches: true },
      },
      await headers(admin),
    );
    const migrationId = ((await started.json()) as { migrations: Array<{ id: string }> })
      .migrations[0]!.id;
    const event = { organizationId, migrationId };

    const plan = await prepareProjectMigration(event);
    expect(plan?.locales).toEqual(["fr", "de"]);
    expect(plan?.files.map((file) => [file.sourcePath, file.nativeBranch])).toEqual([
      ["locales/app.json", null],
      ["app.json", "release/2.0"],
    ]);
    const [project] = await db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.id, plan!.projectId));
    expect(project).toMatchObject({
      source: "native",
      name: "Website",
      sourceLocale: "en",
      targetLocales: ["fr", "de"],
      providerMetadata: { migratedFrom: { externalProjectId: "42", migrationId } },
    });
    const branches = await db
      .select({ name: schema.projectBranches.name })
      .from(schema.projectBranches)
      .where(eq(schema.projectBranches.projectId, plan!.projectId));
    expect(branches.map((branch) => branch.name).sort()).toEqual(["main", "release/2.0"]);

    // Preparing again (a retried step) reuses the same project.
    expect((await prepareProjectMigration(event))?.projectId).toBe(plan!.projectId);

    mocks.uploadSourceFile
      .mockResolvedValueOnce(
        ok({ destination: "native", file: { id: "f1", sourceFileVersionId: "v1" } }),
      )
      .mockResolvedValueOnce(err({ code: "source_upload_failed" }));
    const [mainFile, branchFile] = plan!.files;
    expect(await importMigrationSourceFile({ ...event, file: mainFile! })).toBe("v1");
    expect(await importMigrationSourceFile({ ...event, file: branchFile! })).toBeNull();
    expect(mocks.uploadSourceFile).toHaveBeenCalledWith(
      expect.objectContaining({ sourcePath: "locales/app.json", uploadSurface: "migration" }),
    );

    const importQueue = { enqueue: vi.fn(async () => ({ ids: ["import_run"] })) };
    await startMigrationTranslations({ ...event, total: 2, notIngested: [] });
    await importMigrationTranslation({ ...event, file: mainFile!, locale: "fr" }, { importQueue });
    await importMigrationTranslation({ ...event, file: mainFile!, locale: "de" }, { importQueue });
    expect(importQueue.enqueue).toHaveBeenCalledTimes(1);
    expect(importQueue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ targetLocale: "fr", sourcePath: "locales/app.json" }),
    );

    await finishProjectMigration(event);
    const [row] = await db
      .select()
      .from(schema.workspaceMigrations)
      .where(
        and(
          eq(schema.workspaceMigrations.id, migrationId),
          eq(schema.workspaceMigrations.organizationId, organizationId),
        ),
      );
    expect(row).toMatchObject({
      status: "completed_with_errors",
      stage: "done",
      targetId: plan!.projectId,
      progress: expect.objectContaining({
        filesTotal: 2,
        filesImported: 1,
        translationsTotal: 2,
        translationsDone: 2,
      }),
    });
    expect(row?.failures.map((failure) => [failure.sourcePath, failure.code])).toEqual([
      ["design.sketch", "unsupported_file_format"],
      ["app.json", "source_upload_failed"],
    ]);

    const history = await migrations.$get({ param: param(admin) }, await headers(admin));
    expect(await history.json()).toMatchObject({
      migrations: [{ id: migrationId, status: "completed_with_errors" }],
      latest: [{ id: migrationId, externalId: "42" }],
    });
  });

  async function startedMove(admin: WorkosAuthIdentity) {
    const { organizationId } = await connect(admin);
    mocks.source = fakeSource();
    const started = await migrations.projects.$post(
      { param: param(admin), json: { externalProjectIds: ["42"], includeBranches: true } },
      await headers(admin),
    );
    const migrationId = ((await started.json()) as { migrations: Array<{ id: string }> })
      .migrations[0]!.id;
    return { organizationId, migrationId };
  }

  async function migrationRow(migrationId: string) {
    const [row] = await db
      .select()
      .from(schema.workspaceMigrations)
      .where(eq(schema.workspaceMigrations.id, migrationId));
    return row;
  }

  it("fails the move when its new project is deleted mid-move", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    const event = await startedMove(admin);
    const plan = await prepareProjectMigration(event);
    await db.delete(schema.projects).where(eq(schema.projects.id, plan!.projectId));

    expect(await importMigrationSourceFile({ ...event, file: plan!.files[0]! })).toBeNull();
    expect(mocks.uploadSourceFile).not.toHaveBeenCalled();
    await finishProjectMigration(event);
    expect(await migrationRow(event.migrationId)).toMatchObject({
      status: "failed",
      errorCode: "migration_project_deleted",
    });
  });

  it("throws a connection error before uploading, so the step can retry it", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    const event = await startedMove(admin);
    const plan = await prepareProjectMigration(event);
    mocks.resolveSecret.mockRejectedValueOnce(new Error("token_refresh_failed"));

    await expect(importMigrationSourceFile({ ...event, file: plan!.files[0]! })).rejects.toThrow(
      "migration_connection_failed",
    );
    expect(mocks.uploadSourceFile).not.toHaveBeenCalled();
    const row = await migrationRow(event.migrationId);
    expect(row?.status).toBe("running");
    // Only the unsupported file prepare skipped; the retried file is not marked as failed.
    expect(row?.failures.map((failure) => failure.code)).toEqual(["unsupported_file_format"]);
  });

  it("tells a reached project limit apart from a limit check that failed", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    const reached = await startedMove(admin);
    mocks.limitError = { code: "workspace_resource_limit_reached" };
    expect(await prepareProjectMigration(reached)).toBeNull();
    expect(await migrationRow(reached.migrationId)).toMatchObject({
      status: "failed",
      errorCode: "workspace_project_limit",
    });

    const checkFailed = await migrations.projects.$post(
      { param: param(admin), json: { externalProjectIds: ["42"], includeBranches: true } },
      await headers(admin),
    );
    const migrationId = ((await checkFailed.json()) as { migrations: Array<{ id: string }> })
      .migrations[0]!.id;
    mocks.limitError = { code: "workspace_resource_limit_check_failed" };
    expect(
      await prepareProjectMigration({ organizationId: reached.organizationId, migrationId }),
    ).toBeNull();
    expect(await migrationRow(migrationId)).toMatchObject({
      errorCode: "workspace_limit_check_failed",
    });
  });

  it("records a glossary moved through the native import", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    await connect(admin);
    const response = await migrations.library.$post(
      {
        param: param(admin),
        json: {
          resourceKind: "glossary",
          externalId: "7",
          externalName: "Brand terms",
          targetId: "glossary-1",
        },
      },
      await headers(admin),
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      migration: { resourceKind: "glossary", status: "succeeded", targetId: "glossary-1" },
    });
  });
});

describe("nativeBranchNames", () => {
  it("keeps valid names, makes others safe, and never reuses main", () => {
    const names = nativeBranchNames(["release/2.0", "main", "feature x", "!!!", "feature-x"]);
    expect(names.get("release/2.0")).toBe("release/2.0");
    expect(names.get("main")).toBe("main-2");
    expect(names.get("feature x")).toBe("feature-x");
    expect(names.get("!!!")).toBe("branch-4");
    expect(names.get("feature-x")).toBe("feature-x-2");
  });
});
