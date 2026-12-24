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

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { E2E_BASE_URL } from "../constants";
import {
  completeEmulatorLogin,
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { ACCESS_CHANGE, openSecondBrowser } from "../helpers/access-fixture";
import { waitForActivityEvents } from "../helpers/activity-log-fixture";
import { readAutomation } from "../helpers/automation-fixture";
import { runCron } from "../helpers/cron";
import { addEmulatorMembership } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { mcpStatus, signInMcpClient } from "../helpers/mcp-client";
import { expectKeptOut, openMembersPage, orgRequest } from "../helpers/members";
import { createApiKey, publicApiRequest } from "../helpers/public-api";

const TEST_TIMEOUT_MS = 300_000;

/** An automation that is due now, and a public chat. The archived workspace must stop both. */
async function seedRunningAutomations(organizationId: string, projectId: string) {
  const [scheduled, chat] = await db
    .insert(schema.workspaceAutomations)
    .values([
      {
        organizationId,
        projectId,
        name: `Due ${randomUUID().slice(0, 8)}`,
        instructions: "Ask one question.",
        triggerConfig: {
          mode: "scheduled",
          schedule: { cadence: "hourly", hourUtc: 0, dayOfWeek: 1, timezone: "UTC" },
        },
        toolConfig: { createIssue: { enabled: true } },
        nextRunAt: new Date(Date.now() - 60_000),
      },
      {
        organizationId,
        projectId,
        name: `Chat ${randomUUID().slice(0, 8)}`,
        instructions: "Answer visitors.",
        triggerConfig: { mode: "web_chat" },
      },
    ])
    .returning({ id: schema.workspaceAutomations.id });
  return { scheduledId: scheduled!.id, chatId: chat!.id };
}

describe("archiving a workspace", () => {
  useE2eBrowser();

  // Archiving has no button in the app yet, so the admin's own session calls the API. That other
  // roles are refused is in workspace-rename.e2e.ts.

  // @journey people.archive
  it(
    "refuses everyone at once, in the app, the APIs and MCP, and stops what ran by itself",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(admin, "Archive E2E");
      const { organizationId, projectId } = project;
      const { secret } = await createApiKey(page, admin);
      const authorization = await openMembersPage(page, admin);
      const api = (method: "GET" | "DELETE", path: string) =>
        orgRequest(authorization, admin.organizationSlug, method, path);

      // This person has a second workspace, which must stay open to them.
      const own = await provisionWorkspaceIdentity();
      const membershipId = await addEmulatorMembership({
        user: own,
        organization: admin,
        role: "translator",
      });
      const guest = {
        ...own,
        workosMembershipId: membershipId,
        workosOrganizationId: admin.workosOrganizationId,
        organizationName: admin.organizationName,
        organizationSlug: admin.organizationSlug,
      };
      const member = await provisionWorkspaceMember(admin, "translator");

      const memberBrowser = await openSecondBrowser(page);
      const guestBrowser = await openSecondBrowser(page);
      try {
        const { tokens } = await signInMcpClient(memberBrowser.page, member);
        await loginAsIdentity(memberBrowser.page, member);
        await loginAsIdentity(guestBrowser.page, guest);
        const { scheduledId, chatId } = await seedRunningAutomations(organizationId, projectId);
        const chatUrl = `${E2E_BASE_URL}/api/public/web-chat/${admin.organizationSlug}/${chatId}`;

        // Everything answers before, so archiving is what ends it.
        expect((await api("GET", `/projects/${projectId}`)).status).toBe(200);
        expect((await publicApiRequest(secret, "/v1/projects")).status).toBe(200);
        expect(await mcpStatus(tokens.accessToken)).toBe(200);
        expect(await (await fetch(chatUrl)).json()).toMatchObject({ agent: { status: "active" } });

        expect((await api("DELETE", "/workspace")).status).toBe(204);

        const [workspace] = await db
          .select()
          .from(schema.organizations)
          .where(eq(schema.organizations.id, organizationId));
        expect(workspace).toMatchObject({
          lifecycleStatus: "archived",
          archivedAt: expect.any(Date),
          slug: admin.organizationSlug,
        });
        await waitForActivityEvents(organizationId, "workspace_archived", 1);

        await vi.waitFor(async () => {
          expect((await api("GET", `/projects/${projectId}`)).status).toBe(403);
          const withKey = await publicApiRequest(secret, "/v1/projects");
          expect([withKey.status, await withKey.json()]).toMatchObject([
            403,
            { error: "workspace_archived" },
          ]);
          expect(await mcpStatus(tokens.accessToken)).toBe(403);
        }, ACCESS_CHANGE);

        // Its schedule and its public chat stop too, as nobody can open the workspace to do it.
        await runCron("github-repository-automation-dispatch");
        expect((await readAutomation(scheduledId)).status).toBe("paused");
        expect(
          await db.$count(
            schema.workspaceAutomationRuns,
            eq(schema.workspaceAutomationRuns.organizationId, organizationId),
          ),
        ).toBe(0);
        expect(await (await fetch(chatUrl)).json()).toMatchObject({ agent: { status: "paused" } });

        // A workspace archived before archiving did that is stopped by the next scheduled run.
        await db
          .update(schema.workspaceAutomations)
          .set({ status: "active", nextRunAt: new Date(Date.now() - 60_000) })
          .where(eq(schema.workspaceAutomations.organizationId, organizationId));
        const [workflow] = await db
          .insert(schema.visualWorkflows)
          .values({ organizationId, name: "Still on", status: "active" })
          .returning({ id: schema.visualWorkflows.id });
        await runCron("github-repository-automation-dispatch");
        const [stopped] = await db
          .select({ status: schema.visualWorkflows.status })
          .from(schema.visualWorkflows)
          .where(eq(schema.visualWorkflows.id, workflow!.id));
        expect(stopped).toEqual({ status: "paused" });
        for (const id of [scheduledId, chatId]) {
          expect((await readAutomation(id)).status).toBe("paused");
        }
        expect(
          await db.$count(
            schema.workspaceAutomationRuns,
            eq(schema.workspaceAutomationRuns.organizationId, organizationId),
          ),
        ).toBe(0);

        // People who are signed in are sent away: to a page that says why, or to their other
        // workspace.
        for (const deniedPage of [page, memberBrowser.page]) {
          await expectKeptOut(deniedPage, admin.organizationSlug);
          expect(new URL(deniedPage.url()).searchParams.get("reason")).toBe("workspace-archived");
          // The page has its text in its own code, so there is no message to import.
          await deniedPage
            .getByText("Workspace archived", { exact: true })
            .waitFor({ state: "visible", timeout: 30_000 });
        }
        await expectKeptOut(guestBrowser.page, admin.organizationSlug);
        await guestBrowser.page.waitForURL(
          (url) => url.pathname.includes(`/org/${own.organizationSlug}/`),
          { timeout: 30_000 },
        );

        // Signing in again does not open it either.
        await memberBrowser.page.context().clearCookies();
        await completeEmulatorLogin(memberBrowser.page, member.email, admin.workosOrganizationId);
        await expectKeptOut(memberBrowser.page, admin.organizationSlug);
      } finally {
        await memberBrowser.close();
        await guestBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );
});
