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
// The rows of other translation systems (TMSs) on the Integrations page, and signing in to one.
import type { Page } from "playwright";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { translationSystemsListMessages } from "@/packages/integrations/connecting-translation-systems/translation-systems-list.messages";
import { tmsProviderCredentialPanelMessages as panelMessages } from "@/packages/integrations/connecting-translation-systems/tms-provider-credential-panel.messages";
import { tmsUserConnectButtonMessages } from "@/components/app-shell/tms-user-connect-button.messages";
import { db, schema } from "@/lib/database/client";
import type { PipesTmsProviderKind } from "@/lib/providers/contracts/pipes-tms-provider";

import { waitForDone } from "./done-mark";
import { createEmulatorWorkosClient } from "./emulator-client";
import type { EmulatorIdentity } from "./emulator-identity";
import { allowInSignInWindow, closeServiceSettings, serviceRow } from "./pipes-fixture";
import { uiPattern, uiText } from "./ui-text";

const UI_WAIT = { timeout: 30_000 };

/** A TMS on the Integrations page, by the TMS's name, see `serviceRow`. */
export function tmsRow(page: Page, name: string) {
  return serviceRow(page, name);
}

/** Saves the OAuth app of a TMS on the Integrations page, which must be open, and closes its settings. */
export async function saveTmsOAuthApp(
  page: Page,
  name: string,
  app: { displayName: string; clientId: string; clientSecret: string },
) {
  const { settings, connect } = tmsRow(page, name);
  await connect.click(UI_WAIT);
  const fill = (label: string, value: string) =>
    settings.getByLabel(label, { exact: true }).fill(value);
  await fill(uiText(panelMessages.displayNameLabel), app.displayName);
  await fill(uiText(panelMessages.oauthClientIdLabel), app.clientId);
  await fill(uiText(panelMessages.oauthClientSecretLabel), app.clientSecret);
  await settings
    .getByRole("button", { name: uiText(panelMessages.saveProvider, { providerName: name }) })
    .click();
  await closeServiceSettings(page, name);
}

/** Saves which TMS the workspace uses on the Integrations page, which must be open, and closes its settings. */
export async function saveTms(page: Page, name: string) {
  const { settings, connect } = tmsRow(page, name);
  await connect.click(UI_WAIT);
  await settings.getByLabel(uiText(panelMessages.displayNameLabel), { exact: true }).fill(name);
  await settings
    .getByRole("button", { name: uiText(panelMessages.saveProvider, { providerName: name }) })
    .click();
  await closeServiceSettings(page, name);
}

/**
 * Signs in to a TMS whose accounts WorkOS keeps, with the button in the page's header. Returns the
 * token the app calls the TMS with for this person: the emulator keeps it until they connect again.
 */
export async function signInToTms(
  page: Page,
  identity: EmulatorIdentity,
  tms: { name: string; pipe: PipesTmsProviderKind },
) {
  const button = linkTmsAccountButton(page, tms.name);
  await allowInSignInWindow(page, button);
  await button.waitFor({ state: "detached", ...UI_WAIT });
  const access = await createEmulatorWorkosClient().pipes.getAccessToken({
    provider: tms.pipe,
    userId: identity.workosUserId,
    organizationId: identity.workosOrganizationId,
  });
  if (!access.active) throw new Error(`${tms.name} is not connected: ${access.error}`);
  return access.accessToken.accessToken;
}

/** The button in the page's header that links a person's own account in the TMS. */
export function linkTmsAccountButton(page: Page, name: string) {
  return page.getByRole("banner").getByRole("button", {
    name: uiText(tmsUserConnectButtonMessages.connect, { provider: name }),
  });
}

/**
 * Links the signed-in person's account in a TMS with the button in the page's header. The browser is
 * outside the stack, where `authorizeUrl` is the real site, so the sign-in page is sent to the mock.
 */
export async function linkTmsAccount(
  page: Page,
  tms: {
    name: string;
    /** As in the app's callback address. */
    kind: "crowdin" | "phrase";
    authorizeUrl: string;
    mockUrl: string;
    /** The mock's account to sign in as. */
    accountId: string;
  },
) {
  const isAuthorizePage = (url: URL) => url.href.startsWith(`${tms.authorizeUrl}?`);
  await page.route(isAuthorizePage, (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    searchParams.set("account", tms.accountId);
    const location = new URL(`${pathname}?${searchParams}`, tms.mockUrl).toString();
    return route.fulfill({ status: 302, headers: { location } });
  });
  try {
    const callback = page.waitForResponse(
      (response) => new URL(response.url()).pathname.endsWith(`/${tms.kind}/oauth/callback`),
      UI_WAIT,
    );
    await linkTmsAccountButton(page, tms.name).click(UI_WAIT);
    await callback;
    await page.waitForLoadState("domcontentloaded");
  } finally {
    await page.unroute(isAuthorizePage);
  }
}

/** Disconnects a TMS on the Integrations page, which must be open. */
export async function disconnectTms(page: Page, name: string) {
  const { settings, connect, manage } = tmsRow(page, name);
  await manage.click(UI_WAIT);
  await settings
    .getByRole("button", { name: uiText(panelMessages.disconnect), exact: true })
    .click();
  await page
    .getByRole("alertdialog")
    .or(page.getByRole("dialog"))
    .getByRole("button", { name: uiPattern(translationSystemsListMessages.disconnectTmsConfirm) })
    .click();
  await waitForDone(page, doneMarkMessages.disconnected);
  await connect.waitFor({ state: "visible", ...UI_WAIT });
}

/** A project of the workspace itself, which must stay when a service is disconnected. */
export async function seedOwnProject(
  { organizationId, userId }: { organizationId: string; userId: string },
  suffix: string,
) {
  const name = `Own project ${suffix}`;
  await db
    .insert(schema.projects)
    .values({ id: `project_own_${suffix}`, organizationId, name, createdByUserId: userId });
  return name;
}
