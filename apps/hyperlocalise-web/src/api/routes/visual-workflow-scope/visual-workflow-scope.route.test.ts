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

import { testClient } from "hono/testing";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

const { resolveApiAuthContextFromSessionMock, isAutumnBooleanFeatureEnabledMock } = vi.hoisted(
  () => ({
    resolveApiAuthContextFromSessionMock: vi.fn(
      (options) =>
        globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
        globalThis.__testApiAuthContext ??
        null,
    ),
    isAutumnBooleanFeatureEnabledMock: vi.fn(async () => true),
  }),
);

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return { ...actual, resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock };
});

vi.mock("@/lib/billing/autumn-boolean-feature-access", () => ({
  isAutumnBooleanFeatureEnabled: isAutumnBooleanFeatureEnabledMock,
}));

import { createApp } from "@/api/app";
import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import type { AppType } from "@/api/typed-app";
import { db } from "@/lib/database/client";
import type { VisualWorkScope } from "@/lib/visual-workflows/schema/types";
import {
  insertWorkFile,
  insertWorkKey,
  insertWorkTranslation,
  setProjectTargetLocales,
} from "@/lib/visual-workflows/runtime/work-scope.fixture";

const client = testClient<AppType>(createApp());
const fixture = createProjectTestFixture();
const previewApi = client.api.orgs[":organizationSlug"]["visual-workflow-scope"].preview;

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.clearAllMocks();
  isAutumnBooleanFeatureEnabledMock.mockResolvedValue(true);
  await fixture.cleanup();
});

type Preview = {
  preview: {
    counts: { files: number; languages: number; strings: number; words: number };
    languages: string[];
    files: Array<{ path: string; name: string }>;
  };
};

const scope = (overrides: Partial<VisualWorkScope> = {}): VisualWorkScope => ({
  files: { mode: "project" },
  languages: { mode: "project" },
  strings: { state: "all" },
  ...overrides,
});

async function setUp() {
  const { identity, project } = await fixture.createStoredProjectFixture();
  const headers = await fixture.authHeadersFor(identity);
  const organizationSlug = identity.organization.slug ?? "missing-slug";
  await setProjectTargetLocales(project, ["fr-FR", "de-DE"]);
  const older = await insertWorkFile(project, "locales/older.json", { workflowRunId: "sync-1" });
  await insertWorkKey(project, older, "older.title", { words: 4 });
  const home = await insertWorkFile(project, "locales/home.json", { workflowRunId: "sync-2" });
  const homeTitle = await insertWorkKey(project, home, "home.title", {
    words: 3,
    sourceChangedVersionId: home.sourceFileVersionId,
  });
  await insertWorkKey(project, home, "home.body", { words: 10 });
  const checkout = await insertWorkFile(project, "locales/checkout.json", {
    workflowRunId: "sync-2",
  });
  return { identity, project, headers, organizationSlug, older, home, checkout, homeTitle };
}

describe("visual workflow scope preview", () => {
  it("counts what a scope covers in the project now", async () => {
    const { project, headers, organizationSlug, homeTitle } = await setUp();
    await insertWorkTranslation(project, homeTitle, "fr-FR", "approved");
    await insertWorkTranslation(project, homeTitle, "de-DE", "approved");

    const response = await previewApi.$post(
      {
        param: { organizationSlug },
        json: {
          projectId: project.id,
          scope: scope({
            languages: { mode: "only", locales: ["fr"] },
            strings: { state: "untranslated" },
          }),
        },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    expect((await response.json()) as Preview).toEqual({
      preview: {
        counts: { files: 3, languages: 1, strings: 2, words: 14 },
        languages: ["fr-FR"],
        files: [
          { path: "locales/checkout.json", name: "checkout.json" },
          { path: "locales/home.json", name: "home.json" },
          { path: "locales/older.json", name: "older.json" },
        ],
      },
    });
  });

  it("reads the files from the trigger as a chosen sync, or the most recent one", async () => {
    const { project, headers, organizationSlug } = await setUp();
    const preview = async (json: { batchId?: string; scope: VisualWorkScope }) => {
      const response = await previewApi.$post(
        { param: { organizationSlug }, json: { projectId: project.id, ...json } },
        { headers },
      );
      expect(response.status).toBe(200);
      return ((await response.json()) as Preview).preview;
    };

    const latest = await preview({ scope: scope({ files: { mode: "trigger" } }) });
    expect(latest.files.map((file) => file.name)).toEqual(["checkout.json", "home.json"]);
    expect(latest.counts).toMatchObject({ files: 2, strings: 2, words: 13 });

    const chosen = await preview({
      batchId: "sync-1",
      scope: scope({ files: { mode: "trigger" } }),
    });
    expect(chosen.files.map((file) => file.name)).toEqual(["older.json"]);

    const changed = await preview({
      batchId: "sync-2",
      scope: scope({ strings: { state: "all", changedInBatch: true } }),
    });
    expect(changed.counts).toMatchObject({ files: 3, strings: 1, words: 3 });

    const unknown = await preview({
      batchId: "sync-missing",
      scope: scope({ files: { mode: "trigger" } }),
    });
    expect(unknown.counts).toMatchObject({ files: 0, strings: 0 });
  });

  it("refuses a scope that takes its files from a step, and a broken payload", async () => {
    const { project, headers, organizationSlug } = await setUp();

    const fromStep = await previewApi.$post(
      {
        param: { organizationSlug },
        json: {
          projectId: project.id,
          scope: scope({ files: { mode: "step", nodeId: "translate" } }),
        },
      },
      { headers },
    );
    expect(fromStep.status).toBe(400);
    expect(await fromStep.json()).toMatchObject({ error: "scope_step_not_supported" });

    const invalid = await previewApi.$post(
      {
        param: { organizationSlug },
        json: { projectId: project.id, scope: { files: { mode: "nope" } } as never },
      },
      { headers },
    );
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ error: "invalid_scope_preview_payload" });

    const missingGroup = await previewApi.$post(
      {
        param: { organizationSlug },
        json: {
          projectId: project.id,
          scope: scope({
            languages: { mode: "group", groupId: "00000000-0000-4000-8000-000000000000" },
          }),
        },
      },
      { headers },
    );
    expect(missingGroup.status).toBe(400);
    expect(await missingGroup.json()).toMatchObject({ error: "language_group_not_found" });
  });

  it("is for workspace operators with the workflow feature, on their own projects", async () => {
    const { identity, project, headers, organizationSlug } = await setUp();
    const json = { projectId: project.id, scope: scope() };

    const translator = fixture.createWorkosIdentityForOrganization(
      identity.organization,
      "translator",
    );
    const asTranslator = await previewApi.$post(
      { param: { organizationSlug }, json },
      { headers: await fixture.authHeadersFor(translator) },
    );
    expect(asTranslator.status).toBe(403);

    const other = await fixture.createStoredProjectFixture();
    const otherProject = await previewApi.$post(
      { param: { organizationSlug }, json: { ...json, projectId: other.project.id } },
      { headers },
    );
    expect(otherProject.status).toBe(404);
    expect(await otherProject.json()).toMatchObject({ error: "project_not_found" });

    isAutumnBooleanFeatureEnabledMock.mockResolvedValue(false);
    const withoutFeature = await previewApi.$post(
      { param: { organizationSlug }, json },
      { headers },
    );
    expect(withoutFeature.status).toBe(403);
  });
});
