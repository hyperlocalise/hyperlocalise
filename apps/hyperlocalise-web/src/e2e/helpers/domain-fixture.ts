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
import { randomBytes, randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { expect } from "vite-plus/test";

import { addDomainDialogMessages as addMessages } from "@/packages/domains/adding-domains/add-domain-dialog.messages";
import { domainListMessages as listMessages } from "@/packages/domains/tracking-domains/domain-list.messages";
import { db, schema } from "@/lib/database/client";
import type { DomainResearchSurface } from "@/lib/domains/research-prototype";
import type {
  LinkedDomainStatus,
  LinkedDomainVerificationMethod,
} from "@/lib/database/schema/linked-domains";

import { organizationPath } from "../constants";
import { openDialog, openPage } from "../fixtures/browser";
import type { EmulatorIdentity } from "./emulator-identity";
import { uiText } from "./ui-text";

/** The test controls of docker/website-mock-e2e, docker/mock-gateway-e2e and docker/dataforseo-mock-e2e. */
const WEBSITE_MOCK_URL = process.env.E2E_WEBSITE_MOCK_URL ?? "http://localhost:4300";
const MOCK_GATEWAY_URL = process.env.E2E_MOCK_GATEWAY_URL ?? "http://localhost:4070";
const DATAFORSEO_MOCK_URL = process.env.E2E_DATAFORSEO_MOCK_URL ?? "http://localhost:4290";
/** Checking a domain looks up its DNS, reads its homepage and asks for its rankings. */
const DOMAIN_REQUEST_TIMEOUT_MS = 60_000;

const { linkedDomains } = schema;

/** A page of a test website. Without a status it answers 200, as HTML. */
export type WebsitePage = {
  status?: number;
  headers?: Record<string, string>;
  body?: string;
  delayMs?: number;
};

async function control(baseUrl: string, path: string, body: unknown) {
  const response = await fetch(new URL(path, baseUrl), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(response.status).toBe(200);
}

/** A domain that no other test has. The stack's DNS leads it to the test websites. */
export function newWebsiteDomain() {
  return `shop-${randomBytes(5).toString("hex")}.website-mock.test`;
}

/** Puts a website online. The pages replace the ones it had; every other path answers 404. */
export function publishWebsite(host: string, pages: Record<string, WebsitePage>) {
  return control(WEBSITE_MOCK_URL, "/sites", { host, pages });
}

/** What the website was asked for, oldest first. */
export async function websiteRequests(host: string) {
  const response = await fetch(
    new URL(`/requests?${new URLSearchParams({ host })}`, WEBSITE_MOCK_URL),
  );
  expect(response.status).toBe(200);
  const { requests } = (await response.json()) as {
    requests: { path: string; userAgent: string | null; status: number }[];
  };
  return requests;
}

/** Sets a name's TXT records, and the address it leads to when that is not the test websites. */
export function setDnsRecords(host: string, records: { txt?: string[]; address?: string }) {
  return control(MOCK_GATEWAY_URL, "/dns", { host, ...records });
}

export async function openDomains(page: Page, identity: EmulatorIdentity) {
  await openPage(page, organizationPath(identity.organizationSlug, "/domains"), "page-domains");
}

/** Opens one of a linked domain's pages, for one of its markets. */
export async function openDomainPage(
  page: Page,
  identity: EmulatorIdentity,
  linkedDomainId: string,
  surface: DomainResearchSurface,
  marketId?: string,
) {
  const query = marketId ? `?locale=${marketId}` : "";
  await openPage(
    page,
    organizationPath(identity.organizationSlug, `/domains/${linkedDomainId}/${surface}${query}`),
    "page-domain",
  );
}

/** Names a domain in the dialog that links one. Returns the dialog, which the caller goes on with. */
export async function startLinkingDomain(page: Page, domain: string) {
  const dialog = await openDialog(
    page,
    page.getByRole("button", { name: uiText(listMessages.addDomain), exact: true }),
    uiText(addMessages.title),
  );
  await dialog.getByLabel(uiText(addMessages.domainLabel), { exact: true }).fill(domain);
  await dialog.getByRole("button", { name: uiText(addMessages.continue), exact: true }).click();
  return dialog;
}

const METHOD_LABELS = {
  dns_txt: addMessages.dnsTxt,
  html_file: addMessages.htmlFile,
  meta_tag: addMessages.metaTag,
} as const;

/** Picks how to prove who owns the domain, which shows what has to be published. */
export async function chooseMethod(dialog: Locator, method: LinkedDomainVerificationMethod) {
  await dialog.getByRole("combobox", { name: uiText(addMessages.verificationMethod) }).click();
  await dialog
    .page()
    .getByRole("option", { name: new RegExp(`^${uiText(METHOD_LABELS[method])}`) })
    .click();
}

/** Picks how to prove who owns the domain, and the markets. Stops before the domain is added. */
export async function chooseMethodAndMarkets(
  dialog: Locator,
  method: LinkedDomainVerificationMethod,
  marketLabels: string[],
) {
  await chooseMethod(dialog, method);
  await dialog.getByRole("button", { name: uiText(addMessages.continue), exact: true }).click();
  await dialog
    .getByRole("list", { name: uiText(addMessages.marketsStep), exact: true })
    .getByRole("checkbox")
    .first()
    .waitFor({ state: "visible", timeout: DOMAIN_REQUEST_TIMEOUT_MS });
  for (const checkbox of await dialog.getByRole("checkbox", { checked: true }).all()) {
    await checkbox.uncheck();
  }
  for (const label of marketLabels) {
    await dialog.getByRole("checkbox", { name: label }).check();
  }
}

/** Picks the project a domain goes to by its name, or "Leave unassigned" for none. */
export async function chooseDomainProject(dialog: Locator, option: string) {
  await dialog
    .getByRole("button", { name: new RegExp(`^${uiText(addMessages.project)}:`) })
    .click();
  await dialog.page().getByRole("option", { name: option }).click();
}

/** Presses the last button, which checks the domain, and expects this reason not to link it. */
export async function expectNotLinked(dialog: Locator, reason: string) {
  const finish = dialog.getByRole("button", { name: uiText(addMessages.addDomain) });
  await finish.click();
  await dialog
    .getByRole("alert")
    .filter({ hasText: reason })
    .first()
    .waitFor({ state: "visible", timeout: DOMAIN_REQUEST_TIMEOUT_MS });
}

/** Presses the last button, which checks the domain, and expects the dialog to finish. */
export async function finishLinking(dialog: Locator) {
  await dialog.getByRole("button", { name: uiText(addMessages.addDomain) }).click();
  await dialog.waitFor({ state: "hidden", timeout: DOMAIN_REQUEST_TIMEOUT_MS });
}

/** A domain's row in the workspace's list. */
export function domainRow(page: Page, domain: string) {
  return page.getByRole("row").filter({
    has: page.getByRole("link", { name: domain, exact: true }),
  });
}

/** The claims on a domain, in every workspace, oldest first. */
export function readDomainClaims(domain: string) {
  return db
    .select()
    .from(linkedDomains)
    .where(eq(linkedDomains.domainKey, domain))
    .orderBy(linkedDomains.createdAt);
}

/** Links a domain straight in the database, for tests of what comes after. */
export async function seedLinkedDomain(input: {
  organizationId: string;
  domain?: string;
  marketIds: string[];
  status?: LinkedDomainStatus;
  projectId?: string;
}) {
  const domain = input.domain ?? newWebsiteDomain();
  const status = input.status ?? "verified";
  const [claim] = await db
    .insert(linkedDomains)
    .values({
      organizationId: input.organizationId,
      domainKey: domain,
      domainSlug: domain.replaceAll(".", "-"),
      sourceUrl: `https://${domain}/`,
      marketIds: input.marketIds,
      projectId: input.projectId,
      status,
      verificationToken: randomUUID(),
      ...(status === "verified" ? { verifiedMethod: "dns_txt", verifiedAt: new Date() } : {}),
    })
    .returning({ id: linkedDomains.id });
  return { id: claim!.id, domain };
}

/** Where a website ranks for a keyword in one country. */
export type SearchRanking = {
  keyword: string;
  rank: number;
  /** Searches a month. */
  volume: number;
  /** Visits a month that the ranking brings. */
  traffic: number;
  path: string;
};

/** Sets where a website ranks in the search data. The rankings replace the country's older ones. */
export function setSearchRankings(domain: string, locationCode: number, rankings: SearchRanking[]) {
  return control(DATAFORSEO_MOCK_URL, "/rankings", { domain, locationCode, rankings });
}

/** The requests for search data whose body has this text, oldest first. */
export async function searchDataRequests(text: string) {
  const response = await fetch(
    new URL(`/requests?${new URLSearchParams({ text })}`, DATAFORSEO_MOCK_URL),
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { requests: { path: string; body: unknown }[] }).requests;
}
