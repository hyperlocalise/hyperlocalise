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
import { describe, expect, it } from "vite-plus/test";

import { getContactPageCopy } from "@/components/marketing/contact/contact-page-content";
import { homepageMessages } from "@/components/marketing/homepage/homepage.messages";
import { getPricingPageCopy } from "@/components/marketing/pricing/pricing-page-content";
import { DEFAULT_APP_LOCALE } from "@/lib/app-i18n/locales";

import { E2E_DEFAULT_LOCALE, e2eUrl } from "../constants";
import { getE2ePage, openPage, useE2eBrowser } from "../fixtures/browser";
import { uiText } from "../helpers/ui-text";

const MARKETING_PAGES = [
  { path: "/integrations", testId: "page-integrations" },
  { path: "/iris", testId: "page-iris" },
  { path: "/company", testId: "page-company" },
  { path: "/startups", testId: "page-startups" },
  { path: "/localisation-audit", testId: "page-localisation-audit" },
];

/** Opens a marketing page in English. */
async function openMarketingPage(path: string, testId: string) {
  const page = getE2ePage();
  await openPage(page, `/${E2E_DEFAULT_LOCALE}${path}`, testId);
  return page;
}

const NOT_FOUND_PATHS = [
  `/${E2E_DEFAULT_LOCALE}/this-page-does-not-exist`,
  `/${E2E_DEFAULT_LOCALE}/blog/this-post-does-not-exist`,
  // Locale segments must be full app locales such as `fr-FR`.
  "/fr",
];

describe("marketing pages", () => {
  useE2eBrowser();

  it("renders the homepage hero without sign-in", async () => {
    const page = await openMarketingPage("", "page-home");

    await page
      .getByRole("heading", { name: uiText(homepageMessages.heroHeadline) })
      .waitFor({ state: "visible", timeout: 30_000 });
    await page
      .getByRole("link", { name: uiText(homepageMessages.explore) })
      .first()
      .waitFor({ state: "visible" });
  });

  it("renders pricing, legal, and contact pages from local copy", async () => {
    const page = await openMarketingPage("/pricing", "page-pricing");
    await page
      .getByRole("heading", { name: getPricingPageCopy(DEFAULT_APP_LOCALE).compareHeading })
      .waitFor({ state: "visible" });

    await openMarketingPage("/privacy", "page-privacy");
    await openMarketingPage("/terms", "page-terms");
    await openMarketingPage("/support", "page-support");

    await openMarketingPage("/contact", "page-contact");
    await page
      .getByRole("button", { name: getContactPageCopy(DEFAULT_APP_LOCALE).emailCta })
      .waitFor({ state: "visible" });
  });

  it("renders product, company, and program pages", async () => {
    for (const { path, testId } of MARKETING_PAGES) {
      await openMarketingPage(path, testId);
    }
  }, 120_000);

  it("lists blog posts and opens one", async () => {
    const page = await openMarketingPage("/blog", "page-blog");
    const blogPath = `/${E2E_DEFAULT_LOCALE}/blog`;

    const firstPost = page.locator(`main a[href^="${blogPath}/"]`).first();
    const postPath = await firstPost.getAttribute("href");
    expect(postPath).toBeTruthy();
    await page.goto(e2eUrl(postPath ?? blogPath), { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { level: 1 }).waitFor({ state: "visible", timeout: 30_000 });
    expect(await page.getByTestId("page-not-found").count()).toBe(0);
  }, 120_000);

  it("renders the homepage in French", async () => {
    const page = getE2ePage();
    await page.goto(e2eUrl("/fr-FR"), { waitUntil: "domcontentloaded" });
    await page
      .getByRole("heading", { name: uiText(homepageMessages.heroHeadline, undefined, "fr-FR") })
      .waitFor({ state: "visible", timeout: 30_000 });
  });

  it("returns the not-found page for unknown paths and locales", async () => {
    const page = getE2ePage();

    for (const path of NOT_FOUND_PATHS) {
      const response = await page.goto(e2eUrl(path), { waitUntil: "domcontentloaded" });
      expect(response?.status()).toBe(404);
      if (path.startsWith(`/${E2E_DEFAULT_LOCALE}/`)) {
        await page.getByTestId("page-not-found").waitFor({ state: "visible", timeout: 30_000 });
      }
    }
  }, 120_000);
});
