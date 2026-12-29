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

import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { generateMcpToken, hashMcpToken } from "@/api/auth/mcp";
import { createMcpTestApp } from "@/api/routes/mcp/mcp.fixture";
import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { ensureRepositorySourceFile } from "@/lib/file-storage/records";
import { insertJobs } from "@/lib/job-change-events/job-writes";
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

async function grantTeamAccess(
  identity: ReturnType<typeof fixture.createWorkosIdentityForOrganization>,
  teamId: string,
) {
  await fixture.authHeadersFor(identity);
  const auth = globalThis.__testApiAuthContext;
  if (!auth) {
    throw new Error("expected teammate auth context");
  }

  await db.insert(schema.teamMemberships).values({
    teamId,
    userId: auth.user.localUserId,
    role: "member",
  });

  return auth;
}

/** Gives the person an open task on these strings, in French. */
async function seedStringsTask(input: {
  organizationId: string;
  projectId: string;
  ownerUserId: string;
  translationKeyIds: string[];
}) {
  const jobId = `job_${randomUUID()}`;
  await insertJobs(db, {
    values: {
      id: jobId,
      organizationId: input.organizationId,
      projectId: input.projectId,
      ownerUserId: input.ownerUserId,
      assigneeType: "user",
      kind: "proofread",
      status: "waiting_for_review",
      inputPayload: { targetLocales: ["fr-FR"], metadata: { workflowTaskStep: "edit" } },
    },
  });
  await db.insert(schema.translationJobDetails).values({ jobId, type: "keys" });
  await db
    .insert(schema.translationJobKeys)
    .values(input.translationKeyIds.map((translationKeyId) => ({ jobId, translationKeyId })));
}

