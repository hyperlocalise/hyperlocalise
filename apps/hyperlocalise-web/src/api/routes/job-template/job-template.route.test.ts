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

const { resolveApiAuthContextFromSessionMock } = vi.hoisted(() => ({
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return { ...actual, resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock };
});
vi.mock("@/lib/reporting/task-analysis-start", () => ({
  startTaskAnalysis: vi.fn(async () => undefined),
}));

import { createApp } from "@/api/app";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import type { AppType } from "@/api/typed-app";
import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { db, schema } from "@/lib/database/client";
import type { JobTemplateRecord } from "@/lib/projects/job-templates/job-template-types";

const client = testClient<AppType>(createApp());
const fixture = createAuthTestFixture();
const templatesApi = client.api.orgs[":organizationSlug"]["job-templates"];

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.clearAllMocks();
  await fixture.cleanup();
});

const steps = [
  { id: "pe", step: "post_edit", assignment: { mode: "unassigned" } },
  {
    id: "pr",
    step: "proofread",
    assignment: { mode: "at_apply" },
    differentReviewer: "previous",
  },
] as const;

describe("job template routes", () => {
  it("creates, edits with a revision check, archives and restores a template", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(admin);
    const organizationSlug = admin.organization.slug ?? "missing-slug";

    const created = await templatesApi.$post(
      {
        param: { organizationSlug },
        json: { name: "TEP", description: "", head: "none", steps: [...steps] },
      },
      { headers },
    );
    expect(created.status).toBe(201);
    const { jobTemplate } = (await created.json()) as { jobTemplate: JobTemplateRecord };
    expect(jobTemplate).toMatchObject({ name: "TEP", revision: 1, head: "none" });

    const duplicate = await templatesApi.$post(
      {
        param: { organizationSlug },
        json: { name: "TEP", description: "", head: "none", steps: [...steps] },
      },
      { headers },
    );
    expect(duplicate.status).toBe(409);

    const param = { organizationSlug, templateId: jobTemplate.id };
    const edited = await templatesApi[":templateId"].$patch(
      { param, json: { expectedRevision: 1, description: "Translate, edit, proofread" } },
      { headers },
    );
    expect(edited.status).toBe(200);
    expect(((await edited.json()) as { jobTemplate: JobTemplateRecord }).jobTemplate.revision).toBe(
      2,
    );
    // A save that leaves fields out keeps their saved values.
    const renamed = await templatesApi[":templateId"].$patch(
      { param, json: { expectedRevision: 2, name: "TEP v2" } },
      { headers },
    );
    expect(renamed.status).toBe(200);
    expect(
      ((await renamed.json()) as { jobTemplate: JobTemplateRecord }).jobTemplate,
    ).toMatchObject({
      name: "TEP v2",
      description: "Translate, edit, proofread",
      head: "none",
      revision: 3,
    });
    const stale = await templatesApi[":templateId"].$patch(
      { param, json: { expectedRevision: 1, name: "Old" } },
      { headers },
    );
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({
      error: "job_template_revision_conflict",
      details: { revision: 3 },
    });

    const archived = await templatesApi[":templateId"].archive.$post({ param }, { headers });
    expect(archived.status).toBe(200);
    const listed = await templatesApi.$get({ param: { organizationSlug }, query: {} }, { headers });
    expect(((await listed.json()) as { jobTemplates: unknown[] }).jobTemplates).toHaveLength(0);
    const all = await templatesApi.$get(
      { param: { organizationSlug }, query: { includeArchived: "true" } },
      { headers },
    );
    expect(((await all.json()) as { jobTemplates: unknown[] }).jobTemplates).toHaveLength(1);
    const restored = await templatesApi[":templateId"].restore.$post({ param }, { headers });
    expect(restored.status).toBe(200);
  });

  it("lets members read and apply templates but not change them", async () => {
    const admin = fixture.createWorkosIdentityWithRole("admin");
    const adminHeaders = await fixture.authHeadersFor(admin);
    const organizationSlug = admin.organization.slug ?? "missing-slug";
    const created = await templatesApi.$post(
      {
        param: { organizationSlug },
        json: { name: "TEP", description: "", head: "none", steps: [...steps] },
      },
      { headers: adminHeaders },
    );
    const { jobTemplate } = (await created.json()) as { jobTemplate: JobTemplateRecord };

    const { organization, user } = await fixture.createLocalWorkosIdentity(admin);
    const team = await ensureDefaultWorkspaceTeam(organization.id);
    const [project] = await db
      .insert(schema.projects)
      .values({
        id: `project_${crypto.randomUUID()}`,
        identifier: uniqueTestProjectIdentifier(),
        organizationId: organization.id,
        teamId: team.id,
        createdByUserId: user.id,
        name: "Docs",
        description: "",
        translationContext: "",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      })
      .returning();
    const file = await insertStoredSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      filename: "messages.json",
      contentType: "application/json",
    });

    const member = fixture.createWorkosIdentityForOrganization(admin.organization, "member");
    const memberHeaders = await fixture.authHeadersFor(member);
    const param = { organizationSlug, templateId: jobTemplate.id };
    const edit = await templatesApi[":templateId"].$patch(
      { param, json: { expectedRevision: 1, name: "Mine" } },
      { headers: memberHeaders },
    );
    expect(edit.status).toBe(403);
    const read = await templatesApi[":templateId"].$get({ param }, { headers: memberHeaders });
    expect(read.status).toBe(200);

    const missingStep = await templatesApi[":templateId"].apply.$post(
      { param, query: {}, json: { projectId: project.id, sourceFileIds: [file.id] } },
      { headers: adminHeaders },
    );
    expect(missingStep.status).toBe(400);
    expect(await missingStep.json()).toMatchObject({ error: "job_template_assignment_required" });

    const applied = await templatesApi[":templateId"].apply.$post(
      {
        param,
        query: {},
        json: {
          projectId: project.id,
          sourceFileIds: [file.id],
          steps: { pr: { assignment: { mode: "unassigned" } } },
        },
      },
      { headers: adminHeaders },
    );
    expect(applied.status).toBe(201);
    const body = (await applied.json()) as {
      application: { jobCount: number; chains: { jobs: { stepId: string }[] }[] };
    };
    expect(body.application.jobCount).toBe(2);
    expect(body.application.chains[0].jobs.map((job) => job.stepId)).toEqual(["pe", "pr"]);
  });
});
