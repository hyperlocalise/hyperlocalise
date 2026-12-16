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

  it("opens members, jobs, settings, and teams without third-party APIs", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const orgPath = (suffix: string) => organizationPath(identity.organizationSlug, suffix);

    await openPage(page, orgPath("/settings/members"), "page-members");
    await page
      .getByRole("button", { name: uiText(membersPageContentMessages.inviteMember) })
      .waitFor({ state: "visible" });
    await page
      .getByText(uiText(membersPageContentMessages.youBadge), { exact: true })
      .waitFor({ state: "visible" });

    await openPage(page, orgPath("/jobs"), "page-jobs");
    await page.getByText(uiText(jobsPageViewMessages.emptyNativeWorkspace)).waitFor({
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