describe("MCP translator tools", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    await fixture.cleanup();
  });

  it("advertises the new translator tools", async () => {
    const headers = await authenticatedMcpHeaders();

    const response = await mcpApp.request("http://localhost/mcp", {
      method: "POST",
      headers: {
        ...headers,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
    });

    expect(response.status).toBe(200);

    const body = (await response.json()) as {
      result?: { tools?: Array<{ name: string }> };
    };
    const names = new Set(body.result?.tools?.map((tool) => tool.name));

    expect(names.has("update_translations")).toBe(true);
    expect(names.has("set_translation_status")).toBe(true);
    expect(names.has("list_translation_comments")).toBe(true);
    expect(names.has("add_translation_comment")).toBe(true);
  });

  it("saves valid bulk rows independently of an invalid sibling", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const { keys } = await seedFileKeys({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      sourcePath: "locales/bulk.json",
      entries: [
        { key: "greeting", text: "Hello {name}" },
        { key: "farewell", text: "Goodbye {name}" },
      ],
    });

    const greeting = keys.find((row) => row.key === "greeting");
    const farewell = keys.find((row) => row.key === "farewell");
    if (!greeting || !farewell) {
      throw new Error("expected seeded translation keys");
    }

    const result = await readToolResult<{
      saved?: number;
      failed?: number;
      results?: Array<{
        translationKeyId: string;
        ok: boolean;
        error?: string;
        status?: string;
      }>;
    }>(
      await callMcpTool(headers, "update_translations", {
        projectId: stored.project.id,
        updates: [
          {
            translationKeyId: greeting.id,
            targetLocale: "fr-FR",
            targetText: "Bonjour {name}",
          },
          {
            translationKeyId: farewell.id,
            targetLocale: "fr-FR",
            targetText: "Au revoir",
          },
          {
            translationKeyId: greeting.id,
            targetLocale: "de-DE",
            targetText: "Hallo {name}",
          },
        ],
      }),
    );

    expect(result.isError).toBe(false);
    expect(result.output).toMatchObject({
      saved: 1,
      failed: 2,
    });
    expect(result.output.results).toEqual([
      expect.objectContaining({
        translationKeyId: greeting.id,
        targetLocale: "fr-FR",
        ok: true,
        status: "draft",
      }),
      expect.objectContaining({
        translationKeyId: farewell.id,
        targetLocale: "fr-FR",
        ok: false,
        error: "invalid_translation",
      }),
      expect.objectContaining({
        translationKeyId: greeting.id,
        targetLocale: "de-DE",
        ok: false,
        error: "translation_not_found",
      }),
    ]);

    const saved = await db
      .select({
        translationKeyId: schema.projectTranslations.translationKeyId,
        text: schema.projectTranslations.text,
        status: schema.projectTranslations.status,
      })
      .from(schema.projectTranslations)
      .where(
        and(
          eq(schema.projectTranslations.projectId, stored.project.id),
          eq(schema.projectTranslations.targetLocale, "fr-FR"),
        ),
      );

    expect(saved).toEqual([
      {
        translationKeyId: greeting.id,
        text: "Bonjour {name}",
        status: "draft",
      },
    ]);
  });

  it("saves for review when asked to, and as a draft otherwise", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const headers = await authenticatedMcpHeaders(stored.identity);
    const { keys } = await seedFileKeys({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      sourcePath: "locales/review.json",
      entries: [{ key: "greeting", text: "Hello" }],
    });
    const projectId = stored.project.id;
    const row = { translationKeyId: keys[0]!.id, targetLocale: "fr-FR", targetText: "Bonjour" };
    const statusOf = async () => {
      const [saved] = await db
        .select({ status: schema.projectTranslations.status })
        .from(schema.projectTranslations)
        .where(eq(schema.projectTranslations.translationKeyId, row.translationKeyId));
      return saved?.status;
    };
    const bulk = (update: Record<string, unknown>) =>
      callMcpTool(headers, "update_translations", {
        projectId,
        updates: [{ ...row, ...update }],
      });

    await bulk({ status: "needs_review" });
    expect(await statusOf()).toBe("needs_review");
    await bulk({});
    expect(await statusOf()).toBe("draft");
    const single = await readToolResult<{ status?: string }>(
      await callMcpTool(headers, "update_translation", {
        projectId,
        ...row,
        status: "needs_review",
      }),
    );
    expect(single.output.status).toBe("needs_review");
    expect(await statusOf()).toBe("needs_review");

    const both = (await (await bulk({ status: "draft", approve: true })).json()) as {
      result: { isError?: boolean };
    };
    expect(both.result.isError).toBe(true);
    expect(await statusOf()).toBe("needs_review");
  });

  it("rejects translator approve on update_translations before saving any row", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const translator = fixture.createWorkosIdentityForOrganization(
      stored.identity.organization,
      "translator",
    );

    if (!stored.project.teamId) {
      throw new Error("expected project team");
    }

    await grantTeamAccess(translator, stored.project.teamId);

    const { keys } = await seedFileKeys({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      sourcePath: "locales/approve.json",
      entries: [{ key: "title", text: "Approved title" }],
    });
    const [translationKey] = keys;
    if (!translationKey) {
      throw new Error("expected translation key");
    }

    const headers = await authenticatedMcpHeaders(translator);
    const result = await readToolResult<{ error?: string }>(
      await callMcpTool(headers, "update_translations", {
        projectId: stored.project.id,
        updates: [
          {
            translationKeyId: translationKey.id,
            targetLocale: "fr-FR",
            targetText: "Titre approuve",
            approve: true,
          },
        ],
      }),
    );

    expect(result).toMatchObject({
      isError: true,
      output: { error: "forbidden" },
    });

    const saved = await db
      .select({ id: schema.projectTranslations.id })
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.translationKeyId, translationKey.id));
    expect(saved).toEqual([]);
  });

  it("lets a translator mark a string needs_review but not approve it", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const translator = fixture.createWorkosIdentityForOrganization(
      stored.identity.organization,
      "translator",
    );

    if (!stored.project.teamId) {
      throw new Error("expected project team");
    }

    const translatorAuth = await grantTeamAccess(translator, stored.project.teamId);

    const { keys } = await seedFileKeys({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      sourcePath: "locales/status.json",
      entries: [{ key: "title", text: "Title" }],
    });
    const [translationKey] = keys;
    if (!translationKey) {
      throw new Error("expected translation key");
    }

    await db.insert(schema.projectTranslations).values({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      translationKeyId: translationKey.id,
      targetLocale: "fr-FR",
      text: "Titre",
      status: "draft",
      provenance: "manual",
    });

    await seedStringsTask({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      ownerUserId: translatorAuth.user.localUserId,
      translationKeyIds: [translationKey.id],
    });

    const headers = await authenticatedMcpHeaders(translator);

    const needsReview = await readToolResult<{ status?: string }>(
      await callMcpTool(headers, "set_translation_status", {
        projectId: stored.project.id,
        translationKeyId: translationKey.id,
        targetLocale: "fr-FR",
        status: "needs_review",
      }),
    );
    const approve = await readToolResult<{ error?: string }>(
      await callMcpTool(headers, "set_translation_status", {
        projectId: stored.project.id,
        translationKeyId: translationKey.id,
        targetLocale: "fr-FR",
        status: "approved",
      }),
    );

    expect(needsReview.isError).toBe(false);
    expect(needsReview.output).toMatchObject({
      id: translationKey.id,
      targetLocale: "fr-FR",
      status: "needs_review",
    });
    expect(approve).toMatchObject({
      isError: true,
      output: { error: "forbidden" },
    });

    const [saved] = await db
      .select({ status: schema.projectTranslations.status })
      .from(schema.projectTranslations)
      .where(
        and(
          eq(schema.projectTranslations.translationKeyId, translationKey.id),
          eq(schema.projectTranslations.targetLocale, "fr-FR"),
        ),
      )
      .limit(1);
    expect(saved?.status).toBe("needs_review");
  });

  describe("saving over an approved translation follows the editor's approval rule", () => {
    async function seedApproved(role: "translator" | "developer" | "reviewer") {
      const stored = await fixture.createStoredProjectFixture();
      const member = fixture.createWorkosIdentityForOrganization(
        stored.identity.organization,
        role,
      );
      const auth = await grantTeamAccess(member, stored.project.teamId!);
      const organizationId = stored.organization.id;
      const projectId = stored.project.id;
      const { keys } = await seedFileKeys({
        organizationId,
        projectId,
        sourcePath: "locales/approved.json",
        entries: [{ key: "title", text: "Title" }],
      });
      const translationKeyId = keys[0]!.id;
      await db.insert(schema.projectTranslations).values({
        organizationId,
        projectId,
        translationKeyId,
        targetLocale: "fr-FR",
        text: "Titre",
        status: "approved",
        provenance: "manual",
        reviewedByUserId: stored.user.id,
        reviewedAt: new Date("2026-10-11T00:00:00.000Z"),
      });
      await seedStringsTask({
        organizationId,
        projectId,
        ownerUserId: auth.user.localUserId,
        translationKeyIds: [translationKeyId],
      });
      const headers = await authenticatedMcpHeaders(member);
      const row = { translationKeyId, targetLocale: "fr-FR" };
      return {
        single: async (targetText: string, status?: "needs_review") =>
          readToolResult<Record<string, unknown>>(
            await callMcpTool(headers, "update_translation", {
              projectId,
              ...row,
              targetText,
              status,
            }),
          ),
        bulk: async (targetText: string, status?: "needs_review") =>
          (
            await readToolResult<{ results: Array<Record<string, unknown>> }>(
              await callMcpTool(headers, "update_translations", {
                projectId,
                updates: [{ ...row, targetText, status }],
              }),
            )
          ).output.results[0],
        sendBack: async () =>
          readToolResult<Record<string, unknown>>(
            await callMcpTool(headers, "set_translation_status", {
              projectId,
              ...row,
              status: "needs_review",
            }),
          ),
        stored: async () => {
          const [translation] = await db
            .select({
              text: schema.projectTranslations.text,
              status: schema.projectTranslations.status,
              reviewedByUserId: schema.projectTranslations.reviewedByUserId,
            })
            .from(schema.projectTranslations)
            .where(eq(schema.projectTranslations.translationKeyId, translationKeyId));
          return translation;
        },
        approved: { text: "Titre", status: "approved", reviewedByUserId: stored.user.id },
      };
    }

    it.each(["translator", "developer"] as const)("a %s keeps it as it is", async (role) => {
      const seeded = await seedApproved(role);

      expect(await seeded.single("Nouveau titre")).toMatchObject({
        isError: true,
        output: { error: "translation_approved" },
      });
      expect(await seeded.bulk("Nouveau titre")).toMatchObject({
        ok: false,
        error: "translation_approved",
        message: expect.stringContaining("reviewer"),
      });
      expect(await seeded.sendBack()).toMatchObject({
        isError: true,
        output: { error: "translation_approved" },
      });
      // Asking for a status follows the same rule.
      expect(await seeded.single("Nouveau titre", "needs_review")).toMatchObject({
        isError: true,
        output: { error: "translation_approved" },
      });
      expect(await seeded.bulk("Nouveau titre", "needs_review")).toMatchObject({
        ok: false,
        error: "translation_approved",
      });
      expect(await seeded.bulk("Titre", "needs_review")).toMatchObject({
        ok: true,
        status: "approved",
      });
      // Its current text is no change.
      expect(await seeded.single("Titre")).toMatchObject({
        isError: false,
        output: { targetText: "Titre", status: "approved" },
      });
      expect(await seeded.stored()).toEqual(seeded.approved);
    });

    it("a reviewer can send it back to review", async () => {
      const seeded = await seedApproved("reviewer");

      expect(await seeded.sendBack()).toMatchObject({ isError: false });
      expect(await seeded.stored()).toMatchObject({ text: "Titre", status: "needs_review" });
    });

    it("a reviewer can change it", async () => {
      const seeded = await seedApproved("reviewer");

      expect(await seeded.single("Nouveau titre")).toMatchObject({ isError: false });
      expect(await seeded.stored()).toMatchObject({ text: "Nouveau titre", status: "draft" });
    });
  });

  it("holds a translator's writes to the strings of their open tasks", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const translator = fixture.createWorkosIdentityForOrganization(
      stored.identity.organization,
      "translator",
    );
    if (!stored.project.teamId) {
      throw new Error("expected project team");
    }
    const organizationId = stored.organization.id;
    const projectId = stored.project.id;
    const translatorAuth = await grantTeamAccess(translator, stored.project.teamId);
    const { keys } = await seedFileKeys({
      organizationId,
      projectId,
      sourcePath: "locales/tasks.json",
      entries: [
        { key: "inside", text: "Inside" },
        { key: "outside", text: "Outside" },
      ],
    });
    const inside = keys.find(({ key }) => key === "inside")!.id;
    const outside = keys.find(({ key }) => key === "outside")!.id;
    await db.insert(schema.projectTranslations).values({
      organizationId,
      projectId,
      translationKeyId: outside,
      targetLocale: "fr-FR",
      text: "Dehors",
      status: "draft",
      provenance: "manual",
    });
    await seedStringsTask({
      organizationId,
      projectId,
      ownerUserId: translatorAuth.user.localUserId,
      translationKeyIds: [inside],
    });
    const headers = await authenticatedMcpHeaders(translator);
    const write = async (tool: string, args: Record<string, unknown>) =>
      readToolResult<Record<string, unknown>>(
        await callMcpTool(headers, tool, { projectId, ...args }),
      );

    const outsideString = { translationKeyId: outside, targetLocale: "fr-FR" };
    const refused = { isError: true, output: { error: "outside_assigned_task" } };
    expect(
      await write("update_translation", { ...outsideString, targetText: "Changed" }),
    ).toMatchObject(refused);
    expect(
      await write("set_translation_status", { ...outsideString, status: "needs_review" }),
    ).toMatchObject(refused);
    expect(
      await write("update_translations", {
        updates: [
          { ...outsideString, targetText: "Changed" },
          { translationKeyId: inside, targetLocale: "fr-FR", targetText: "Dedans" },
        ],
      }),
    ).toMatchObject({
      isError: false,
      output: {
        saved: 1,
        failed: 1,
        results: [
          { translationKeyId: outside, ok: false, error: "outside_assigned_task" },
          { translationKeyId: inside, ok: true },
        ],
      },
    });

    const rows = await db
      .select({
        translationKeyId: schema.projectTranslations.translationKeyId,
        text: schema.projectTranslations.text,
        status: schema.projectTranslations.status,
      })
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.projectId, projectId));
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        { translationKeyId: outside, text: "Dehors", status: "draft" },
        { translationKeyId: inside, text: "Dedans", status: "draft" },
      ]),
    );
  });

  it("forbids read-only members from updating translations", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const member = fixture.createWorkosIdentityForOrganization(
      stored.identity.organization,
      "member",
    );

    if (!stored.project.teamId) {
      throw new Error("expected project team");
    }

    await grantTeamAccess(member, stored.project.teamId);

    const { keys } = await seedFileKeys({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      sourcePath: "locales/member.json",
      entries: [{ key: "hello", text: "Hello" }],
    });
    const [translationKey] = keys;
    if (!translationKey) {
      throw new Error("expected translation key");
    }

    const headers = await authenticatedMcpHeaders(member);
    const result = await readToolResult<{ error?: string }>(
      await callMcpTool(headers, "update_translations", {
        projectId: stored.project.id,
        updates: [
          {
            translationKeyId: translationKey.id,
            targetLocale: "fr-FR",
            targetText: "Bonjour",
          },
        ],
      }),
    );

    expect(result).toMatchObject({
      isError: true,
      output: { error: "forbidden" },
    });
  });

  it("round-trips a translator comment on one translation", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const translator = fixture.createWorkosIdentityForOrganization(
      stored.identity.organization,
      "translator",
    );

    if (!stored.project.teamId) {
      throw new Error("expected project team");
    }

    await grantTeamAccess(translator, stored.project.teamId);

    const { keys } = await seedFileKeys({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      sourcePath: "locales/comments.json",
      entries: [{ key: "title", text: "Title" }],
    });
    const [translationKey] = keys;
    if (!translationKey) {
      throw new Error("expected translation key");
    }

    const headers = await authenticatedMcpHeaders(translator);
    const added = await readToolResult<{
      comment?: { id: string; text: string; author: string | null };
    }>(
      await callMcpTool(headers, "add_translation_comment", {
        projectId: stored.project.id,
        translationKeyId: translationKey.id,
        targetLocale: "fr-FR",
        text: "Use formal tone.",
      }),
    );

    expect(added.isError).toBe(false);
    expect(added.output.comment).toEqual(
      expect.objectContaining({
        text: "Use formal tone.",
      }),
    );

    const listed = await readToolResult<{
      comments?: Array<{ id: string; text: string }>;
    }>(
      await callMcpTool(headers, "list_translation_comments", {
        projectId: stored.project.id,
        translationKeyId: translationKey.id,
        targetLocale: "fr-FR",
      }),
    );

    expect(listed.isError).toBe(false);
    expect(listed.output.comments).toEqual([
      expect.objectContaining({
        id: added.output.comment?.id,
        text: "Use formal tone.",
      }),
    ]);
  });

  it("forbids read-only members from adding comments", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const member = fixture.createWorkosIdentityForOrganization(
      stored.identity.organization,
      "member",
    );

    if (!stored.project.teamId) {
      throw new Error("expected project team");
    }

    await grantTeamAccess(member, stored.project.teamId);

    const { keys } = await seedFileKeys({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      sourcePath: "locales/member-comment.json",
      entries: [{ key: "hello", text: "Hello" }],
    });
    const [translationKey] = keys;
    if (!translationKey) {
      throw new Error("expected translation key");
    }

    const headers = await authenticatedMcpHeaders(member);
    const result = await readToolResult<{ error?: string }>(
      await callMcpTool(headers, "add_translation_comment", {
        projectId: stored.project.id,
        translationKeyId: translationKey.id,
        targetLocale: "fr-FR",
        text: "Looks good.",
      }),
    );

    expect(result).toMatchObject({
      isError: true,
      output: { error: "forbidden" },
    });

    const comments = await db
      .select({ id: schema.projectTranslationComments.id })
      .from(schema.projectTranslationComments)
      .where(eq(schema.projectTranslationComments.translationKeyId, translationKey.id));
    expect(comments).toEqual([]);
  });

  it("does not list comments for a locale the project does not target", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const { keys } = await seedFileKeys({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      sourcePath: "locales/locale.json",
      entries: [{ key: "hello", text: "Hello" }],
    });
    const [translationKey] = keys;
    if (!translationKey) {
      throw new Error("expected translation key");
    }

    const headers = await authenticatedMcpHeaders(stored.identity);
    const result = await readToolResult<{ error?: string }>(
      await callMcpTool(headers, "list_translation_comments", {
        projectId: stored.project.id,
        translationKeyId: translationKey.id,
        targetLocale: "de-DE",
      }),
    );

    expect(result).toMatchObject({
      isError: true,
      output: { error: "translation_not_found" },
    });
  });
  it("keeps an owning team limited to some languages out of the others", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const reviewer = fixture.createWorkosIdentityForOrganization(
      stored.identity.organization,
      "reviewer",
    );

    if (!stored.project.teamId) {
      throw new Error("expected project team");
    }

    await db
      .update(schema.projects)
      .set({ targetLocales: ["fr-FR", "es-ES"], owningTeamLocales: ["fr-FR"] })
      .where(eq(schema.projects.id, stored.project.id));
    await grantTeamAccess(reviewer, stored.project.teamId);

    const { keys } = await seedFileKeys({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      sourcePath: "locales/limited.json",
      entries: [{ key: "title", text: "Title" }],
    });
    const [translationKey] = keys;
    if (!translationKey) {
      throw new Error("expected translation key");
    }

    await db.insert(schema.projectTranslations).values({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      translationKeyId: translationKey.id,
      targetLocale: "es-ES",
      text: "Título",
      status: "draft",
      provenance: "manual",
    });

    const headers = await authenticatedMcpHeaders(reviewer);

    const update = await readToolResult<{
      saved?: number;
      failed?: number;
      results?: Array<{ targetLocale: string; ok: boolean; error?: string }>;
    }>(
      await callMcpTool(headers, "update_translations", {
        projectId: stored.project.id,
        updates: [
          { translationKeyId: translationKey.id, targetLocale: "fr-FR", targetText: "Titre" },
          { translationKeyId: translationKey.id, targetLocale: "es-ES", targetText: "Otro" },
        ],
      }),
    );
    expect(update.isError).toBe(false);
    expect(update.output).toMatchObject({
      saved: 1,
      failed: 1,
      results: [
        { targetLocale: "fr-FR", ok: true },
        { targetLocale: "es-ES", ok: false, error: "locale_forbidden" },
      ],
    });

    for (const status of ["approved", "needs_review"] as const) {
      const result = await readToolResult<{ error?: string }>(
        await callMcpTool(headers, "set_translation_status", {
          projectId: stored.project.id,
          translationKeyId: translationKey.id,
          targetLocale: "es-ES",
          status,
        }),
      );
      expect(result, status).toMatchObject({
        isError: true,
        output: { error: "locale_forbidden" },
      });
    }

    const comment = await readToolResult<{ error?: string }>(
      await callMcpTool(headers, "add_translation_comment", {
        projectId: stored.project.id,
        translationKeyId: translationKey.id,
        targetLocale: "es-ES",
        text: "Looks off",
      }),
    );
    expect(comment).toMatchObject({ isError: true, output: { error: "locale_forbidden" } });

    const comments = await readToolResult<{ error?: string }>(
      await callMcpTool(headers, "list_translation_comments", {
        projectId: stored.project.id,
        translationKeyId: translationKey.id,
        targetLocale: "es-ES",
      }),
    );
    expect(comments).toMatchObject({
      isError: true,
      output: { error: "translation_not_found" },
    });

    const [spanish] = await db
      .select({ text: schema.projectTranslations.text, status: schema.projectTranslations.status })
      .from(schema.projectTranslations)
      .where(
        and(
          eq(schema.projectTranslations.translationKeyId, translationKey.id),
          eq(schema.projectTranslations.targetLocale, "es-ES"),
        ),
      )
      .limit(1);
    expect(spanish).toEqual({ text: "Título", status: "draft" });
  });
  it("holds jobs and issues to the owning team's languages", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const translator = fixture.createWorkosIdentityForOrganization(
      stored.identity.organization,
      "translator",
    );

    if (!stored.project.teamId) {
      throw new Error("expected project team");
    }

    await db
      .update(schema.projects)
      .set({ targetLocales: ["fr-FR", "es-ES"], owningTeamLocales: ["fr-FR"] })
      .where(eq(schema.projects.id, stored.project.id));
    const translatorAuth = await grantTeamAccess(translator, stored.project.teamId);

    const [spanishIssue] = await db
      .insert(schema.issueSheetIssues)
      .values({
        organizationId: stored.organization.id,
        projectId: stored.project.id,
        number: 900,
        title: "Spanish issue",
        targetLocale: "es-ES",
      })
      .returning({ id: schema.issueSheetIssues.id });
    const ownJobId = `job_${randomUUID()}`;
    await insertJobs(db, {
      values: {
        id: ownJobId,
        organizationId: stored.organization.id,
        projectId: stored.project.id,
        createdByUserId: translatorAuth.user.localUserId,
        kind: "translation",
        status: "queued",
        inputPayload: { targetLocales: ["es-ES"] },
      },
    });

    const headers = await authenticatedMcpHeaders(translator);
    const call = async (name: string, args: Record<string, unknown>) =>
      readToolResult<{ error?: string; id?: string }>(await callMcpTool(headers, name, args));
    const projectId = stored.project.id;

    for (const targetLocales of [["es-ES"], ["fr-FR", "es-ES"]]) {
      const workflow = await call("run_workflow", {
        projectId,
        type: "string",
        sourceText: "Hello",
        sourceLocale: "en-US",
        targetLocales,
      });
      expect(workflow).toMatchObject({ isError: true, output: { error: "forbidden" } });
    }
    for (const [name, args] of [
      ["update_job", { title: "Renamed" }],
      ["cancel_job", {}],
    ] as const) {
      const result = await call(name, { jobId: ownJobId, ...args });
      expect(result, name).toMatchObject({ isError: true, output: { error: "forbidden" } });
    }

    const refused = { isError: true, output: { error: "locale_forbidden" } };
    expect(
      await call("create_issue", { projectId, title: "Spanish", targetLocale: "es-ES" }),
    ).toMatchObject(refused);
    expect(
      await call("update_issue", { projectId, issueId: spanishIssue!.id, title: "Changed" }),
    ).toMatchObject(refused);

    const french = await call("create_issue", {
      projectId,
      title: "French",
      targetLocale: "fr-FR",
    });
    expect(french.isError).toBe(false);
    expect(
      await call("update_issue", { projectId, issueId: french.output.id, title: "French again" }),
    ).toMatchObject({ isError: false });
    // Nor may an issue move to a language they cannot edit.
    expect(
      await call("update_issue", {
        projectId,
        issueId: french.output.id,
        targetLocale: "es-ES",
      }),
    ).toMatchObject(refused);
    expect(await call("create_issue", { projectId, title: "No language" })).toMatchObject({
      isError: false,
    });

    const issues = await db
      .select({
        title: schema.issueSheetIssues.title,
        targetLocale: schema.issueSheetIssues.targetLocale,
      })
      .from(schema.issueSheetIssues)
      .where(eq(schema.issueSheetIssues.projectId, projectId));
    expect(issues).toHaveLength(3);
    expect(issues).toEqual(
      expect.arrayContaining([
        { title: "Spanish issue", targetLocale: "es-ES" },
        { title: "French again", targetLocale: "fr-FR" },
        { title: "No language", targetLocale: null },
      ]),
    );
    const jobs = await db
      .select({ id: schema.jobs.id, status: schema.jobs.status })
      .from(schema.jobs)
      .where(eq(schema.jobs.projectId, projectId));
    expect(jobs).toEqual([{ id: ownJobId, status: "queued" }]);
  });
  it("lets a translator grant edit but not approve beyond the owning team's languages", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const reviewer = fixture.createWorkosIdentityForOrganization(
      stored.identity.organization,
      "reviewer",
    );

    if (!stored.project.teamId) {
      throw new Error("expected project team");
    }

    await db
      .update(schema.projects)
      .set({ targetLocales: ["fr-FR", "es-ES"], owningTeamLocales: ["fr-FR"] })
      .where(eq(schema.projects.id, stored.project.id));
    const reviewerAuth = await grantTeamAccess(reviewer, stored.project.teamId);
    await db.insert(schema.projectAccessGrants).values({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      userId: reviewerAuth.user.localUserId,
      role: "translator",
      locales: ["es-ES"],
    });

    const { keys } = await seedFileKeys({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      sourcePath: "locales/granted.json",
      entries: [{ key: "title", text: "Title" }],
    });
    const [translationKey] = keys;
    if (!translationKey) {
      throw new Error("expected translation key");
    }

    await db.insert(schema.projectTranslations).values({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      translationKeyId: translationKey.id,
      targetLocale: "es-ES",
      text: "Título",
      status: "draft",
      provenance: "manual",
    });

    async function readSpanish() {
      const [row] = await db
        .select({
          text: schema.projectTranslations.text,
          status: schema.projectTranslations.status,
        })
        .from(schema.projectTranslations)
        .where(
          and(
            eq(schema.projectTranslations.translationKeyId, translationKey!.id),
            eq(schema.projectTranslations.targetLocale, "es-ES"),
          ),
        )
        .limit(1);
      return row;
    }

    const headers = await authenticatedMcpHeaders(reviewer);
    const updateSpanish = async (approve: boolean) =>
      readToolResult<{
        saved?: number;
        results?: Array<{ targetLocale: string; ok: boolean; error?: string }>;
      }>(
        await callMcpTool(headers, "update_translations", {
          projectId: stored.project.id,
          updates: [
            {
              translationKeyId: translationKey.id,
              targetLocale: "es-ES",
              targetText: approve ? "Título aprobado" : "Título nuevo",
              approve,
            },
          ],
        }),
      );

    // The workspace role may approve, but the Spanish grant only lets them translate.
    expect((await updateSpanish(true)).output).toMatchObject({
      saved: 0,
      results: [{ targetLocale: "es-ES", ok: false, error: "locale_forbidden" }],
    });
    expect(await readSpanish()).toEqual({ text: "Título", status: "draft" });

    const approveStatus = await readToolResult<{ error?: string }>(
      await callMcpTool(headers, "set_translation_status", {
        projectId: stored.project.id,
        translationKeyId: translationKey.id,
        targetLocale: "es-ES",
        status: "approved",
      }),
    );
    expect(approveStatus).toMatchObject({
      isError: true,
      output: { error: "locale_forbidden" },
    });
    expect(await readSpanish()).toEqual({ text: "Título", status: "draft" });

    expect((await updateSpanish(false)).output).toMatchObject({
      saved: 1,
      results: [{ targetLocale: "es-ES", ok: true }],
    });
    expect(await readSpanish()).toEqual({ text: "Título nuevo", status: "draft" });

    // Changing approved text needs the approve right in that language, whatever the role.
    await db
      .update(schema.projectTranslations)
      .set({ text: "Título", status: "approved" })
      .where(
        and(
          eq(schema.projectTranslations.translationKeyId, translationKey.id),
          eq(schema.projectTranslations.targetLocale, "es-ES"),
        ),
      );
    expect((await updateSpanish(false)).output).toMatchObject({
      saved: 0,
      results: [{ targetLocale: "es-ES", ok: false, error: "translation_approved" }],
    });
    expect(await readSpanish()).toEqual({ text: "Título", status: "approved" });
  });

  it("applies the owning team's language limit to the single-translation and download tools", async () => {
    const stored = await fixture.createStoredProjectFixture();
    const reviewer = fixture.createWorkosIdentityForOrganization(
      stored.identity.organization,
      "reviewer",
    );

    if (!stored.project.teamId) {
      throw new Error("expected project team");
    }

    await db
      .update(schema.projects)
      .set({ targetLocales: ["fr-FR", "es-ES"], owningTeamLocales: ["fr-FR"] })
      .where(eq(schema.projects.id, stored.project.id));
    await grantTeamAccess(reviewer, stored.project.teamId);

    const sourcePath = "locales/limited-single.json";
    const { keys } = await seedFileKeys({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      sourcePath,
      entries: [{ key: "title", text: "Title" }],
    });
    const [translationKey] = keys;
    if (!translationKey) {
      throw new Error("expected translation key");
    }

    await db.insert(schema.projectTranslations).values({
      organizationId: stored.organization.id,
      projectId: stored.project.id,
      translationKeyId: translationKey.id,
      targetLocale: "es-ES",
      text: "Título",
      status: "draft",
      provenance: "manual",
    });

    const headers = await authenticatedMcpHeaders(reviewer);

    for (const approve of [false, true]) {
      const update = await readToolResult<{ error?: string }>(
        await callMcpTool(headers, "update_translation", {
          projectId: stored.project.id,
          translationKeyId: translationKey.id,
          targetLocale: "es-ES",
          targetText: "Otro",
          approve,
        }),
      );
      expect(update, `approve=${approve}`).toMatchObject({
        isError: true,
        output: { error: "locale_forbidden" },
      });
    }

    const [spanish] = await db
      .select({ text: schema.projectTranslations.text, status: schema.projectTranslations.status })
      .from(schema.projectTranslations)
      .where(
        and(
          eq(schema.projectTranslations.translationKeyId, translationKey.id),
          eq(schema.projectTranslations.targetLocale, "es-ES"),
        ),
      )
      .limit(1);
    expect(spanish).toEqual({ text: "Título", status: "draft" });

    const french = await readToolResult<{ error?: string }>(
      await callMcpTool(headers, "update_translation", {
        projectId: stored.project.id,
        translationKeyId: translationKey.id,
        targetLocale: "fr-FR",
        targetText: "Titre",
      }),
    );
    expect(french.isError).toBe(false);

    const getSpanish = await readToolResult<{ error?: string }>(
      await callMcpTool(headers, "get_translation", {
        projectId: stored.project.id,
        translationKeyId: translationKey.id,
        targetLocale: "es-ES",
      }),
    );
    expect(getSpanish).toMatchObject({
      isError: true,
      output: { error: "translation_not_found" },
    });

    const getFrench = await readToolResult<{ error?: string }>(
      await callMcpTool(headers, "get_translation", {
        projectId: stored.project.id,
        translationKeyId: translationKey.id,
        targetLocale: "fr-FR",
      }),
    );
    expect(getFrench.isError).toBe(false);

    const listAll = await readToolResult<{
      total?: number;
      translations?: Array<{ targetLocale: string | null }>;
    }>(await callMcpTool(headers, "list_translations", { projectId: stored.project.id }));
    expect(listAll.isError).toBe(false);
    expect(listAll.output.translations?.map((row) => row.targetLocale)).toEqual(["fr-FR"]);
    expect(listAll.output.total).toBe(1);

    const listSpanish = await readToolResult<{ error?: string }>(
      await callMcpTool(headers, "list_translations", {
        projectId: stored.project.id,
        targetLocale: "es-ES",
      }),
    );
    expect(listSpanish).toMatchObject({ isError: true, output: { error: "locale_forbidden" } });

    const downloadSpanish = await readToolResult<{ error?: string }>(
      await callMcpTool(headers, "download_translations", {
        projectId: stored.project.id,
        sourcePath,
        locale: "es-ES",
      }),
    );
    expect(downloadSpanish).toMatchObject({
      isError: true,
      output: { error: "locale_forbidden" },
    });

    const downloadFrench = await readToolResult<{ error?: string }>(
      await callMcpTool(headers, "download_translations", {
        projectId: stored.project.id,
        sourcePath,
        locale: "fr-FR",
      }),
    );
    expect(downloadFrench.output.error).not.toBe("locale_forbidden");
  });
});
