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
// Connecting Crowdin in the browser, by OAuth or with a personal access token. The Crowdin flows that
// don't test this save the connection with `seedCrowdinConnection` instead.
import { randomInt, randomUUID } from "node:crypto";

import type { Page } from "playwright";

import { tmsProviderCredentialPanelMessages as panelMessages } from "@/packages/integrations/connecting-translation-systems/tms-provider-credential-panel.messages";
import { crowdinUserPatConnectDialogMessages as tokenMessages } from "@/components/app-shell/crowdin-user-pat-connect-dialog.messages";
import { getTmsProviderBranding } from "@/lib/providers/shared/tms-provider-branding";

import {
  CROWDIN_MOCK_BASE_URL,
  CROWDIN_MOCK_CONTROL_URL,
  loadCrowdinAccount,
  type CrowdinMockData,
} from "./crowdin-glossary-fixture";
import { buildCrowdinProject } from "./crowdin-project-fixture";
import type { EmulatorIdentity } from "./emulator-identity";
import { closeServiceSettings, openIntegrations } from "./pipes-fixture";
import {
  linkTmsAccount,
  linkTmsAccountButton,
  saveTmsOAuthApp,
  tmsRow,
} from "./tms-connection-fixture";
import { uiText } from "./ui-text";

const UI_WAIT = { timeout: 30_000 };

export const CROWDIN = getTmsProviderBranding("crowdin").name;

/** A person in Crowdin with one project, an OAuth app and a personal access token. */
export function buildCrowdinPerson() {
  const suffix = randomUUID().slice(0, 8);
  const crowdin = buildCrowdinProject();
  const token = `e2e-crowdin-${randomUUID()}`;
  const oauthApp: NonNullable<CrowdinMockData["oauthApp"]> = {
    clientId: `crowdin-app-${suffix}`,
    clientSecret: `crowdin-secret-${randomUUID()}`,
  };
  const user = {
    id: randomInt(1_000_000, 90_000_000),
    username: `crowdin-${suffix}`,
    email: `crowdin-${suffix}@example.test`,
    fullName: "Cleo Crowdin",
  };
  const data = {
    projects: [crowdin.project],
    glossaries: [],
    user,
    oauthApp,
  } satisfies CrowdinMockData;
  return { ...crowdin, suffix, token, user, oauthApp, data };
}

export type CrowdinPerson = ReturnType<typeof buildCrowdinPerson>;

/** Signs in to Crowdin with the button in the page's header, and comes back to the app. */
export async function linkCrowdinAccount(page: Page, person: CrowdinPerson) {
  await linkTmsAccount(page, {
    name: CROWDIN,
    kind: "crowdin",
    authorizeUrl: "https://accounts.crowdin.com/oauth/authorize",
    mockUrl: CROWDIN_MOCK_CONTROL_URL,
    accountId: person.token,
  });
}

/** Connects Crowdin by OAuth: the workspace's app on the Integrations page, then the person's account. */
export async function connectCrowdin(
  page: Page,
  identity: EmulatorIdentity,
  person: CrowdinPerson,
) {
  await loadCrowdinAccount(person.token, person.data);
  await openIntegrations(page, identity);
  await saveTmsOAuthApp(page, CROWDIN, { displayName: CROWDIN, ...person.oauthApp });
  await linkCrowdinAccount(page, person);
  await linkTmsAccountButton(page, CROWDIN).waitFor({ state: "detached", ...UI_WAIT });
}

/** Turns on personal access tokens for the workspace, on the Integrations page, which must be open. */
export async function enableCrowdinTokens(page: Page) {
  const { settings, connect } = tmsRow(page, CROWDIN);
  await connect.click(UI_WAIT);
  const field = (label: string) => settings.getByLabel(label, { exact: true });
  await field(uiText(panelMessages.authenticationMethodLabel)).click();
  await page
    .getByRole("option", { name: uiText(panelMessages.personalAccessTokenOption), exact: true })
    .click();
  await field(uiText(panelMessages.displayNameLabel)).fill(CROWDIN);
  await field(uiText(panelMessages.apiBaseUrlLabel)).fill(CROWDIN_MOCK_BASE_URL);
  await settings
    .getByRole("button", {
      name: uiText(panelMessages.enableProviderTokens, { providerName: CROWDIN }),
      exact: true,
    })
    .click();
  await closeServiceSettings(page, CROWDIN);
}

/** Pastes a personal access token in the dialog behind the header's button, and sends it. */
export async function pasteCrowdinToken(page: Page, token: string) {
  const dialog = page.getByRole("dialog", {
    name: uiText(tokenMessages.title, { provider: CROWDIN }),
  });
  if (!(await dialog.isVisible())) await linkTmsAccountButton(page, CROWDIN).click(UI_WAIT);
  await dialog.getByLabel(uiText(tokenMessages.tokenLabel), { exact: true }).fill(token);
  const [response] = await Promise.all([
    page.waitForResponse((answer) => answer.url().endsWith("/crowdin/user/pat"), UI_WAIT),
    dialog.getByRole("button", { name: uiText(tokenMessages.connect), exact: true }).click(),
  ]);
  return { dialog, response };
}
