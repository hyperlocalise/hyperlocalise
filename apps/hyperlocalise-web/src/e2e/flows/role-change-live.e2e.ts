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

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { membersPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/members-page-content.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { openSecondBrowser } from "../helpers/access-fixture";
import { createEmulatorWorkosClient, roleSlugForE2e } from "../helpers/emulator-client";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { localIds } from "../helpers/library-fixture";
import { mcpStatus, signInMcpClient } from "../helpers/mcp-client";
import {
  changeMemberRole,
  membersRequest,
  openInviteDialog,
  openMembersPage,
  orgRequest,
  readMembership,
  roleOption,
} from "../helpers/members";
import { createApiKey, publicApiJson } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;

/**
 * go-svc and public-api read a person's role from WorkOS through a shared cache that keeps it for
 * 30 seconds (`internal/publicauth/membership-cache.go`), so a role change reaches them within that
 * window. The web app and MCP read the role from the database, which changes with the request.
 */
const ROLE_CACHE = { timeout: 75_000, interval: 2_000 };

const MCP_URL = e2eUrl("/mcp");

/**
 * Permissions a key only has when its stored scopes include `reports:read` or `memories:write`,
 * which a translator cannot grant. A key made by a translator never gets them, whatever its owner
 * becomes later.
 */
const SCOPE_ONLY_PERMISSIONS = ["reports:read", "translation-memories:write"] as const;

/** A permission public-api works out from `files:write` and the owner's role at request time. */
const ROLE_DERIVED_PERMISSION = "translations:approve";

/** The permissions public-api gives this key now. */
async function keyPermissions(secret: string) {
  const { principal } = await publicApiJson<{ principal: { permissions: string[] } }>(
    secret,
    "/v1/me",
  );
  return principal.permissions;
}

/** The scopes stored on this person's key, as it was created. */
async function readStoredKeyScopes(organizationId: string, keyName: string) {
  const [key] = await db
    .select({ permissions: schema.organizationApiKeys.permissions })
    .from(schema.organizationApiKeys)
    .where(
      and(
        eq(schema.organizationApiKeys.organizationId, organizationId),
        eq(schema.organizationApiKeys.name, keyName),
      ),
    )
    .limit(1);
  if (!key) {
    throw new Error(`No API key named ${keyName}`);
  }
  return [...(key.permissions as string[])].sort();
}

/**
 * Asks the MCP server to add a concept to a glossary that does not exist. Only a role that may
 * edit glossaries gets as far as looking for it, so the error names the role's reach without
 * changing anything: `forbidden` for a translator, `glossary_not_found` for a manager.
 */
async function mcpGlossaryWriteError(accessToken: string) {
  const client = new Client({ name: "hyperlocalise-e2e", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  try {
    await client.connect(transport);
    const result = await client.callTool({
      name: "create_glossary_concept",
      arguments: {
        glossaryId: randomUUID(),
        sourceLocale: "en-US",
        sourceTerm: "Checkout",
        targetLocale: "fr-FR",
        targetTerm: "Paiement",
      },
    });
    const [content] = result.content as Array<{ type: string; text?: string }>;
    if (!result.isError || !content?.text) {
      throw new Error(`create_glossary_concept did not fail: ${JSON.stringify(result)}`);
    }
    return (JSON.parse(content.text) as { error: string }).error;
  } finally {
    await client.close();
  }
}

/** Creates a team through go-svc with this person's page token, and returns the status. */
async function createTeamStatus(authorization: string, person: EmulatorIdentity) {
  const response = await orgRequest(authorization, person.organizationSlug, "POST", "/teams", {
    name: `E2E role team ${randomUUID().slice(0, 8)}`,
  });
  return response.status;
}

/** Opens a settings page on a page that is already open, and reports whether it was let in. */
async function opensWebhooksSettings(page: Page, person: EmulatorIdentity) {
  await page.goto(e2eUrl(organizationPath(person.organizationSlug, "/settings/webhooks")), {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  await page.waitForURL(
    (url) => url.pathname === "/auth/access-denied" || url.pathname.endsWith("/settings/webhooks"),
    { timeout: 30_000 },
  );
  if (new URL(page.url()).pathname === "/auth/access-denied") {
    await page.getByTestId("page-access-denied").waitFor({ state: "visible", timeout: 30_000 });
    return false;
  }
  await page.getByTestId("page-webhooks").waitFor({ state: "visible", timeout: 30_000 });
  return true;
}

/** The roles go-svc lets this person assign, as the Members page reads them. */
async function assignableRoles(authorization: string, person: EmulatorIdentity) {
  const response = await membersRequest(authorization, person.organizationSlug, "GET");
  expect(response.status).toBe(200);
  return (response.body.memberManagement as { assignableRoles: string[] }).assignableRoles;
}

async function expectWorkosRole(
  person: EmulatorIdentity,
  role: Parameters<typeof roleSlugForE2e>[0],
) {
  const membership = await createEmulatorWorkosClient().userManagement.getOrganizationMembership(
    person.workosMembershipId!,
  );
  expect(membership.role.slug).toBe(roleSlugForE2e(role));
}

describe("a role change", () => {
  useE2eBrowser();

  it(
    "gives a promoted translator manager access on their open page, MCP and API key, without signing out",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      await openMembersPage(page, admin);
      const translator = await provisionWorkspaceMember(admin, "translator");
      const { organizationId } = await localIds(admin);

      const translatorBrowser = await openSecondBrowser(page);
      try {
        const translatorPage = translatorBrowser.page;
        const { tokens } = await signInMcpClient(translatorPage, translator);
        const { keyName, secret } = await createApiKey(translatorPage, translator);
        const storedScopes = await readStoredKeyScopes(organizationId, keyName);
        const authorization = await openMembersPage(translatorPage, translator);

        // As a translator, each way in is refused manager work. These requests also put the
        // translator role in every cache, so the change below has to replace it.
        expect(await opensWebhooksSettings(translatorPage, translator)).toBe(false);
        expect(await createTeamStatus(authorization, translator)).toBe(403);
        expect(await mcpGlossaryWriteError(tokens.accessToken)).toBe("forbidden");
        const before = await keyPermissions(secret);
        expect(before).toContain("strings:write");
        expect(before).not.toContain(ROLE_DERIVED_PERMISSION);
        for (const permission of SCOPE_ONLY_PERMISSIONS) {
          expect(before).not.toContain(permission);
        }

        await changeMemberRole(page, translator.email, "localization_manager");
        expect(await readMembership(admin.organizationSlug, translator.email)).toMatchObject({
          role: "localization_manager",
          accepted: true,
        });
        await expectWorkosRole(translator, "localization_manager");

        // The web app and MCP read the role from the database: the next request has it.
        expect(await opensWebhooksSettings(translatorPage, translator)).toBe(true);
        await openPage(
          translatorPage,
          organizationPath(translator.organizationSlug, "/settings/members"),
          "page-members",
        );
        await translatorPage
          .getByRole("button", { name: uiText(membersPageContentMessages.inviteMember) })
          .first()
          .waitFor({ state: "visible", timeout: 30_000 });
        expect(await mcpGlossaryWriteError(tokens.accessToken)).toBe("glossary_not_found");

        // go-svc, with the token the open page already holds.
        await vi.waitFor(async () => {
          expect(await createTeamStatus(authorization, translator)).toBe(201);
        }, ROLE_CACHE);

        // public-api: the key follows the new role where its stored scopes allow it, and gets no
        // permission its scopes never had.
        await vi.waitFor(async () => {
          expect(await keyPermissions(secret)).toContain(ROLE_DERIVED_PERMISSION);
        }, ROLE_CACHE);
        const after = await keyPermissions(secret);
        for (const permission of SCOPE_ONLY_PERMISSIONS) {
          expect(after).not.toContain(permission);
        }
        expect(await readStoredKeyScopes(organizationId, keyName)).toEqual(storedScopes);
      } finally {
        await translatorBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "takes manager access from a demoted manager's open page, MCP session and API key, after their caches were filled",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      await openMembersPage(page, admin);
      const manager = await provisionWorkspaceMember(admin, "localization_manager");
      const { organizationId } = await localIds(admin);

      const managerBrowser = await openSecondBrowser(page);
      try {
        const managerPage = managerBrowser.page;
        const { tokens } = await signInMcpClient(managerPage, manager);
        const { keyName, secret } = await createApiKey(managerPage, manager);
        const storedScopes = await readStoredKeyScopes(organizationId, keyName);
        expect(storedScopes).toEqual(expect.arrayContaining(["memories:write", "reports:read"]));
        const authorization = await openMembersPage(managerPage, manager);

        // Manager work goes through, right before the change, so every cache holds the manager
        // role when it happens.
        expect(await opensWebhooksSettings(managerPage, manager)).toBe(true);
        expect(await createTeamStatus(authorization, manager)).toBe(201);
        expect(await mcpGlossaryWriteError(tokens.accessToken)).toBe("glossary_not_found");
        expect(await keyPermissions(secret)).toEqual(
          expect.arrayContaining([...SCOPE_ONLY_PERMISSIONS, ROLE_DERIVED_PERMISSION]),
        );

        await changeMemberRole(page, manager.email, "translator");
        expect(await readMembership(admin.organizationSlug, manager.email)).toMatchObject({
          role: "translator",
          accepted: true,
        });
        await expectWorkosRole(manager, "translator");

        // The web app and MCP: the next request has the lower role. The MCP session itself
        // goes on working, as a translator's.
        expect(await opensWebhooksSettings(managerPage, manager)).toBe(false);
        expect(await mcpGlossaryWriteError(tokens.accessToken)).toBe("forbidden");
        expect(await mcpStatus(tokens.accessToken)).toBe(200);

        // go-svc, with the token the open page already holds.
        await vi.waitFor(async () => {
          expect(await createTeamStatus(authorization, manager)).toBe(403);
        }, ROLE_CACHE);

        // public-api: the key still works, cut down to what a translator may do. Its stored scopes
        // are kept, so the key is not changed, only read through the lower role.
        await vi.waitFor(async () => {
          const permissions = await keyPermissions(secret);
          expect(permissions).toContain("strings:write");
          for (const permission of [...SCOPE_ONLY_PERMISSIONS, ROLE_DERIVED_PERMISSION]) {
            expect(permissions).not.toContain(permission);
          }
        }, ROLE_CACHE);
        expect(await readStoredKeyScopes(organizationId, keyName)).toEqual(storedScopes);
      } finally {
        await managerBrowser.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "takes admin actions from an admin's open page when they lower their own role",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      // Another admin who has accepted, so this one is not the last and may step down.
      const otherAdmin = await provisionWorkspaceMember(admin, "admin");
      const authorization = await openMembersPage(page, admin);

      // The page offers Admin when inviting, and go-svc agrees. This also caches the admin role.
      expect(await assignableRoles(authorization, admin)).toContain("admin");
      const dialog = await openInviteDialog(page);
      await dialog.getByRole("combobox").first().click();
      await roleOption(page, "admin").waitFor({ state: "visible" });
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });

      // The Members page has no menu to change one's own role, so the change goes through go-svc
      // with the open page's token, as the page's own requests do.
      expect(
        await membersRequest(
          authorization,
          admin.organizationSlug,
          "PATCH",
          `/${admin.workosUserId}`,
          {
            role: "localization_manager",
          },
        ),
      ).toMatchObject({ status: 200 });
      expect(await readMembership(admin.organizationSlug, admin.email)).toMatchObject({
        role: "localization_manager",
        accepted: true,
      });
      expect(await readMembership(admin.organizationSlug, otherAdmin.email)).toMatchObject({
        role: "admin",
      });
      await expectWorkosRole(admin, "localization_manager");

      // go-svc no longer lets them hand out Admin, through the same token.
      await vi.waitFor(async () => {
        expect(await assignableRoles(authorization, admin)).not.toContain("admin");
      }, ROLE_CACHE);
      expect(
        await membersRequest(authorization, admin.organizationSlug, "POST", "", {
          email: `e2e-admin-${randomUUID().slice(0, 8)}@example.test`,
          role: "admin",
        }),
      ).toMatchObject({ status: 403, body: { error: "forbidden" } });

      // The page they had open, loaded again without signing out, offers every role but Admin.
      await openMembersPage(page, admin);
      await waitForSettledPage(page);
      const reopened = await openInviteDialog(page);
      await reopened.getByRole("combobox").first().click();
      await roleOption(page, "localization_manager").waitFor({ state: "visible" });
      expect(await roleOption(page, "admin").count()).toBe(0);
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await reopened.waitFor({ state: "hidden" });

      // Still a manager, so the rest of settings stays open.
      await openPage(
        page,
        organizationPath(admin.organizationSlug, "/settings/webhooks"),
        "page-webhooks",
      );

      // Signing in again changes nothing: the role was already applied.
      await page.context().clearCookies();
      await loginAsIdentity(page, admin);
      const fresh = await openMembersPage(page, admin);
      expect(await assignableRoles(fresh, admin)).not.toContain("admin");
    },
    TEST_TIMEOUT_MS,
  );

  // go-svc and public-api keep a person's role for up to 30 seconds after it changes
  // (internal/publicauth/membership-cache.go has no eviction, and member-handlers.go updateMember
  // does not clear it), so a demoted person keeps the old role there for that long.
  it.todo(
    "applies a role change to go-svc and public-api on the very next request, with no cache window",
  );
});
