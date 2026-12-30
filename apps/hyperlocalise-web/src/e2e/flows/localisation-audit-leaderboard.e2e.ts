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
 * The public list of audited websites. It is kept for 5 minutes in go-svc and 5 more in the web app,
 * so a new score can take 10 minutes to show. The test is in its own file to wait for that while
 * the other flows run.
 */
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import {
  getLocalisationAuditPageCopy,
  getLocalisationAuditResultCopy,
} from "@/components/marketing/localisation-audit/localisation-audit-page-content";
import { db, schema } from "@/lib/database/client";
import { hostnameToDomainSlug } from "@/lib/localisation-audit/domain-slug";

import { getE2ePage, openPage, useE2eBrowser } from "../fixtures/browser";
import { newWebsiteDomain, publishWebsite } from "../helpers/domain-fixture";

const LISTED = { timeout: 12 * 60_000, interval: 15_000 };
const TEST_TIMEOUT_MS = 16 * 60_000;

const form = getLocalisationAuditPageCopy("en");
const result = getLocalisationAuditResultCopy("en");
const { localisationAudits } = schema;

describe("localisation audit leaderboard", () => {
  useE2eBrowser();

  // @journey connect.audit.list
  it(
    "lists the score of a new audit once the kept list runs out",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const domain = newWebsiteDomain();
      const reportPath = `/en/localisation-audit/${hostnameToDomainSlug(domain)}`;
      await publishWebsite(domain, {
        "/": {
          body: `<!doctype html><html lang="en"><head><title>Harbour Bags</title></head><body>
            <main><h1>Harbour Bags</h1><p>We make leather bags by hand in our workshop. Every bag is
            made to last, and you can send it back to us for repair whenever you need.</p></main>
            </body></html>`,
        },
      });

      // This visit also keeps a list without the new website, unless one is kept already.
      await openPage(page, "/en/localisation-audit", "page-localisation-audit");
      await page.getByLabel(form.urlLabel, { exact: true }).first().fill(`https://${domain}`);
      await page.getByRole("button", { name: form.submit }).first().click();
      await page.waitForURL(`**${reportPath}`, { timeout: 60_000 });
      await page.getByText(result.fixFirstHeading).first().waitFor({ timeout: 120_000 });
      const [audit] = await db
        .select({ score: localisationAudits.score })
        .from(localisationAudits)
        .where(
          and(eq(localisationAudits.domainKey, domain), eq(localisationAudits.status, "succeeded")),
        );
      expect(audit?.score).toEqual(expect.any(Number));

      // Every row is in the page, also those behind "Show more".
      const listed = page.locator(`#leaderboard a[href="${reportPath}"] [role="meter"]`);
      await expect
        .poll(async () => {
          await openPage(page, "/en/localisation-audit", "page-localisation-audit");
          return listed.evaluateAll((meters) =>
            meters.map((meter) => meter.getAttribute("aria-valuenow")),
          );
        }, LISTED)
        .toEqual([String(audit!.score)]);
    },
    TEST_TIMEOUT_MS,
  );
});
