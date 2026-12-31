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
import { describe, expect, it } from "vite-plus/test";

import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { localIds } from "../helpers/library-fixture";
import { mcpStatus, signInMcpClient } from "../helpers/mcp-client";
import { renewSignIn } from "../helpers/session-cookie";
import {
  openSignIns,
  signInDesktopApp,
  signIns,
  signOutDevice,
  signOutEverywhereElse,
} from "../helpers/sign-ins";

const TEST_TIMEOUT_MS = 240_000;

describe("signing out other devices", () => {
  useE2eBrowser();

  // @journey people.signin > people.signin.device
  it(
    "signs out one device, and only that one cannot renew its sign-in",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const adminsMac = await signInDesktopApp(admin);
      const member = await provisionWorkspaceMember(admin, "translator");
      const ended = await signInDesktopApp(member);
      const erased = await signInDesktopApp(member);
      const kept = await signInDesktopApp(member);

      await page.context().clearCookies();
      await loginAsIdentity(page, member);
      await openSignIns(page, member);
      for (const { name } of [ended, erased, kept]) {
        await signIns(page).filter({ hasText: name }).waitFor({ state: "visible" });
      }
      // Nobody else's, and no button that would sign out this browser.
      expect(await signIns(page).filter({ hasText: adminsMac.name }).count()).toBe(0);
      expect(await signIns(page).first().getByRole("button").count()).toBe(0);
      // Still valid right before, so signing out is what ends it.
      await renewSignIn((await signInDesktopApp(member)).refreshToken);

      await signOutDevice(page, ended.name);
      await signOutDevice(page, erased.name, { eraseUnsent: true });

      await expect(renewSignIn(ended.refreshToken)).rejects.toThrow();
      await expect(renewSignIn(erased.refreshToken)).rejects.toThrow();
      expect(await ended.isToldToErase()).toBe(false);
      expect(await erased.isToldToErase()).toBe(true);
      expect(await kept.isToldToErase()).toBe(false);
      await renewSignIn(kept.refreshToken);
      await renewSignIn(adminsMac.refreshToken);

      // The saved list, not only what the page took away.
      await openSignIns(page, member);
      await signIns(page).filter({ hasText: kept.name }).waitFor({ state: "visible" });
      expect(await signIns(page).filter({ hasText: ended.name }).count()).toBe(0);
      expect(await signIns(page).filter({ hasText: erased.name }).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey people.signin > people.signin.everywhere
  it(
    "signs out everywhere else, and keeps this browser and other people signed in",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const adminsMac = await signInDesktopApp(admin);
      const member = await provisionWorkspaceMember(admin, "developer");
      await ensureDefaultWorkspaceTeamMembership(await localIds(member));
      await page.context().clearCookies();
      const agent = await signInMcpClient(page, member);
      await page.context().clearCookies();
      const adminsAgent = await signInMcpClient(page, admin);
      const macs = [await signInDesktopApp(member), await signInDesktopApp(member)];

      await page.context().clearCookies();
      await loginAsIdentity(page, member);
      await openSignIns(page, member);
      expect(await mcpStatus(agent.tokens.accessToken)).toBe(200);

      await signOutEverywhereElse(page);

      for (const mac of macs) {
        await expect(renewSignIn(mac.refreshToken)).rejects.toThrow();
        expect(await mac.isToldToErase()).toBe(false);
      }
      expect(await mcpStatus(agent.tokens.accessToken)).toBe(401);
      expect(await mcpStatus(adminsAgent.tokens.accessToken)).toBe(200);
      await renewSignIn(adminsMac.refreshToken);

      await openSignIns(page, member);
      expect(await signIns(page).count()).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );
});
