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
import type { MessageDescriptor } from "react-intl";
import { describe, it } from "vite-plus/test";

import { dictionariesPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/dictionaries/_components/dictionaries-page-view.messages";
import { glossariesPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/_components/glossaries-page-view.messages";
import { inboxListMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/inbox-list.messages";
import { issuesActionsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/issues/_components/issues-actions.messages";
import { projectTemplatesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/project-templates-page-content.messages";
import { webhooksPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/webhooks-page-content.messages";
import { translationMemoriesPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/translation-memories/_components/translation-memories-page-view.messages";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { uiText } from "../helpers/ui-text";

type WorkspacePage = {
  path: string;
  testId: string;
  action?: MessageDescriptor;
};

const LIBRARY_PAGES: WorkspacePage[] = [
  {
    path: "/glossaries",
    testId: "page-glossaries",
    action: glossariesPageViewMessages.createGlossary,
  },
  {
    path: "/translation-memories",
    testId: "page-translation-memories",
    action: translationMemoriesPageViewMessages.createMemory,
  },
  {
    path: "/dictionaries",
    testId: "page-dictionaries",
    action: dictionariesPageViewMessages.createDictionary,
  },
  { path: "/knowledge", testId: "page-guidelines" },
  { path: "/issues", testId: "page-issues", action: issuesActionsMessages.issue },
  { path: "/my-jobs", testId: "page-my-jobs" },
  { path: "/qa", testId: "page-qa" },
  { path: "/reports", testId: "page-reports" },
  { path: "/automations", testId: "page-automations" },
];

const SETTINGS_PAGES: WorkspacePage[] = [
  {
    path: "/settings/webhooks",
    testId: "page-webhooks",
    action: webhooksPageContentMessages.emptyAddEndpoint,
  },
  { path: "/settings/activity-logs", testId: "page-activity-logs" },
  {
    path: "/settings/project-templates",
    testId: "page-project-templates",
    action: projectTemplatesPageContentMessages.addButton,
  },
  { path: "/settings/members/permissions", testId: "page-role-permissions" },
];

describe("workspace library pages", () => {
  useE2eBrowser();

  // @journey people.pages
  it("opens library, inbox, and remaining settings pages for an admin", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const orgPath = (suffix: string) => organizationPath(identity.organizationSlug, suffix);

    for (const { path, testId, action } of [...LIBRARY_PAGES, ...SETTINGS_PAGES]) {
      await openPage(page, orgPath(path), testId);
      if (action) {
        await page
          .getByRole("button", { name: uiText(action), exact: true })
          .first()
          .waitFor({ state: "visible", timeout: 30_000 });
      }
    }

    await page.goto(e2eUrl(orgPath("/my-work")), { waitUntil: "domcontentloaded" });
    await page.waitForURL((url) => url.pathname.endsWith("/my-jobs"), { timeout: 30_000 });

    await page.goto(e2eUrl(orgPath("/inbox")), { waitUntil: "domcontentloaded", timeout: 60_000 });
    await page
      .getByRole("button", { name: uiText(inboxListMessages.filterReadUnread), exact: true })
      .waitFor({ state: "visible", timeout: 30_000 });
  }, 300_000);
});
