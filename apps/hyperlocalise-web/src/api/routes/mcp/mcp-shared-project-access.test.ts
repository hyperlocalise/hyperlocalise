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
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createSearchNativeGlossaryTool } from "@/agents/_runtime/shared-tools/search_native_glossary";
import { generateMcpToken, hashMcpToken } from "@/api/auth/mcp";
import { createMcpTestApp } from "@/api/routes/mcp/mcp.fixture";
import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { insertPublicTranslationJob } from "@/api/routes/public-jobs/public-jobs.fixture";
import type { ToolContext } from "@/lib/agent-contracts/tool-context";
import { db, schema } from "@/lib/database/client";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { ensureRepositorySourceFile } from "@/lib/file-storage/records";
import { queryGlossaryTerms, queryTranslationMemoryMatches } from "@/lib/tools/asset-tools";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { upsertProjectTranslationKeysFromEntries } from "@/lib/projects/translations/project-translation-service";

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
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});

vi.mock("@/lib/workflow/queues", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/workflow/queues")>();
  return {
    ...actual,
    createTranslationJobEventQueue: () => ({
      enqueue: vi.fn(async () => ({ ids: ["workflow_run_shared"] })),
    }),
  };
});

const mcpApp = createMcpTestApp();
const fixture = createProjectTestFixture();

async function authenticatedMcpHeaders(identity = fixture.createWorkosIdentity()) {
  const headers = await fixture.authHeadersFor(identity);

  const accessToken = generateMcpToken();
  const refreshToken = generateMcpToken();

  const auth = globalThis.__testApiAuthContext;
  if (!auth) {
    throw new Error("expected test auth context");
  }

  await db.insert(schema.mcpSessions).values({
    userId: auth.user.localUserId,
    organizationId: auth.organization.localOrganizationId,
    scope: "mcp",
    accessTokenHash: hashMcpToken(accessToken),
    refreshTokenHash: hashMcpToken(refreshToken),
    expiresAt: new Date(Date.now() + 60_000),
    refreshExpiresAt: new Date(Date.now() + 120_000),
  });

  return {
    ...headers,
    authorization: `Bearer ${accessToken}`,
  };
}

async function callMcpTool(
  headers: Record<string, string>,
  name: string,
  args: Record<string, unknown>,
) {
  return mcpApp.request("http://localhost/mcp", {
    method: "POST",
    headers: {
      ...headers,
      accept: "application/json, text/event-stream",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name,
        arguments: args,
      },
    }),
  });
}

async function readToolResult<T>(response: Response) {
  expect(response.status).toBe(200);

  const body = (await response.json()) as {
    result?: {
      isError?: boolean;
      content?: Array<{ type: string; text?: string }>;
    };
  };

  const text = body.result?.content?.[0]?.text;
  expect(text).toBeDefined();

  return {
    isError: body.result?.isError === true,
    output: JSON.parse(text!) as T,
  };
}

async function seedFileKeys(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  entries: Array<{ key: string; text: string }>;
}) {
  const sourceFile = await ensureRepositorySourceFile({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
  });

  await upsertProjectTranslationKeysFromEntries({
    organizationId: input.organizationId,
    projectId: input.projectId,
    repositorySourceFileId: sourceFile.id,
    entries: input.entries.map((entry) => ({
      key: entry.key,
      text: entry.text,
      context: null,
    })),
  });

  const keys = await db
    .select({
      id: schema.projectTranslationKeys.id,
      key: schema.projectTranslationKeys.key,
    })
    .from(schema.projectTranslationKeys)
    .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id));

  return { sourceFile, keys };
}

type ShareRole = (typeof schema.projectAccessGrants.$inferInsert)["role"];

type ToolResult = { isError: boolean; output: Record<string, unknown> };

/**
 * A project in English, French and Spanish that belongs to a team the person is not in, with one
 * string translated into both languages.
 */
