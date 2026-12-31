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
import { DrizzleQueryError } from "drizzle-orm/errors";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const failures = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock("@/api/routes/mcp/mcp-project-status", () => ({ loadMcpProjectStatus: failures.query }));
vi.mock("@/api/routes/mcp/mcp-download-translations", () => ({
  downloadMcpTranslations: failures.query,
}));

import { createWorkspaceToolsFixture } from "@/api/routes/mcp/workspace-tools/workspace-tools.fixture";
import { db, schema } from "@/lib/database/client";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

const fixture = createWorkspaceToolsFixture();

beforeEach(() => fixture.reset());
afterEach(() => fixture.cleanup());

describe("a tool whose database query fails", () => {
  it.each([
    ["get_project_status", {}],
    ["download_translations", { locale: "fr-FR" }],
  ])("%s keeps the SQL from the caller", async (tool, args) => {
    failures.query.mockRejectedValue(
      new DrizzleQueryError(
        'select count(*) from "project_translation_keys" where "id" = $1',
        ["secret-parameter"],
        new Error("timeout exceeded when trying to connect"),
      ),
    );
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

    expect(await call(tool, { projectId, sourcePath: "lang/en-US.json", ...args })).toEqual({
      isError: true,
      output: { error: "internal_error", message: "Something went wrong. Try again." },
    });
  });
});
