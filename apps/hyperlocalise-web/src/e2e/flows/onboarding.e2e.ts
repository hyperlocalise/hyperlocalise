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

import { onboardingWizardMessages } from "@/app/auth/onboarding/_components/onboarding-wizard.messages";

import {
  captureOnboardingWorkspace,
  getE2ePage,
  loginForOnboarding,
  useE2eBrowser,
} from "../fixtures/browser";
import { uiText } from "../helpers/ui-text";

describe("onboarding", () => {
  useE2eBrowser();

  it("creates a workspace and lands on the organization dashboard", async () => {
    const page = getE2ePage();
    const workspaceName = `E2E Workspace ${Date.now()}`;

    const identity = await loginForOnboarding(page);
    await page.getByTestId("page-onboarding").waitFor({ state: "visible" });

    await page.getByLabel(uiText(onboardingWizardMessages.workspaceNameLabel)).fill(workspaceName);
    await page
      .getByRole("button", { name: uiText(onboardingWizardMessages.createWorkspace) })
      .click();

    await page.getByTestId("page-dashboard").waitFor({ state: "visible" });
    await captureOnboardingWorkspace(identity);
  });
});