async function sharedProject(input: {
  workspaceRole: OrganizationMembershipRole;
  /** Left out, the project is not shared with the person at all. */
  share?: { role: ShareRole; locales?: string[] };
}) {
  const stored = await fixture.createStoredProjectFixture();
  const organizationId = stored.organization.id;
  const projectId = stored.project.id;
  await db
    .update(schema.projects)
    .set({ targetLocales: ["fr-FR", "es-ES"] })
    .where(eq(schema.projects.id, projectId));

  const { keys } = await seedFileKeys({
    organizationId,
    projectId,
    sourcePath: "locales/shared.json",
    entries: [{ key: "title", text: "Title" }],
  });
  const translationKeyId = keys[0]!.id;
  await db.insert(schema.projectTranslations).values(
    [
      { targetLocale: "fr-FR", text: "Titre" },
      { targetLocale: "es-ES", text: "Título" },
    ].map((row) => ({
      ...row,
      organizationId,
      projectId,
      translationKeyId,
      status: "draft" as const,
    })),
  );

  const person = fixture.createWorkosIdentityForOrganization(
    stored.identity.organization,
    input.workspaceRole,
  );
  const headers = await authenticatedMcpHeaders(person);
  const userId = globalThis.__testApiAuthContext!.user.localUserId;
  if (input.share) {
    await db.insert(schema.projectAccessGrants).values({
      organizationId,
      projectId,
      userId,
      role: input.share.role,
      locales: input.share.locales ?? [],
    });
  }

  const call = async (name: string, args: Record<string, unknown> = {}): Promise<ToolResult> =>
    readToolResult(await callMcpTool(headers, name, args));
  const translations = async () => {
    const rows = await db
      .select({
        targetLocale: schema.projectTranslations.targetLocale,
        text: schema.projectTranslations.text,
        status: schema.projectTranslations.status,
      })
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.projectId, projectId));
    return Object.fromEntries(rows.map((row) => [row.targetLocale, `${row.text} (${row.status})`]));
  };

  return { stored, organizationId, projectId, translationKeyId, userId, call, translations };
}

/** A memory and a glossary linked to the project, both in French and Spanish. */
async function linkedLibraries({
  stored,
  organizationId,
  projectId,
  call,
}: Pick<
  Awaited<ReturnType<typeof sharedProject>>,
  "stored" | "organizationId" | "projectId" | "call"
>) {
  const createdByUserId = stored.user.id;
  const [memory] = await db
    .insert(schema.memories)
    .values({ organizationId, createdByUserId, name: "Trips memory" })
    .returning();
  const memoryId = memory!.id;
  await db.insert(schema.projectMemories).values({ organizationId, projectId, memoryId });
  await db.insert(schema.memoryEntries).values(
    [
      { targetLocale: "fr-FR", targetText: "Planifier un voyage" },
      { targetLocale: "es-ES", targetText: "Planificar un viaje" },
    ].map((row) => ({
      ...row,
      memoryId,
      createdByUserId,
      sourceLocale: "en-US",
      sourceText: "Plan a trip",
      normalizedSourceText: normalizeTranslationMemorySourceText("Plan a trip"),
      matchScore: 100,
      provenance: "manual",
      reviewStatus: "approved" as const,
    })),
  );
  const [glossary] = await db
    .insert(schema.glossaries)
    .values({
      organizationId,
      createdByUserId,
      name: "Trips glossary",
      sourceLocale: "en-US",
      controlLevel: "team",
    })
    .returning();
  const glossaryId = glossary!.id;
  await db.insert(schema.projectGlossaries).values({ organizationId, projectId, glossaryId });
  const [concept] = await db
    .insert(schema.glossaryConcepts)
    .values({ glossaryId, primaryTerm: "trip" })
    .returning();
  await db.insert(schema.glossaryTerms).values(
    [
      { locale: "en-US", term: "trip" },
      { locale: "fr-FR", term: "voyage" },
      { locale: "es-ES", term: "viaje" },
    ].map((row) => ({
      ...row,
      sourceTerm: "trip",
      targetTerm: row.term,
      glossaryId,
      conceptId: concept!.id,
      reviewStatus: "approved" as const,
    })),
  );

  const memorySearch = (targetLocale: string, scope: Record<string, unknown>) =>
    call("query_translation_memory", {
      sourceText: "Plan a trip",
      sourceLocale: "en-US",
      targetLocale,
      ...scope,
    });
  const glossarySearch = (targetLocale: string, scope: Record<string, unknown>) =>
    call("query_glossary", {
      sourceText: "Plan a trip",
      sourceLocale: "en-US",
      targetLocale,
      ...scope,
    });
  const entryLocales = async () =>
    (
      (await call("get_glossary_entries", { glossaryId })).output.entries as Array<{
        locale: string;
      }>
    )
      .map((entry) => entry.locale)
      .toSorted();

  return { memoryId, glossaryId, memorySearch, glossarySearch, entryLocales };
}

