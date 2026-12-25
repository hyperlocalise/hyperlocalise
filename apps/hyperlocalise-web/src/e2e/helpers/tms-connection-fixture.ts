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
import { integrationRowMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/integration-row.messages";
import { integrationsPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/integrations-page-content.messages";
import { tmsProviderCredentialPanelMessages as panelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/tms-provider-credential-panel.messages";
import { tmsUserConnectButtonMessages } from "@/components/app-shell/tms-user-connect-button.messages";
import { db, schema } from "@/lib/database/client";

import { waitForDone } from "./done-mark";
import { uiPattern, uiText } from "./ui-text";

const UI_WAIT = { timeout: 30_000 };

/** A TMS's row on the Integrations page, by the TMS's name, with the button that connects it. */
export function tmsRow(page: Page, name: string) {
  const row = page
    .getByTestId("integration-row")
    .filter({ has: page.getByText(name, { exact: true }) });
  return {
    row,
    connect: row.getByRole("button", { name: uiText(integrationRowMessages.connect), exact: true }),
    manage: row.getByRole("button", { name: uiText(integrationRowMessages.manage), exact: true }),
  };
}

/** Saves the OAuth app of a TMS on the Integrations page, which must be open. */
export async function saveTmsOAuthApp(
  page: Page,
  name: string,
  app: { displayName: string; clientId: string; clientSecret: string },
) {
  const { row, connect } = tmsRow(page, name);
  await connect.click(UI_WAIT);
  const fill = (label: string, value: string) => row.getByLabel(label, { exact: true }).fill(value);
  await fill(uiText(panelMessages.displayNameLabel), app.displayName);
  await fill(uiText(panelMessages.oauthClientIdLabel), app.clientId);
  await fill(uiText(panelMessages.oauthClientSecretLabel), app.clientSecret);
  await row
    .getByRole("button", { name: uiText(panelMessages.saveProvider, { providerName: name }) })
    .click();
}

/** Enters the secret of a TMS without OAuth on the Integrations page, which must be open, and saves. */
export async function saveTmsSecret(page: Page, name: string, secret: string) {
  const { row, connect } = tmsRow(page, name);
  const secretField = row.getByLabel(uiText(panelMessages.apiTokenSecretLabel), { exact: true });
  if (!(await secretField.isVisible())) await connect.click(UI_WAIT);
  await row.getByLabel(uiText(panelMessages.displayNameLabel), { exact: true }).fill(name);
  await secretField.fill(secret);
  await row
    .getByRole("button", { name: uiText(panelMessages.saveProviderGeneric), exact: true })
    .click();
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
    kind: "crowdin" | "lokalise" | "phrase";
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
  const { row, connect, manage } = tmsRow(page, name);
  await manage.click(UI_WAIT);
  await row.getByRole("button", { name: uiText(panelMessages.disconnect), exact: true }).click();
  await page
    .getByRole("alertdialog")
    .or(page.getByRole("dialog"))
    .getByRole("button", { name: uiPattern(integrationsPageContentMessages.disconnectTmsConfirm) })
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
