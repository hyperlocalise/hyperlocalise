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
import { describe, expect, it } from "vite-plus/test";

import { hubspotConnectionPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/hubspot-connection-panel.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  connectHubspot,
  hubspotRow,
  openIntegrations,
  readHubspotToken,
} from "../helpers/pipes-fixture";
import { uiText } from "../helpers/ui-text";

const UI_TIMEOUT = 30_000;

describe("Pipes connection", () => {
  useE2eBrowser();

  // @journey connect.hubspot
  it("connects HubSpot in the sign-in window, and disconnects it", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    await openIntegrations(page, identity);

    const { row, connect, manage } = hubspotRow(page);
    expect(await readHubspotToken(identity)).toMatchObject({
      active: false,
      error: "not_installed",
    });

    await connectHubspot(page);
    const connected = await readHubspotToken(identity);
    expect(connected.active && connected.accessToken.accessToken).toBeTruthy();

    // Still connected on a new visit, where the row starts closed.
    await openIntegrations(page, identity);
    await manage.click({ timeout: UI_TIMEOUT });
    await row
      .getByRole("button", { name: uiText(hubspotConnectionPanelMessages.disconnect) })
      .click();
    await connect.waitFor({ state: "visible", timeout: UI_TIMEOUT });
    expect(await readHubspotToken(identity)).toMatchObject({
      active: false,
      error: "not_installed",
    });
  });
});
