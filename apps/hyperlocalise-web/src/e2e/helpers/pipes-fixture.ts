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

import type { Locator, Page } from "playwright";

import { integrationRowMessages } from "@/packages/integrations/browsing-integrations/integration-row.messages";
import { db, schema } from "@/lib/database/client";
import { HUBSPOT_PIPES_SLUG } from "@/lib/hubspot/constants";
import { getIntegrationCopyDescriptors } from "@/lib/integrations/integration-catalog.copy";
import type { PipesProviderSlug } from "@/lib/pipes/providers";

import { organizationPath } from "../constants";
import { openPage } from "../fixtures/browser";
import { createEmulatorWorkosClient } from "./emulator-client";
import type { EmulatorIdentity } from "./emulator-identity";
import { uiText } from "./ui-text";

const UI_TIMEOUT = 30_000;

/** Where HubSpot's API is. Inside the stack, the mock gateway answers there. */
export const HUBSPOT_API_HOST = "api.hubapi.com";

/** The one email in docker/hubspot-mock-e2e/server.mjs, and the file the app makes of it. */
export const HUBSPOT_EMAIL = {
  id: "7001",
  name: "Harbour welcome",
  locale: "en",
  sourcePath: "hubspot/emails/7001/harbour-welcome.html",
};

export async function openIntegrations(page: Page, identity: EmulatorIdentity) {
  await openPage(
    page,
    organizationPath(identity.organizationSlug, "/integrations"),
    "page-workspace-integrations",
  );
}

/** HubSpot's row on the Integrations page. */
export function hubspotRow(page: Page) {
  return integrationRow(page, HUBSPOT_PIPES_SLUG);
}

/** A provider on the Integrations page, see `serviceRow`. */
export function integrationRow(page: Page, provider: PipesProviderSlug) {
  const descriptors = getIntegrationCopyDescriptors(provider);
  if (!descriptors) {
    throw new Error(`${provider} is not in the integration catalog`);
  }
  return serviceRow(page, uiText(descriptors.name));
}

/**
 * A service on the Integrations page by its name: its row, with the button that connects it, the one
 * that repairs it and the one that opens its settings, and the settings, which open beside the list.
 */
export function serviceRow(page: Page, name: string) {
  const row = page
    .getByTestId("integration-row")
    .filter({ has: page.getByText(name, { exact: true }) });
  // Open settings hide the list behind them from screen readers, but its rows still show.
  const button = (message: Parameters<typeof uiText>[0]) =>
    row.getByRole("button", { name: uiText(message), exact: true, includeHidden: true });
  return {
    row,
    connect: button(integrationRowMessages.connect),
    reconnect: button(integrationRowMessages.reconnect),
    manage: button(integrationRowMessages.manage),
    settings: page.getByRole("dialog", { name, exact: true }),
  };
}

/** Closes the settings of a connected service, which cover the rest of the page. */
export async function closeServiceSettings(page: Page, name: string) {
  const { settings, manage } = serviceRow(page, name);
  await manage.waitFor({ state: "visible", timeout: UI_TIMEOUT });
  await page.keyboard.press("Escape");
  await settings.waitFor({ state: "hidden", timeout: UI_TIMEOUT });
}

/** Connects HubSpot for the signed-in person on the Integrations page, which must be open. */
export async function connectHubspot(page: Page) {
  const { connect, manage } = hubspotRow(page);
  await allowInSignInWindow(page, connect);
  await manage.waitFor({ state: "visible", timeout: UI_TIMEOUT });
}

/** Clicks what opens a provider's sign-in window, allows access there, and waits until it closes. */
export async function allowInSignInWindow(page: Page, opensWindow: Locator) {
  const [signIn] = await Promise.all([
    page.waitForEvent("popup", { timeout: UI_TIMEOUT }),
    opensWindow.click({ timeout: UI_TIMEOUT }),
  ]);
  // The emulator's own page, so there is no app message for this label. The window closes itself
  // once the emulator has sent it back to the app.
  await Promise.all([
    signIn.waitForEvent("close", { timeout: UI_TIMEOUT }),
    signIn.getByRole("button", { name: "Allow", exact: true }).click({ timeout: UI_TIMEOUT }),
  ]);
}

/** What the app gets when it asks WorkOS for this person's HubSpot token. */
export async function readHubspotToken(identity: EmulatorIdentity) {
  return createEmulatorWorkosClient().pipes.getAccessToken({
    provider: HUBSPOT_PIPES_SLUG,
    userId: identity.workosUserId,
    organizationId: identity.workosOrganizationId,
  });
}

/**
 * Adds an active automation, started by hand, that imports the mock's email into a project with the
 * HubSpot account `person` connected, as if they had made it. The project's source language must be
 * the email's.
 */
export async function seedHubspotImportAutomation(input: {
  organizationId: string;
  projectId: string;
  name: string;
  person: { userId: string; workosUserId: string };
}) {
  const [automation] = await db
    .insert(schema.workspaceAutomations)
    .values({
      organizationId: input.organizationId,
      authorUserId: input.person.userId,
      projectId: input.projectId,
      name: input.name,
      instructions: "Import the email.",
      triggerConfig: { mode: "manual" },
      repositoryTarget: { kind: "none" },
      toolConfig: {
        hubspot: {
          enabled: true,
          workosUserId: input.person.workosUserId,
          sourceLocale: HUBSPOT_EMAIL.locale,
          emailIds: [HUBSPOT_EMAIL.id],
        },
      },
    })
    .returning({ id: schema.workspaceAutomations.id });
  return automation!.id;
}
