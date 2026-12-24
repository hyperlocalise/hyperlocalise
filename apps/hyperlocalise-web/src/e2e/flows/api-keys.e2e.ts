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
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { apiKeysPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/api-keys-page-content.messages";
import { db, schema } from "@/lib/database/client";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  loginWithRole,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { openSecondBrowser } from "../helpers/access-fixture";
import { provisionEditorFixture, readTranslations } from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { localIds } from "../helpers/library-fixture";
import { orgRequest } from "../helpers/members";
import {
  createApiKey,
  editApiKeyScopes,
  openCreateApiKeyDialog,
  publicApiJson,
  publicApiRequest,
  revokeApiKey,
} from "../helpers/public-api";
import { emulatorAccessToken } from "../helpers/session-cookie";
import { uiText } from "../helpers/ui-text";

const API_KEY_PREFIX = "hl_";
/** What a translator may give a key. Not `memories:write` or `reports:read`, which need a manager. */
const TRANSLATOR_SCOPES = ["jobs:read", "jobs:write", "files:read", "files:write", "memories:read"];

const DEVELOPER_KEY_SCOPES = ["files:read", "files:write"];

/**
 * Adds a developer in the default team to this person's workspace, and creates a key as them in a
 * second browser, so `page` stays signed in as it was.
 */
async function createDeveloperKey(page: Page, organization: EmulatorIdentity) {
  const developer = await provisionWorkspaceMember(organization, "developer");
  await ensureDefaultWorkspaceTeamMembership(await localIds(developer));
  const browser = await openSecondBrowser(page);
  try {
    await loginAsIdentity(browser.page, developer);
    const key = await createApiKey(browser.page, developer, DEVELOPER_KEY_SCOPES);
    return { developer, ...key };
  } finally {
    await browser.close();
  }
}

/** What the database holds for the key with this name. */
async function readApiKey(name: string) {
  const [key] = await db
    .select({
      permissions: schema.organizationApiKeys.permissions,
      revokedAt: schema.organizationApiKeys.revokedAt,
      createdByUserId: schema.organizationApiKeys.createdByUserId,
    })
    .from(schema.organizationApiKeys)
    .where(eq(schema.organizationApiKeys.name, name));
  return key;
}

describe("API keys", () => {
  useE2eBrowser();

  // @journey dev.key
  it("shows a new key once, lists it, then revokes it", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const { keyName, secret } = await createApiKey(page, identity);
    expect(secret.startsWith(API_KEY_PREFIX)).toBe(true);

    const row = page.getByRole("row").filter({ hasText: keyName });
    await row.waitFor({ state: "visible", timeout: 30_000 });
    expect(await page.locator("body").innerText()).not.toContain(secret);

    await page.reload({ waitUntil: "domcontentloaded" });
    await row.waitFor({ state: "visible", timeout: 30_000 });

    await revokeApiKey(page, keyName);

    await page.reload({ waitUntil: "domcontentloaded" });
    await page
      .getByRole("button", { name: uiText(apiKeysPageContentMessages.createButton) })
      .waitFor({ state: "visible", timeout: 30_000 });
    expect(await row.count()).toBe(0);
  }, 180_000);

  // @journey dev.key.role
  it("lets a translator create a key with their role's scopes, and shows them only their own", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const admin = await loginAsAdmin(page);
    const adminKey = await createApiKey(page, admin);
    const translator = await provisionWorkspaceMember(admin, "translator");
    await page.context().clearCookies();
    await loginAsIdentity(page, translator);

    const dialog = await openCreateApiKeyDialog(page, translator);
    // Every scope is disabled until the page knows which ones the role allows.
    await vi.waitFor(async () => {
      const enabled: Array<string | null> = [];
      for (const checkbox of await dialog.getByRole("checkbox").all()) {
        if (await checkbox.isEnabled()) {
          enabled.push(await checkbox.getAttribute("aria-label"));
        }
      }
      expect(enabled).toEqual(TRANSLATOR_SCOPES);
    }, 15_000);

    const ownKey = await createApiKey(page, translator);
    await page
      .getByRole("row")
      .filter({ hasText: ownKey.keyName })
      .waitFor({ state: "visible", timeout: 30_000 });
    expect(await page.getByRole("row").filter({ hasText: adminKey.keyName }).count()).toBe(0);
  }, 180_000);

  // @journey dev.key.scope
  it("refuses a write without its scope, and applies an edited scope at once", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    // Not a translator, whose key writes only through their open tasks.
    const identity = await loginWithRole(page, "localization_manager");
    const original = { text: "Panier", status: "needs_review" } as const;
    const { project, file } = await provisionEditorFixture(identity, [
      { key: "cart.title", sourceText: "Your basket", ...original },
    ]);
    const { keyName, secret } = await createApiKey(page, identity, ["files:read"]);
    const stringsPath = `/v1/projects/${project.projectId}/strings`;
    const save = (text: string) =>
      publicApiRequest(secret, `${stringsPath}/${file.keyIds["cart.title"]}/translations/fr-FR`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, status: "needs_review" }),
      });
    const expectRefused = async (response: Response) => {
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({
        error: "forbidden",
        message: "Missing required permission: strings:write",
      });
    };
    const savedTranslation = async () => (await readTranslations(project.projectId))["cart.title"];

    const { strings } = await publicApiJson<{ strings: Array<{ key: string }> }>(
      secret,
      stringsPath,
    );
    expect(strings.map(({ key }) => key)).toEqual(["cart.title"]);
    await expectRefused(await save("Refusé"));
    expect(await savedTranslation()).toEqual(original);

    // The first request after each edit, with no retry.
    await editApiKeyScopes(page, keyName, ["files:read", "files:write"]);
    expect((await save("Votre panier")).status).toBe(200);
    const saved = { text: "Votre panier", status: "needs_review" };
    expect(await savedTranslation()).toEqual(saved);

    await editApiKeyScopes(page, keyName, ["files:read"]);
    await expectRefused(await save("Refusé"));
    expect(await savedTranslation()).toEqual(saved);
  }, 240_000);

  // @journey dev.key.others
  it.each(["admin", "localization_manager"] as const)(
    "lets another person who is %s edit a developer's key, then revoke it, from its next request",
    async (role) => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const manager = await loginWithRole(page, role);
      const { project, file } = await provisionEditorFixture(manager, [
        {
          key: "cart.title",
          sourceText: "Your basket",
          text: "Panier",
          status: "needs_review",
        },
      ]);
      const { developer, keyName, secret } = await createDeveloperKey(page, manager);
      const stringsPath = `/v1/projects/${project.projectId}/strings`;
      const save = (text: string) =>
        publicApiRequest(secret, `${stringsPath}/${file.keyIds["cart.title"]}/translations/fr-FR`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, status: "needs_review" }),
        });
      const savedText = async () => (await readTranslations(project.projectId))["cart.title"]?.text;
      expect((await save("Votre panier")).status).toBe(200);
      expect(await savedText()).toBe("Votre panier");

      // The first request after each change, with no retry.
      await openPage(
        page,
        organizationPath(manager.organizationSlug, "/settings/api-keys"),
        "page-api-keys",
      );
      await editApiKeyScopes(page, keyName, ["files:read"]);
      const refused = await save("Refusé");
      expect(refused.status).toBe(403);
      expect(await refused.json()).toMatchObject({
        message: "Missing required permission: strings:write",
      });
      await publicApiJson(secret, stringsPath);
      const ownerId = (await localIds(developer)).userId;
      expect(await readApiKey(keyName)).toEqual({
        permissions: ["files:read"],
        revokedAt: null,
        createdByUserId: ownerId,
      });

      await revokeApiKey(page, keyName);
      expect((await publicApiRequest(secret, stringsPath)).status).toBe(401);
      expect(await readApiKey(keyName)).toEqual({
        permissions: ["files:read"],
        revokedAt: expect.any(Date),
        createdByUserId: ownerId,
      });
      expect(await savedText()).toBe("Votre panier");
    },
    240_000,
  );

  // @journey dev.key.role
  it("does not let a translator edit or revoke another person's key", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const admin = await loginAsAdmin(page);
    const { keyName, secret } = await createDeveloperKey(page, admin);
    const before = await readApiKey(keyName);
    expect(before).toMatchObject({ permissions: DEVELOPER_KEY_SCOPES, revokedAt: null });

    // The page lists only a translator's own keys, so they can only try through go-svc.
    const translator = await provisionWorkspaceMember(admin, "translator");
    const authorization = `Bearer ${await emulatorAccessToken(translator)}`;
    const [key] = await db
      .select({ id: schema.organizationApiKeys.id })
      .from(schema.organizationApiKeys)
      .where(eq(schema.organizationApiKeys.name, keyName));
    for (const [method, body] of [
      ["PATCH", { permissions: ["files:read"] }],
      ["DELETE", undefined],
    ] as const) {
      expect(
        await orgRequest(
          authorization,
          admin.organizationSlug,
          method,
          `/api-keys/${key?.id}`,
          body,
        ),
        method,
      ).toMatchObject({ status: 404, body: { error: "api_key_not_found" } });
    }
    expect(await readApiKey(keyName)).toEqual(before);
    await publicApiJson(secret, "/v1/me");
  }, 180_000);
});
