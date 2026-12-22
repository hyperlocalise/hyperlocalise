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
 * HL-1246: connecting a provider through WorkOS Pipes. HubSpot stands for the providers whose row
 * opens the sign-in window itself. The emulator shows an Allow page in place of HubSpot's own.
 */
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { hubspotConnectionPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/hubspot-connection-panel.messages";
import { integrationRowMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/integration-row.messages";
import { HUBSPOT_PIPES_SLUG } from "@/lib/hubspot/constants";
import { getIntegrationCopyDescriptors } from "@/lib/integrations/integration-catalog.copy";

import { organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { createEmulatorWorkosClient } from "../helpers/emulator-client";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { uiText } from "../helpers/ui-text";

const UI_TIMEOUT = 30_000;

async function openIntegrations(page: Page, identity: EmulatorIdentity) {
  await openPage(
    page,
    organizationPath(identity.organizationSlug, "/integrations"),
    "page-workspace-integrations",
  );
}

function hubspotRow(page: Page) {
  const descriptors = getIntegrationCopyDescriptors(HUBSPOT_PIPES_SLUG);
  if (!descriptors) {
    throw new Error("HubSpot is not in the integration catalog");
  }
  return page
    .getByTestId("integration-row")
    .filter({ has: page.getByText(uiText(descriptors.name), { exact: true }) });
}

/** What the app gets when it asks WorkOS for this person's HubSpot token. */
async function hubspotToken(identity: EmulatorIdentity) {
  return createEmulatorWorkosClient().pipes.getAccessToken({
    provider: HUBSPOT_PIPES_SLUG,
    userId: identity.workosUserId,
    organizationId: identity.workosOrganizationId,
  });
}

describe("Pipes connection", () => {
  useE2eBrowser();

  it("connects HubSpot in the sign-in window, and disconnects it", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    await openIntegrations(page, identity);

    const row = hubspotRow(page);
    const connect = row.getByRole("button", { name: uiText(integrationRowMessages.connect) });
    const manage = row.getByRole("button", { name: uiText(integrationRowMessages.manage) });
    expect(await hubspotToken(identity)).toMatchObject({ active: false, error: "not_installed" });

    const [signIn] = await Promise.all([
      page.waitForEvent("popup", { timeout: UI_TIMEOUT }),
      connect.click({ timeout: UI_TIMEOUT }),
    ]);
    // The emulator's own page, so there is no app message for this label. The window closes itself
    // once the emulator has sent it back to the app.
    await Promise.all([
      signIn.waitForEvent("close", { timeout: UI_TIMEOUT }),
      signIn.getByRole("button", { name: "Allow", exact: true }).click({ timeout: UI_TIMEOUT }),
    ]);

    await manage.waitFor({ state: "visible", timeout: UI_TIMEOUT });
    const connected = await hubspotToken(identity);
    expect(connected.active && connected.accessToken.accessToken).toBeTruthy();

    // Still connected on a new visit, where the row starts closed.
    await openIntegrations(page, identity);
    await manage.click({ timeout: UI_TIMEOUT });
    await row
      .getByRole("button", { name: uiText(hubspotConnectionPanelMessages.disconnect) })
      .click();
    await connect.waitFor({ state: "visible", timeout: UI_TIMEOUT });
    expect(await hubspotToken(identity)).toMatchObject({ active: false, error: "not_installed" });
  });
});
