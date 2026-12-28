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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { generateMcpToken, hashMcpToken } from "@/api/auth/mcp";
import { createMcpTestApp } from "@/api/routes/mcp/mcp.fixture";
import { db, schema } from "@/lib/database/client";

import { createWorkspaceToolsFixture, PROJECT } from "./workspace-tools.fixture";

const { resolveApiAuthContextFromSessionMock } = vi.hoisted(() => ({
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/auth/workos-session")>()),
  resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
}));

const fixture = createWorkspaceToolsFixture();
beforeEach(() => fixture.reset());
afterEach(() => fixture.cleanup());

const id = () => randomUUID();

/** Signs in, with a project of the database that has AI off. go-svc still answers for it. */
async function signInWithClosedProject() {
  const session = await fixture.signIn();
  const organizationId = session.context.organization.localOrganizationId;
  const projectId = `project_${id()}`;
  await db.insert(schema.projects).values({
    id: projectId,
    organizationId,
    name: "Contracts",
    identifier: `P${projectId.slice(-9).toUpperCase()}`,
    sourceLocale: "en-US",
    targetLocales: ["fr-FR"],
    aiDisabled: true,
  });
  fixture.answer(`GET /projects/${projectId}`, {
    project: { ...PROJECT, id: projectId, name: "Contracts" },
  });
  return { ...session, organizationId, projectId };
}

describe("MCP and the AI switch", () => {
  it("refuses a client of a workspace that has AI off", async () => {
    const { context } = await fixture.signIn();
    const organizationId = context.organization.localOrganizationId;
    await db
      .update(schema.organizations)
      .set({ aiDisabled: true })
      .where(eq(schema.organizations.id, organizationId));
    const accessToken = generateMcpToken();
    await db.insert(schema.mcpSessions).values({
      userId: context.user.localUserId,
      organizationId,
      scope: "mcp",
      accessTokenHash: hashMcpToken(accessToken),
      refreshTokenHash: hashMcpToken(generateMcpToken()),
      expiresAt: new Date(Date.now() + 60_000),
      refreshExpiresAt: new Date(Date.now() + 120_000),
    });

    const response = await createMcpTestApp().request("http://localhost/mcp", {
      method: "POST",
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json, text/event-stream",
        "content-type": "application/json",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "ai_disabled",
      message: "AI is switched off for this workspace.",
    });
  });

  it("opens no project that has AI off, through go-svc or the database", async () => {
    const { call, projectId } = await signInWithClosedProject();

    expect(await call("branches", { project: projectId })).toEqual({
      isError: true,
      output: expect.objectContaining({ error: "ai_disabled" }),
    });
    expect((await call("list_projects")).output.projects).toEqual([]);
    expect((await call("get_project", { projectId })).output.project).toBeNull();
    // Nothing was asked of go-svc but which project it is.
    expect(fixture.sent()).toEqual([
      { method: "GET", path: `/projects/${projectId}`, body: undefined },
    ]);
  });

  it("lists no automation, memory, dictionary or guideline that only such projects use", async () => {
    const { call, organizationId, projectId } = await signInWithClosedProject();
    const [memory] = await db
      .insert(schema.memories)
      .values({ organizationId, name: "Contracts" })
      .returning({ id: schema.memories.id });
    await db
      .insert(schema.projectMemories)
      .values({ organizationId, projectId, memoryId: memory!.id });
    const [dictionary] = await db
      .insert(schema.spellcheckDictionaries)
      .values({ organizationId, name: "Contracts" })
      .returning({ id: schema.spellcheckDictionaries.id });
    await db
      .insert(schema.projectSpellcheckDictionaries)
      .values({ organizationId, projectId, dictionaryId: dictionary!.id });

    const open = { id: id(), name: "Website" };
    fixture.answer("GET /translation-memories?limit=100&offset=0", {
      memories: [{ id: memory!.id, name: "Contracts" }, open],
      total: 2,
    });
    fixture.answer("GET /dictionaries?limit=100&offset=0", {
      dictionaries: [{ id: dictionary!.id, name: "Contracts" }, open],
      total: 2,
    });
    fixture.answer("GET /automations?limit=100&offset=0", {
      automations: [
        { id: id(), name: "Contracts", projectId },
        { id: id(), name: "Website", projectId: null },
      ],
    });

    const { output: memories } = await call("translation_memories");
    expect(memories).toMatchObject({ translationMemories: [{ name: "Website" }], total: 1 });
    const { output: dictionaries } = await call("dictionaries");
    expect(dictionaries).toMatchObject({ dictionaries: [{ name: "Website" }] });
    const { output: automations } = await call("automations");
    expect(automations).toMatchObject({ automations: [{ name: "Website" }] });

    fixture.answer(`GET /translation-memories/${memory!.id}`, {
      memory: { id: memory!.id, name: "Contracts" },
    });
    expect(await call("translation_memory", { id: memory!.id })).toMatchObject({
      isError: true,
      output: { error: "memory_not_found" },
    });
  });
});
