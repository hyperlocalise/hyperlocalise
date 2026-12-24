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
/** Ahrefs, Semrush and Zernio, as their mocks play them, and their rows on the Integrations page. */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import { integrationRowMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/integration-row.messages";
import { semrushConnectionPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/semrush-connection-panel.messages";
import { zernioConnectionPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/zernio-connection-panel.messages";

import type { EmulatorIdentity } from "./emulator-identity";
import { openIntegrations } from "./pipes-fixture";
import { uiText } from "./ui-text";

/** The control servers of docker/seo-tools-mock-e2e and docker/zernio-mock-e2e. */
const SEO_TOOLS_MOCK_URL = process.env.E2E_SEO_TOOLS_MOCK_URL ?? "http://localhost:4400";
const ZERNIO_MOCK_URL = process.env.E2E_ZERNIO_MOCK_URL ?? "http://localhost:4410";
const UI_TIMEOUT_MS = 30_000;

/** `country` has two small letters. `difficulty` goes from 0 to 100. */
export type Keyword = { keyword: string; country: string; volume: number; difficulty: number };

export type ZernioAccount = { _id: string; platform: string; name: string };

export type ZernioAd = {
  name: string;
  /** What the ad was made as: ACTIVE spends money. */
  configuredStatus: string;
  goal: string;
  budget?: { amount: number; type: string };
  creative: { headline?: string; body?: string; linkUrl?: string };
  targeting?: Record<string, unknown>;
};

type ZernioCampaign = { campaignName: string; status: string; adSets: { ads: ZernioAd[] }[] };

async function control<T>(method: string, url: string, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  expect(response.ok, `${method} ${url}: ${response.status} ${text}`).toBe(true);
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Makes an API key of the service, which knows these keywords only. */
export async function createSeoKey(service: "ahrefs" | "semrush", keywords: Keyword[]) {
  const key = `${service}${randomUUID().replaceAll("-", "")}`;
  await control("PUT", `${SEO_TOOLS_MOCK_URL}/keys/${key}`, { service, keywords });
  return key;
}

export async function revokeSeoKey(key: string) {
  await control("DELETE", `${SEO_TOOLS_MOCK_URL}/keys/${key}`);
}

/** The tools that were called with the key, oldest first. */
export async function readSeoCalls(key: string) {
  const { calls } = await control<{
    calls: { name: string; arguments: Record<string, unknown> }[];
  }>("GET", `${SEO_TOOLS_MOCK_URL}/keys/${key}/calls`);
  return calls;
}

export async function createZernioKey(accounts: ZernioAccount[]) {
  const key = `zernio${randomUUID().replaceAll("-", "")}`;
  await control("PUT", `${ZERNIO_MOCK_URL}/keys/${key}`, { accounts });
  return key;
}

export async function revokeZernioKey(key: string) {
  await control("DELETE", `${ZERNIO_MOCK_URL}/keys/${key}`);
}

/** The campaigns made with the key, oldest first. */
export async function readZernioCampaigns(key: string) {
  const { campaigns } = await control<{ campaigns: ZernioCampaign[] }>(
    "GET",
    `${ZERNIO_MOCK_URL}/keys/${key}/campaigns`,
  );
  return campaigns.map(({ campaignName, status, adSets }) => ({
    name: campaignName,
    status,
    ads: adSets.flatMap(({ ads }) => ads),
  }));
}

const PANELS = {
  semrush: semrushConnectionPanelMessages,
  zernio: zernioConnectionPanelMessages,
};

/** The service's row on the Integrations page. */
export function apiKeyRow(page: Page, service: keyof typeof PANELS) {
  return page
    .getByTestId("integration-row")
    .filter({ has: page.getByText(uiText(PANELS[service].rowName), { exact: true }) });
}

/** Opens the Integrations page and saves an API key of the service, whether or not it works. */
async function saveApiKey(
  page: Page,
  identity: EmulatorIdentity,
  service: keyof typeof PANELS,
  key: string,
  displayName: string,
) {
  const messages = PANELS[service];
  await openIntegrations(page, identity);
  const row = apiKeyRow(page, service);
  await row
    .getByRole("button", { name: uiText(integrationRowMessages.connect) })
    .click({ timeout: UI_TIMEOUT_MS });
  await row.getByLabel(uiText(messages.displayNameLabel), { exact: true }).fill(displayName);
  await row.getByLabel(uiText(messages.apiKeyLabel), { exact: true }).fill(key);
  await row.getByRole("button", { name: uiText(messages.save), exact: true }).click();
  return row;
}

/** Saves an API key that nobody made, and waits until the app says that it can't. */
export async function expectKeyRefused(
  page: Page,
  identity: EmulatorIdentity,
  service: keyof typeof PANELS,
) {
  const row = await saveApiKey(page, identity, service, `wrong${randomUUID()}`, "Wrong key");
  // The notice's title has no full stop.
  await row
    .getByText(uiText(PANELS[service].saveFailed).replace(/\.$/, ""))
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Connects the service with an API key that works. */
export async function connectWithApiKey(...input: Parameters<typeof saveApiKey>) {
  const row = await saveApiKey(...input);
  const [, , service, key] = input;
  await row
    .getByText(uiText(PANELS[service].tokenConfigured, { suffix: `••••${key.slice(-4)}` }))
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return row;
}