function ids(output: Record<string, unknown>, list: string) {
  return (output[list] as Array<{ id: string }>).map((row) => row.id);
}

const refused = (error: string) => ({ isError: true, output: { error } });

describe("MCP access to a project shared with the person", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    await fixture.cleanup();
  });

  it("keeps a project hidden from someone it is not shared with", async () => {
    const { projectId, organizationId, call } = await sharedProject({
      workspaceRole: "developer",
    });
    const job = await insertPublicTranslationJob({ organizationId, projectId, status: "queued" });

    expect(ids((await call("list_projects")).output, "projects")).toEqual([]);
    expect((await call("get_project", { projectId })).output).toEqual({ project: null });
    expect(await call("list_files", { projectId })).toMatchObject(refused("project_not_found"));
    expect(await call("get_project_status", { projectId })).toMatchObject(
      refused("project_not_found"),
    );
    expect(await call("get_job", { jobId: job.id })).toMatchObject(refused("job_not_found"));
    expect(
      await call("upload_sources", { projectId, sourcePath: "locales/new.json", content: "{}" }),
    ).toMatchObject(refused("project_not_found"));
  });

  it("lets a Viewer share read its languages and change nothing", async () => {
    const { projectId, organizationId, translationKeyId, call, translations } = await sharedProject(
      { workspaceRole: "developer", share: { role: "viewer", locales: ["fr-FR"] } },
    );
    const job = await insertPublicTranslationJob({ organizationId, projectId, status: "queued" });
    const before = await translations();

    expect(ids((await call("list_projects")).output, "projects")).toEqual([projectId]);
    expect((await call("get_project", { projectId })).output).toMatchObject({
      project: { id: projectId },
    });
    expect((await call("list_files", { projectId })).isError).toBe(false);
    expect(ids((await call("list_jobs", { projectId })).output, "jobs")).toEqual([job.id]);
    expect(ids((await call("list_open_jobs", { projectId })).output, "jobs")).toEqual([job.id]);

    const status = (await call("get_project_status", { projectId })).output;
    expect((status.locales as Array<{ locale: string }>).map((row) => row.locale)).toEqual([
      "fr-FR",
    ]);

    const french = await call("get_translation", {
      projectId,
      translationKeyId,
      targetLocale: "fr-FR",
    });
    expect(french.isError).toBe(false);
    expect(JSON.stringify(french.output)).toContain("Titre");
    const spanish = await call("get_translation", {
      projectId,
      translationKeyId,
      targetLocale: "es-ES",
    });
    expect(spanish.isError).toBe(true);
    expect(JSON.stringify(spanish.output)).not.toContain("Título");
    expect(await call("list_translations", { projectId, targetLocale: "es-ES" })).toMatchObject(
      refused("locale_forbidden"),
    );

    expect(
      await call("update_translation", {
        projectId,
        translationKeyId,
        targetLocale: "fr-FR",
        targetText: "Changé",
      }),
    ).toMatchObject(refused("locale_forbidden"));
    expect(
      await call("upload_sources", {
        projectId,
        sourcePath: "locales/new.json",
        content: JSON.stringify({ hello: "Hello" }),
      }),
    ).toMatchObject(refused("forbidden"));
    expect(
      await call("run_workflow", {
        projectId,
        type: "string",
        sourceText: "Hello",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      }),
    ).toMatchObject(refused("forbidden"));
    expect(
      await call("create_issue", { projectId, title: "Not allowed", targetLocale: "fr-FR" }),
    ).toMatchObject(refused("locale_forbidden"));

    expect(await translations()).toEqual(before);
    const files = await db
      .select({ sourcePath: schema.repositorySourceFiles.sourcePath })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.projectId, projectId));
    expect(files).toEqual([{ sourcePath: "locales/shared.json" }]);
  });

  it("lets a Reviewer share save and approve in its languages only", async () => {
    const { projectId, translationKeyId, call, translations } = await sharedProject({
      workspaceRole: "reviewer",
      share: { role: "reviewer", locales: ["fr-FR"] },
    });
    const save = (targetLocale: string, targetText: string) =>
      call("update_translation", {
        projectId,
        translationKeyId,
        targetLocale,
        targetText,
        approve: true,
      });

    expect(await save("es-ES", "Cambiado")).toMatchObject(refused("locale_forbidden"));
    expect((await save("fr-FR", "Intitulé")).isError).toBe(false);
    expect(await translations()).toEqual({
      "fr-FR": "Intitulé (approved)",
      "es-ES": "Título (draft)",
    });
  });

  it("opens the project's queries, and changes them only in the share's languages", async () => {
    const { projectId, organizationId, stored, userId, call } = await sharedProject({
      workspaceRole: "translator",
      share: { role: "translator", locales: ["fr-FR"] },
    });
    const [spanish] = await db
      .insert(schema.issueSheetIssues)
      .values({
        organizationId,
        projectId,
        identifier: "SHR-1",
        number: 1,
        title: "Spanish query",
        targetLocale: "es-ES",
        reporterUserId: stored.user.id,
      })
      .returning();
    const issueId = spanish!.id;

    expect(ids((await call("list_issues")).output, "issues")).toEqual([issueId]);
    expect((await call("get_issue", { projectId, issueId })).isError).toBe(false);
    expect(
      (await call("create_issue_comment", { projectId, issueId, body: "Which tone?" })).isError,
    ).toBe(false);
    const comments = await call("list_issue_comments", { projectId, issueId });
    expect(JSON.stringify(comments.output)).toContain("Which tone?");

    expect(await call("update_issue", { projectId, issueId, title: "Changed" })).toMatchObject(
      refused("locale_forbidden"),
    );
    const members = (await call("list_project_members", { projectId })).output.members;
    expect(members).toContainEqual(expect.objectContaining({ userId, isCurrentUser: true }));
    const own = await call("create_issue", {
      projectId,
      title: "French query",
      targetLocale: "fr-FR",
      assigneeUserId: userId,
    });
    expect(own).toMatchObject({ isError: false, output: { assigneeUserId: userId } });

    const titles = await db
      .select({ title: schema.issueSheetIssues.title })
      .from(schema.issueSheetIssues)
      .where(eq(schema.issueSheetIssues.projectId, projectId));
    expect(titles.map((row) => row.title).toSorted()).toEqual(["French query", "Spanish query"]);
  });

  it("lets a Manager share on every language upload files and start jobs", async () => {
    const { projectId, call } = await sharedProject({
      workspaceRole: "developer",
      share: { role: "manager" },
    });

    const upload = await call("upload_sources", {
      projectId,
      sourcePath: "locales/new.json",
      content: JSON.stringify({ hello: "Hello" }),
    });
    expect(upload, JSON.stringify(upload)).toMatchObject({ isError: false });
    const workflow = await call("run_workflow", {
      projectId,
      type: "file",
      sourcePath: "locales/new.json",
      fileFormat: "json",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "es-ES"],
    });
    expect(workflow, JSON.stringify(workflow)).toMatchObject({ isError: false });

    const jobs = await db
      .select({ kind: schema.jobs.kind })
      .from(schema.jobs)
      .where(eq(schema.jobs.projectId, projectId));
    expect(jobs).toEqual([{ kind: "translation" }]);
  });

  it("does not let a Manager share on one language manage the project", async () => {
    const { projectId, call } = await sharedProject({
      workspaceRole: "developer",
      share: { role: "manager", locales: ["fr-FR"] },
    });

    expect(
      await call("upload_sources", { projectId, sourcePath: "locales/new.json", content: "{}" }),
    ).toMatchObject(refused("forbidden"));
    expect(
      await call("run_workflow", {
        projectId,
        type: "string",
        sourceText: "Hello",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      }),
    ).toMatchObject(refused("forbidden"));
  });

  it("searches linked memories and glossaries only in the share's languages", async () => {
    const { projectId, organizationId, stored, userId, call } = await sharedProject({
      workspaceRole: "translator",
      share: { role: "translator", locales: ["fr-FR"] },
    });
    const { memoryId, glossaryId, memorySearch, glossarySearch, entryLocales } =
      await linkedLibraries({ stored, organizationId, projectId, call });

    for (const scope of [{}, { projectId }, { memoryId }]) {
      const french = await memorySearch("fr-FR", scope);
      expect(french.output.matches, JSON.stringify(scope)).toHaveLength(1);
      expect(JSON.stringify(french.output)).toContain("Planifier un voyage");
    }
    for (const scope of [{}, { projectId }, { glossaryId }]) {
      const french = await glossarySearch("fr-FR", scope);
      expect(french.output.terms, JSON.stringify(scope)).toMatchObject([{ targetTerm: "voyage" }]);
    }
    expect((await memorySearch("es-ES", {})).output).toEqual({ matches: [] });
    expect((await glossarySearch("es-ES", {})).output).toEqual({ terms: [] });
    for (const answer of [
      await memorySearch("es-ES", { projectId }),
      await memorySearch("es-ES", { memoryId }),
      await glossarySearch("es-ES", { projectId }),
      await glossarySearch("es-ES", { glossaryId }),
    ]) {
      expect(answer).toMatchObject(refused("locale_forbidden"));
    }
    expect(await entryLocales()).toEqual(["en-US", "fr-FR"]);

    // A share on every language opens them all.
    await db
      .update(schema.projectAccessGrants)
      .set({ locales: [] })
      .where(eq(schema.projectAccessGrants.userId, userId));
    expect((await memorySearch("es-ES", { projectId })).output.matches).toHaveLength(1);
    expect((await glossarySearch("es-ES", { glossaryId })).output.terms).toMatchObject([
      { targetTerm: "viaje" },
    ]);
    expect(await entryLocales()).toEqual(["en-US", "es-ES", "fr-FR"]);
  });

  /** A translator in the project's owning team, which works in French only. */
  async function limitedOwningTeam() {
    const project = await sharedProject({ workspaceRole: "translator" });
    const { stored, organizationId, projectId, userId } = project;
    await db
      .insert(schema.teamMemberships)
      .values({ teamId: stored.project.teamId!, userId, role: "member" });
    await db
      .update(schema.projects)
      .set({ owningTeamLocales: ["fr-FR"] })
      .where(eq(schema.projects.id, projectId));
    const libraries = await linkedLibraries(project);
    const ctx: ToolContext = {
      conversationId: "chat",
      organizationId,
      localUserId: userId,
      membershipRole: "translator",
      projectId: null,
      db,
      glossarySearchEnabled: true,
    };
    // The same searches from chat, whose tools do not open shared projects.
    const chatSearch = async (targetLocale: string, scope: { projectId?: string } = {}) => {
      const input = { sourceText: "Plan a trip", sourceLocale: "en-US", targetLocale, limit: 5 };
      const native = await createSearchNativeGlossaryTool(ctx).execute!(
        { ...input, ...scope },
        {} as never,
      );
      return {
        memory: (await queryTranslationMemoryMatches(ctx, { ...input, ...scope })).matches.length,
        glossary: (await queryGlossaryTerms(ctx, { ...input, ...scope })).terms.length,
        nativeGlossary: (native as { terms?: unknown[] }).terms?.length,
      };
    };
    return { ...project, ...libraries, chatSearch };
  }

  it("holds a limited owning team to its languages in linked memories and glossaries", async () => {
    const {
      projectId,
      memoryId,
      glossaryId,
      memorySearch,
      glossarySearch,
      entryLocales,
      chatSearch,
    } = await limitedOwningTeam();

    for (const scope of [{}, { projectId }]) {
      expect((await memorySearch("fr-FR", scope)).output.matches).toHaveLength(1);
      expect((await glossarySearch("fr-FR", scope)).output.terms).toHaveLength(1);
      expect(await chatSearch("fr-FR", scope)).toEqual({
        memory: 1,
        glossary: 1,
        nativeGlossary: 1,
      });
      expect(await chatSearch("es-ES", scope)).toEqual({
        memory: 0,
        glossary: 0,
        nativeGlossary: 0,
      });
    }
    expect((await memorySearch("es-ES", {})).output).toEqual({ matches: [] });
    expect((await glossarySearch("es-ES", {})).output).toEqual({ terms: [] });
    for (const answer of [
      await memorySearch("es-ES", { projectId }),
      await memorySearch("es-ES", { memoryId }),
      await glossarySearch("es-ES", { projectId }),
      await glossarySearch("es-ES", { glossaryId }),
    ]) {
      expect(answer).toMatchObject(refused("locale_forbidden"));
    }
    expect(await entryLocales()).toEqual(["en-US", "fr-FR"]);
  });

  it.each(["share", "second project", "glossary team", "workspace glossary"] as const)(
    "adds a %s to a limited owning team's languages",
    async (extra) => {
      const {
        stored,
        organizationId,
        projectId,
        userId,
        memoryId,
        glossaryId,
        memorySearch,
        glossarySearch,
        entryLocales,
        chatSearch,
      } = await limitedOwningTeam();
      if (extra === "share") {
        await db.insert(schema.projectAccessGrants).values({
          organizationId,
          projectId,
          userId,
          role: "viewer",
          locales: ["es-ES"],
        });
      } else if (extra === "second project") {
        const secondId = `project_${randomUUID()}`;
        await db.insert(schema.projects).values({
          ...stored.project,
          id: secondId,
          identifier: uniqueTestProjectIdentifier(),
          name: "Second",
          owningTeamLocales: ["es-ES"],
        });
        await db
          .insert(schema.projectMemories)
          .values({ organizationId, projectId: secondId, memoryId });
        await db
          .insert(schema.projectGlossaries)
          .values({ organizationId, projectId: secondId, glossaryId });
      } else if (extra === "glossary team") {
        const [team] = await db
          .insert(schema.teams)
          .values({ organizationId, slug: "terms", name: "Terms" })
          .returning();
        await db
          .insert(schema.teamMemberships)
          .values({ teamId: team!.id, userId, role: "member" });
        await db
          .update(schema.glossaries)
          .set({ teamId: team!.id })
          .where(eq(schema.glossaries.id, glossaryId));
      } else {
        await db
          .update(schema.glossaries)
          .set({ controlLevel: "org" })
          .where(eq(schema.glossaries.id, glossaryId));
      }

      const memories = extra === "share" || extra === "second project" ? 1 : 0;
      for (const scope of [{}, { projectId }, { glossaryId }]) {
        const terms = (await glossarySearch("es-ES", scope)).output.terms;
        expect(terms, JSON.stringify(scope)).toMatchObject([{ targetTerm: "viaje" }]);
      }
      expect(await entryLocales()).toEqual(["en-US", "es-ES", "fr-FR"]);
      expect((await memorySearch("es-ES", {})).output.matches).toHaveLength(memories);
      expect((await memorySearch("es-ES", { memoryId })).isError).toBe(memories === 0);
      for (const scope of [{}, { projectId }]) {
        expect(await chatSearch("es-ES", scope), JSON.stringify(scope)).toEqual({
          memory: memories,
          glossary: 1,
          nativeGlossary: 1,
        });
      }
    },
  );
});
