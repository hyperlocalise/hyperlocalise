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
import { describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  answerConsent,
  canvaApp,
  type DesignPlugin,
  figmaPlugin,
  getSignInCode,
  openConsentPage,
  signInPlugin,
} from "../helpers/design-plugins";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { openMembersPage, readMembership, removeMember } from "../helpers/members";
import { uiText } from "../helpers/ui-text";

/** A workspace with a project, and another person's workspace with a project of its own. */
async function provisionWorkspaces(page: Page) {
  await page.context().clearCookies();
  const stranger = await loginAsAdmin(page);
  const strangersProject = await provisionNativeProjectFixture(stranger, "Plugin stranger E2E");
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(admin, "Plugin E2E");
  return { admin, project, strangersProject };
}

/** A manager comes from the plugin, signs in, allows it, and works on until the plugin signs out. */
async function signsInAndOut(plugin: DesignPlugin) {
  const page = getE2ePage();
  const { admin, project, strangersProject } = await provisionWorkspaces(page);
  const manager = await provisionWorkspaceMember(admin, "localization_manager");

  await page.context().clearCookies();
  const first = await signInPlugin(page, plugin, manager);
  const projects = await plugin.listProjects(first.accessToken);
  expect(projects).toEqual([project.projectId]);
  expect(projects).not.toContain(strangersProject.projectId);

  // A refresh replaces both tokens.
  const second = await plugin.refresh(first.refreshToken);
  expect(await plugin.listProjects(second.accessToken)).toEqual([project.projectId]);
  await expect(plugin.listProjects(first.accessToken)).rejects.toMatchObject({
    code: expect.stringMatching(/_access_token_invalid$/),
  });
  await expect(plugin.refresh(first.refreshToken)).rejects.toThrow("invalid_grant");

  await plugin.revoke(second.refreshToken);
  await expect(plugin.listProjects(second.accessToken)).rejects.toMatchObject({
    code: expect.stringMatching(/_access_token_invalid$/),
  });
  await expect(plugin.refresh(second.refreshToken)).rejects.toThrow("invalid_grant");
}

/** Deny, and a code in the wrong hands, connect nothing. */
async function refusesWithoutConsent(
  plugin: DesignPlugin,
  otherRedirectUri: string,
  countCodes: (organizationId: string) => Promise<number>,
) {
  const page = getE2ePage();
  const { admin, project } = await provisionWorkspaces(page);

  const denied = await plugin.start();
  await openConsentPage(page, denied);
  expect(await answerConsent(page, plugin, denied, "deny")).toMatchObject({
    error: "access_denied",
  });
  expect(await countCodes(project.organizationId)).toBe(0);

  const { attempt, code } = await getSignInCode(page, plugin);
  const { codeVerifier: otherVerifier } = await plugin.start();
  await expect(
    plugin.exchange({ ...attempt, codeVerifier: otherVerifier }, code),
  ).rejects.toThrow("invalid_grant");
  await expect(
    plugin.exchange({ ...attempt, redirectUri: otherRedirectUri }, code),
  ).rejects.toThrow("invalid_grant");
  const { accessToken } = await plugin.exchange(attempt, code);
  expect(await plugin.listProjects(accessToken)).toEqual([project.projectId]);
  await expect(plugin.exchange(attempt, code)).rejects.toThrow("invalid_grant");

  // A developer may not connect a plugin to the workspace.
  const developer = await provisionWorkspaceMember(admin, "developer");
  await page.context().clearCookies();
  await openConsentPage(page, await plugin.start(), developer);
  await page.getByText(uiText(plugin.noWorkspaces)).waitFor({ state: "visible", timeout: 60_000 });
  expect(await page.getByRole("button", { name: uiText(plugin.allow) }).count()).toBe(0);
}

/** A plugin stops when its person leaves, and goes on for the others. */
async function stopsForRemovedMember(plugin: DesignPlugin) {
  const page = getE2ePage();
  const { admin, project } = await provisionWorkspaces(page);
  const leaver = await provisionWorkspaceMember(admin, "localization_manager");

  // The person who leaves connected the plugin first.
  await page.context().clearCookies();
  const leaversTokens = await signInPlugin(page, plugin, leaver);
  await page.context().clearCookies();
  await loginAsIdentity(page, admin);
  const adminsTokens = await signInPlugin(page, plugin);

  await openMembersPage(page, admin);
  // Still valid right before, so the removal is what ends it.
  expect(await plugin.listProjects(leaversTokens.accessToken)).toEqual([project.projectId]);
  await removeMember(page, leaver.email);
  expect(await readMembership(admin.organizationSlug, leaver.email)).toBeUndefined();

  await expect(plugin.listProjects(leaversTokens.accessToken)).rejects.toMatchObject({
    code: expect.stringMatching(/_access_token_invalid$/),
  });
  await expect(plugin.refresh(leaversTokens.refreshToken)).rejects.toThrow("invalid_grant");
  expect(await plugin.listProjects(adminsTokens.accessToken)).toEqual([project.projectId]);
}

describe("Signing in to the design plugins", () => {
  useE2eBrowser();

  // @journey connect.figma.signin
  it("Figma: signs a manager in, lists their projects, refreshes, and signs out", async () => {
    await signsInAndOut(figmaPlugin);
  }, 240_000);

  // @journey connect.canva.signin
  it("Canva: signs a manager in, lists their projects, refreshes, and signs out", async () => {
    await signsInAndOut(canvaApp);
  }, 240_000);

  // @journey connect.figma.signin
  it("Figma: gives nothing after Deny, for a used code or to a developer", async () => {
    await refusesWithoutConsent(figmaPlugin, "figma://oauth/callback", (organizationId) =>
      db.$count(
        schema.figmaOauthAuthorizationCodes,
        eq(schema.figmaOauthAuthorizationCodes.organizationId, organizationId),
      ),
    );
  }, 240_000);

  // @journey connect.canva.signin
  it("Canva: gives nothing after Deny, for a used code or to a developer", async () => {
    await refusesWithoutConsent(
      canvaApp,
      "https://www.canva.com/apps/oauth/authorized",
      (organizationId) =>
        db.$count(
          schema.canvaOauthAuthorizationCodes,
          eq(schema.canvaOauthAuthorizationCodes.organizationId, organizationId),
        ),
    );
  }, 240_000);

  // @journey connect.figma.signin
  it("Figma: stops for a person who leaves, and goes on for the others", async () => {
    await stopsForRemovedMember(figmaPlugin);
  }, 240_000);

  // @journey connect.canva.signin
  it("Canva: stops for a person who leaves, and goes on for the others", async () => {
    await stopsForRemovedMember(canvaApp);
  }, 240_000);
});
