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
import { describe, it } from "vite-plus/test";

import { jobsPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/jobs/_components/jobs-page-view.messages";
import { membersPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/members-page-content.messages";
import { workspaceSettingsFormMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/workspace-settings-form.messages";
import { teamsPageViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/teams/_components/teams-page-view.messages";

import { organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { uiText } from "../helpers/ui-text";

describe("workspace pages", () => {
  useE2eBrowser();

  // @journey people.pages
  it("opens members, jobs, settings, and teams without third-party APIs", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const orgPath = (suffix: string) => organizationPath(identity.organizationSlug, suffix);

    await openPage(page, orgPath("/settings/members"), "page-members");
    await page
      .getByRole("button", { name: uiText(membersPageContentMessages.inviteMember) })
      .waitFor({ state: "visible" });
    // The current user's row shows "Name · You" in one line, so match the row, not a "You" element.
    await page
      .getByRole("row")
      .filter({ hasText: identity.email })
      .filter({ hasText: `· ${uiText(membersPageContentMessages.youBadge)}` })
      .waitFor({ state: "visible" });

    await openPage(page, orgPath("/jobs"), "page-jobs");
    await page.getByText(uiText(jobsPageViewMessages.emptyTitle)).waitFor({
      state: "visible",
    });

    await openPage(page, orgPath("/settings"), "page-settings-general");
    const editWorkspaceName = uiText(workspaceSettingsFormMessages.editField, {
      label: uiText(workspaceSettingsFormMessages.organizationNameLabel),
    });
    await page.getByRole("button", { name: editWorkspaceName }).waitFor({ state: "visible" });

    await openPage(page, orgPath("/settings/account"), "page-settings-account");
    await page
      .getByTestId("page-settings-account")
      .getByText(identity.email, { exact: true })
      .waitFor({ state: "visible" });

    await openPage(page, orgPath("/settings/teams"), "page-teams");
    await page
      .getByRole("button", { name: uiText(teamsPageViewMessages.createTeam) })
      .waitFor({ state: "visible" });
    await page.getByText(uiText(teamsPageViewMessages.emptyTitle)).waitFor({ state: "visible" });
  }, 120_000);
});
