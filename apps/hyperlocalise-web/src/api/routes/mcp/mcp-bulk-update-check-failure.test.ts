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
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

const { update } = vi.hoisted(() => ({ update: vi.fn() }));

vi.mock("@/api/routes/mcp/mcp-update-translation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/routes/mcp/mcp-update-translation")>()),
  updateMcpTranslation: update,
}));

import { createWorkspaceToolsFixture } from "@/api/routes/mcp/workspace-tools/workspace-tools.fixture";
import { db, schema } from "@/lib/database/client";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

const fixture = createWorkspaceToolsFixture();

beforeEach(() => {
  update.mockReset();
  return fixture.reset();
});
afterEach(() => {
  vi.restoreAllMocks();
  return fixture.cleanup();
});

async function saveFourRows() {
  const { call, context } = await fixture.signIn();
  const organizationId = context.organization.localOrganizationId;
  const team = await ensureDefaultWorkspaceTeam(organizationId);
  const projectId = `project_${crypto.randomUUID()}`;
  await db.insert(schema.projects).values({
    id: projectId,
    identifier: uniqueTestProjectIdentifier(),
    organizationId,
    teamId: team.id,
    createdByUserId: context.user.localUserId,
    name: "Docs",
    description: "",
    translationContext: "",
    sourceLocale: "en-US",
    targetLocales: ["fr-FR"],
  });
  const { output } = await call("update_translations", {
    projectId,
    updates: Array.from({ length: 4 }, () => ({
      translationKeyId: crypto.randomUUID(),
      targetLocale: "fr-FR",
      targetText: "Bonjour",
    })),
  });

  return output;
}

const SAVED = { ok: true, value: { status: "draft", updatedAt: "2026-12-29" } };

it("stops a bulk save at the first check that cannot run, and says so for every row", async () => {
  const unavailable = { error: "qa_check_unavailable", message: "The check could not run." };
  update.mockResolvedValueOnce(SAVED).mockResolvedValue({ ok: false, ...unavailable });

  expect(await saveFourRows()).toMatchObject({
    saved: 1,
    failed: 3,
    results: [{ ok: true }, unavailable, unavailable, unavailable],
  });
  expect(update).toHaveBeenCalledTimes(2);
});

it("stops a bulk save when its checks are slow, and says which rows were not tried", async () => {
  const now = Date.now.bind(Date);
  let waited = 0;
  vi.spyOn(Date, "now").mockImplementation(() => now() + waited);
  update.mockImplementation(async () => {
    waited += 25_000;
    return SAVED;
  });

  expect(await saveFourRows()).toMatchObject({
    saved: 2,
    failed: 2,
    results: [{ ok: true }, { ok: true }, { error: "not_attempted" }, { error: "not_attempted" }],
  });
  expect(update).toHaveBeenCalledTimes(2);
});
