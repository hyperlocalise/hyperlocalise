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
/**
 * What's new in the Help menu: the changes that matter for the reader's role. A dot is all that asks
 * for attention, and it goes once they have opened the list.
 */
import { inArray } from "drizzle-orm";
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { helpMenuMessages } from "@/components/app-shell/help-menu.messages";
import { updatesForAudience } from "@/components/app-shell/whats-new/product-updates";
import { db, schema } from "@/lib/database/client";
import {
  announcingUpdatesMessages as messages,
  audienceMessages,
} from "@/packages/workspace/announcing-updates/announcing-updates.messages";

import { organizationDashboardPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { addTeammate, switchTo } from "../helpers/job-template-fixture";
import { localIds } from "../helpers/library-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;
const DAY_MS = 86_400_000;

/** The Help button, whose name goes on with a hidden sentence while it has a dot. */
function helpButton(page: Page, hasUnread: boolean) {
  const help = uiText(helpMenuMessages.help);
  return page.getByRole("button", {
    name: hasUnread ? `${help} ${uiText(messages.hasUnread)}` : help,
    exact: true,
  });
}

async function openOverview(page: Page, organizationSlug: string) {
  await openPage(page, organizationDashboardPath(organizationSlug), "page-dashboard");
  await waitForSettledPage(page);
}

/** Opens the list from the Help menu, and checks whose it says it is. */
async function openWhatsNew(page: Page, hasUnread: boolean, audience: MessageDescriptor) {
  await helpButton(page, hasUnread).click({ timeout: UI_TIMEOUT_MS });
  await page.getByRole("menuitem", { name: uiText(messages.title) }).click();
  const dialog = page.getByRole("dialog", { name: uiText(messages.title), exact: true });
  await dialog
    .getByText(uiText(audience), { exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return dialog;
}

const titlesOf = (updates: readonly { title: MessageDescriptor }[]) =>
  updates.map(({ title }) => uiText(title)).toSorted();

describe("what's new", () => {
  useE2eBrowser();

  // @journey home.overview.news
  it(
    "shows a translator and a manager the changes for their work, and only a dot until they look",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const { organizationId, userId } = await localIds(admin);
      const translator = await addTeammate(admin, organizationId, "translator", {
        firstName: "Tia",
        lastName: "Translator",
      });

      const forTranslators = updatesForAudience("translator");
      const forManagers = updatesForAudience("manager");
      const days = [...forTranslators, ...forManagers].map(({ publishedAt }) =>
        Date.parse(publishedAt),
      );
      // They joined before the changes, and it is the day after the last one.
      await db
        .update(schema.users)
        .set({ createdAt: new Date(Math.min(...days) - 30 * DAY_MS) })
        .where(inArray(schema.users.id, [userId, translator.userId]));
      const recent = new Date(Math.max(...days) + DAY_MS);
      await page.clock.setFixedTime(recent);
      const unreadOf = (updates: typeof forTranslators) =>
        updates.filter(
          ({ publishedAt }) => recent.getTime() - Date.parse(publishedAt) < 30 * DAY_MS,
        );

      await switchTo(page, translator);
      await openOverview(page, admin.organizationSlug);
      await helpButton(page, true).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await page.getByRole("dialog").count()).toBe(0);

      const list = await openWhatsNew(page, true, audienceMessages.translator);
      const rows = list.getByRole("listitem");
      expect((await rows.getByRole("link").allTextContents()).toSorted()).toEqual(
        titlesOf(forTranslators),
      );
      const unreadRows = rows.filter({ hasText: uiText(messages.unread) });
      expect((await unreadRows.getByRole("link").allTextContents()).toSorted()).toEqual(
        titlesOf(unreadOf(forTranslators)),
      );
      // Each one leads to where they can use it.
      const newest = rows.getByRole("link").first();
      const href = await newest.getAttribute("href");
      await newest.click();
      await page.waitForURL((url) => url.pathname.endsWith(href!), { timeout: UI_TIMEOUT_MS });
      await list.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });

      // What they have seen stays seen, and can still be read.
      await openOverview(page, admin.organizationSlug);
      const again = await openWhatsNew(page, false, audienceMessages.translator);
      expect(await again.getByRole("listitem").count()).toBe(forTranslators.length);
      expect(await again.getByText(uiText(messages.unread)).count()).toBe(0);

      // A manager has not seen theirs, which is another list.
      await switchTo(page, { identity: admin, userId, displayName: "Admin" });
      await openOverview(page, admin.organizationSlug);
      const managerList = await openWhatsNew(page, true, audienceMessages.manager);
      expect(
        (await managerList.getByRole("listitem").getByRole("link").allTextContents()).toSorted(),
      ).toEqual(titlesOf(forManagers));
      expect(titlesOf(forManagers)).not.toEqual(titlesOf(forTranslators));
    },
    TEST_TIMEOUT_MS,
  );
});
