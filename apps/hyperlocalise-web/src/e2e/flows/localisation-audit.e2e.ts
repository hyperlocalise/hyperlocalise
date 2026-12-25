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
 * The free localisation audit. docker/website-mock-e2e/server.mjs plays the audited websites, and
 * src/e2e/sandbox/page-reader.cjs the browser that reads them. It doesn't run a page's JavaScript.
 */
import { randomUUID } from "node:crypto";

import { and, asc, eq, gte, like } from "drizzle-orm";
import type { Page } from "playwright";
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { addDomainDialogMessages as addMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/domains/_components/add-domain-dialog.messages";
import { domainAuditViewMessages as deepMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/domains/_components/domain-audit-view.messages";
import {
  getLocalisationAuditPageCopy,
  getLocalisationAuditResultCopy,
} from "@/components/marketing/localisation-audit/localisation-audit-page-content";
import { db, schema } from "@/lib/database/client";
import { hostnameToDomainSlug } from "@/lib/localisation-audit/domain-slug";
import { LOCALISATION_AUDIT_RERUN_MS } from "@/lib/localisation-audit/types";

import { e2eUrl } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import {
  newWebsiteDomain,
  openDomainPage,
  publishWebsite,
  seedLinkedDomain,
  setDnsRecords,
  websiteRequests,
  type WebsitePage,
} from "../helpers/domain-fixture";
import { emailsTo } from "../helpers/emails";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 300_000;
/** Reading a site and scoring it. */
const AUDITED = { timeout: 120_000, interval: 1_000 };
const LOADED = { state: "visible", timeout: 30_000 } as const;
/** Longer than the audit waits for a page. */
const TOO_SLOW_MS = 25_000;

const form = getLocalisationAuditPageCopy("en");
const result = getLocalisationAuditResultCopy("en");
const { localisationAudits, localisationAuditLeads, localisationDeepAudits } = schema;

const reportPath = (domain: string) => `/en/localisation-audit/${hostnameToDomainSlug(domain)}`;

function html(lang: string, title: string, text: string): WebsitePage {
  return {
    body: `<!doctype html><html lang="${lang}"><head><title>${title}</title></head><body>
      <nav><a href="/">English</a> <a href="/fr/">Français</a> <a href="/de/">Deutsch</a></nav>
      <main><h1>${title}</h1><p>${text}</p></main></body></html>`,
  };
}

const ENGLISH =
  "We make leather bags by hand in our workshop. Every bag is made to last, and you can send it back to us for repair whenever you need. Choose the colour that you like, and we will ship it to your door within a week.";
const FRENCH =
  "Nous fabriquons nos sacs en cuir à la main dans notre atelier. Chaque sac est fait pour durer, et vous pouvez nous le renvoyer pour une réparation quand vous le souhaitez. Choisissez la couleur qui vous plaît, et nous vous le livrons chez vous en une semaine.";
const SPANISH =
  "Hacemos nuestros bolsos de cuero a mano en nuestro taller. Cada bolso está hecho para durar, y puedes enviárnoslo para repararlo siempre que lo necesites. Elige el color que más te guste y te lo llevamos a casa en una semana.";
const GERMAN =
  "Wir fertigen unsere Ledertaschen von Hand in der eigenen Werkstatt. Jede Tasche ist für viele Jahre gemacht, und Sie können sie jederzeit zur Reparatur an uns senden. Wählen Sie die Farbe, die Ihnen gefällt, und wir liefern sie innerhalb einer Woche nach Hause.";

/**
 * A shop in three languages with three mistakes: no page names its other languages (hreflang), the
 * French page is still in English, and the German page says that it is English.
 */
async function publishShopWithMistakes() {
  const domain = newWebsiteDomain();
  await publishWebsite(domain, {
    "/": html("en", "Harbour Bags", ENGLISH),
    "/fr/": html("fr", "Harbour Bags France", ENGLISH),
    "/de/": html("en", "Harbour Taschen", GERMAN),
  });
  return domain;
}

/**
 * A page of a shop whose design has room for English only: the button has a fixed width, and the
 * offer stays on one line.
 */
function designedPage(lang: string, title: string, text: string, buy: string, offer: string) {
  return {
    body: `<!doctype html><html lang="${lang}"><head><title>${title}</title><style>
      body { margin: 0; font: 16px sans-serif }
      .buy { width: 140px; overflow: hidden; white-space: nowrap }
      .offer { white-space: nowrap }
      </style></head><body>
      <nav><a href="/">English</a> <a href="/fr/">Français</a> <a href="/de/">Deutsch</a>
      <a href="/es/">Español</a> <a href="/care/">Care</a> <a href="/fr/care/">Entretien</a></nav>
      <main><h1>${title}</h1><p>${text}</p><p class="offer">${offer}</p>
      <button class="buy">${buy}</button></main></body></html>`,
  };
}

async function readAudit(domain: string) {
  const [audit] = await db
    .select()
    .from(localisationAudits)
    .where(eq(localisationAudits.domainKey, domain));
  return audit;
}

/** Types an address on the public page and asks for its score. */
async function askForAudit(page: Page, url: string) {
  await openPage(page, "/en/localisation-audit", "page-localisation-audit");
  await page.getByLabel(form.urlLabel, { exact: true }).first().fill(url);
  await page.getByRole("button", { name: form.submit }).first().click();
}

/**
 * Asks for a score from the public page, which must be open, without its form. The page's own
 * requests carry the proof that it is not a bot. Returns the status of the answer.
 */
function startAudit(page: Page, url: string) {
  return page.evaluate(async (address) => {
    const response = await fetch("/api/localisation-audit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: address }),
    });
    return response.status;
  }, url);
}

async function waitForStatus(domain: string, status: string) {
  await expect.poll(async () => (await readAudit(domain))?.status, AUDITED).toBe(status);
}

/** The public page, for a visitor who is not signed in. */
async function openAsVisitor() {
  const page = getE2ePage();
  await page.context().clearCookies();
  await openPage(page, "/en/localisation-audit", "page-localisation-audit");
  return page;
}

describe("localisation audit", () => {
  useE2eBrowser();

  // Visitors can start only so many audits a day in all, so the ones of earlier tests move back.
  beforeEach(async () => {
    await db
      .update(localisationAudits)
      .set({ lastAttemptAt: new Date(Date.now() - 2 * LOCALISATION_AUDIT_RERUN_MS) })
      .where(
        and(
          like(localisationAudits.domainKey, "%.website-mock.test"),
          gte(localisationAudits.lastAttemptAt, new Date(Date.now() - LOCALISATION_AUDIT_RERUN_MS)),
        ),
      );
  });

  // @journey connect.audit > connect.audit.mistakes > connect.audit.email > connect.audit.list > connect.audit.claim
  it(
    "names the mistakes of a site, sends a summary by email, and leads to claiming the domain",
    async () => {
      const page = await openAsVisitor();
      const domain = await publishShopWithMistakes();
      const email = `visitor-${randomUUID()}@example.test`;

      await askForAudit(page, `https://${domain}`);
      await page.waitForURL(`**${reportPath(domain)}`, { timeout: 60_000 });
      // The report comes up by itself, without a reload.
      await page.getByText(result.fixFirstHeading).first().waitFor({ timeout: 120_000 });

      const audit = (await readAudit(domain))!;
      expect(audit).toMatchObject({ status: "succeeded", attemptNumber: 1 });
      const findings = audit.report!.findings.map(({ title, url }) => [
        title,
        url && new URL(url).pathname,
      ]);
      const mistakes = [
        ["No hreflang annotations found", "/"],
        ["Locale URL still reads as English", "/fr/"],
        ["URL locale and html lang disagree", "/de/"],
      ];
      expect(findings).toEqual(expect.arrayContaining(mistakes));
      expect(audit.report!.pagesCrawled).toBe(3);
      const read = (await websiteRequests(domain)).map(({ path }) => path);
      expect(read).toEqual(expect.arrayContaining(["/", "/fr/", "/de/", "/robots.txt"]));

      // The summary goes to the visitor, whose address nobody else sees.
      await page.getByLabel(result.emailLabel).fill(email);
      await page.getByRole("button", { name: result.unlockSubmit }).click();
      await page.getByText(result.unlockQueued).waitFor(LOADED);
      await expect.poll(async () => (await emailsTo(email)).length, AUDITED).toBe(1);
      const [sent] = await emailsTo(email);
      expect(sent!.text).toContain(`Score: ${audit.score}/100`);
      const [lead] = await db
        .select()
        .from(localisationAuditLeads)
        .where(eq(localisationAuditLeads.auditId, audit.id));
      expect(lead).toMatchObject({ email });

      const link = sent!.text.match(/https?:\/\/\S+\/verify\?\S+/)![0];
      const { pathname, search } = new URL(link);
      await page.goto(e2eUrl(`${pathname}${search}`));
      expect(new URL(page.url()).pathname).toBe(reportPath(domain));
      for (const [title] of mistakes) {
        expect(await page.content()).toContain(title);
      }
      const answer = await page.request.get(e2eUrl(`/api/localisation-audit/${audit.domainSlug}`));
      expect(await answer.text()).not.toContain(email);
      expect(await page.content()).not.toContain(email);

      // The list of sites has the report's score.
      await openPage(page, "/en/localisation-audit", "page-localisation-audit");
      const listed = page.locator(`#leaderboard a[href="${reportPath(domain)}"]`);
      expect(
        await listed.getByRole("meter", { includeHidden: true }).getAttribute("aria-valuenow"),
      ).toBe(String(audit.score));

      // A second look on the same day opens the same report.
      await askForAudit(page, `http://${domain}/fr/`);
      await page.waitForURL(`**${reportPath(domain)}`, { timeout: 60_000 });
      await page.getByText(result.fixFirstHeading).first().waitFor(LOADED);
      expect(await readAudit(domain)).toMatchObject({ id: audit.id, attemptNumber: 1 });

      // Someone with a workspace takes the domain over from its report.
      const admin = await loginAsAdmin(page);
      await enableWorkspaceFlag(admin, "workspace-domains");
      await page.goto(e2eUrl(`/en/claim-domain/${audit.domainSlug}`));
      const dialog = page.getByRole("dialog");
      await dialog.waitFor(LOADED);
      expect(new URL(page.url()).pathname).toBe(`/en/org/${admin.organizationSlug}/domains`);
      await expect.poll(() => dialog.innerText()).toContain(domain);
      expect(await dialog.getByText(uiText(addMessages.title)).count()).toBeGreaterThan(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.audit.layout
  it(
    "names pages whose translation breaks the layout, unless the original breaks it as well",
    async () => {
      const page = await openAsVisitor();
      const domain = newWebsiteDomain();
      const longOffer = "Nur in dieser Woche versenden wir jede Bestellung kostenlos. ".repeat(6);
      await publishWebsite(domain, {
        "/": designedPage("en", "Harbour Bags", ENGLISH, "Add to bag", "Free delivery"),
        "/fr/": designedPage(
          "fr",
          "Sacs Harbour",
          FRENCH,
          "Ajouter cet article au panier",
          "Livraison offerte",
        ),
        "/de/": designedPage("de", "Harbour Taschen", GERMAN, "In die Tasche", longOffer),
        "/es/": designedPage(
          "es",
          "Bolsos Harbour",
          SPANISH,
          "Comprar",
          "Esta semana el envío es gratis en todos los pedidos a España y Portugal",
        ),
        // This button is too narrow in English already, which is no mistake of the translation.
        "/care/": designedPage(
          "en",
          "Leather care",
          ENGLISH,
          "Read our guide to leather care",
          "Free repairs",
        ),
        "/fr/care/": designedPage(
          "fr",
          "Entretien du cuir",
          FRENCH,
          "Lire notre guide d'entretien du cuir",
          "Réparations offertes",
        ),
      });

      expect(await startAudit(page, `https://${domain}`)).toBe(201);
      await waitForStatus(domain, "succeeded");

      const report = (await readAudit(domain))!.report!;
      expect(report.pagesCrawled).toBe(6);
      // One finding for each kind of mistake. On a phone, all three translations break.
      const pageUrl = (path: string) => `https://${domain}${path}`;
      const broken = report.findings.filter(({ where }) => where?.startsWith("Rendered layout"));
      expect(broken).toHaveLength(3);
      expect(broken).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            title: "Localized text is clipped",
            url: pageUrl("/fr/"),
            evidence: expect.stringContaining("Ajouter cet article au panier"),
          }),
          expect.objectContaining({
            title: "Localized layout overflows the viewport",
            url: pageUrl("/de/"),
          }),
          expect.objectContaining({
            title: "Localized page breaks on mobile",
            summary: expect.stringContaining("Affects 3 sampled pages."),
          }),
        ]),
      );
      const { evidence } = broken.find(({ title }) => title.endsWith("breaks on mobile"))!;
      for (const path of ["/fr/", "/de/", "/es/"]) {
        expect(evidence).toMatch(new RegExp(`${domain}${path}(,|$)`));
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.audit.unread > connect.audit.again
  it(
    "says so when a site can't be read, and never reads a private address",
    async () => {
      const page = await openAsVisitor();
      const loop = newWebsiteDomain();
      const slow = newWebsiteDomain();
      const picture = newWebsiteDomain();
      const inside = newWebsiteDomain();
      const guarded = newWebsiteDomain();
      const redirect = (location: string) => ({ status: 302, headers: { location } });
      await Promise.all([
        publishWebsite(loop, { "/": redirect("/again"), "/again": redirect("/") }),
        publishWebsite(slow, { "/": { ...html("en", "Slow", ENGLISH), delayMs: TOO_SLOW_MS } }),
        publishWebsite(picture, {
          "/": {
            headers: { "content-type": "image/png", "content-disposition": "attachment" },
            body: "not a page",
          },
        }),
        publishWebsite(inside, { "/": redirect("http://127.0.0.1/") }),
        publishWebsite(guarded, { "/": { status: 403, body: "Access denied" } }),
      ]);

      // Refused before anything is read or saved.
      const hidden = newWebsiteDomain();
      await setDnsRecords(hidden, { address: "10.0.0.5" });
      const missing = `${randomUUID()}.example.test`;
      for (const host of ["127.0.0.1", "169.254.169.254", "localhost", hidden, missing]) {
        expect([host, await startAudit(page, `http://${host}/`)]).toEqual([host, 400]);
        expect(await readAudit(host)).toBeUndefined();
      }
      await askForAudit(page, `https://${missing}`);
      await page.getByRole("alert").filter({ hasText: /\S/ }).first().waitFor(LOADED);

      for (const domain of [loop, slow, picture, inside, guarded]) {
        expect(await startAudit(page, `https://${domain}`)).toBe(201);
      }
      await Promise.all([
        ...[loop, slow, picture, inside].map((domain) => waitForStatus(domain, "failed")),
        waitForStatus(guarded, "blocked"),
      ]);
      for (const domain of [loop, slow, picture, inside, guarded]) {
        expect(await readAudit(domain)).toMatchObject({ score: null, report: null });
      }
      await page.goto(e2eUrl(reportPath(guarded)));
      await page.getByText(result.blockedTitle).waitFor(LOADED);
      await page.goto(e2eUrl(reportPath(loop)));
      await page.getByText(result.failedTitle).waitFor(LOADED);

      // Once the site is mended, it can be tried again on the same day.
      await publishWebsite(loop, { "/": html("en", "Harbour Bags", ENGLISH) });
      await page.getByRole("button", { name: result.retry }).click();
      await page.getByText(result.fixFirstHeading).first().waitFor({ timeout: 120_000 });
      expect(await readAudit(loop)).toMatchObject({ status: "succeeded", attemptNumber: 2 });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.audit.again
  it(
    "marks a report made with an older method, and replaces it after a day",
    async () => {
      const page = await openAsVisitor();
      const domain = await publishShopWithMistakes();
      expect(await startAudit(page, `https://${domain}`)).toBe(201);
      await waitForStatus(domain, "succeeded");
      const audit = (await readAudit(domain))!;
      await page.goto(e2eUrl(reportPath(domain)));
      await page.getByText(result.fixFirstHeading).first().waitFor(LOADED);
      expect(await page.getByText(result.scoreLegacyMethodology).count()).toBe(0);

      const twoDaysAgo = new Date(Date.now() - 2 * LOCALISATION_AUDIT_RERUN_MS);
      await db
        .update(localisationAudits)
        .set({
          teaser: { ...audit.teaser!, methodologyVersion: 1 },
          report: { ...audit.report!, methodologyVersion: 1 },
          completedAt: twoDaysAgo,
          lastAttemptAt: twoDaysAgo,
        })
        .where(eq(localisationAudits.id, audit.id));
      await page.reload();
      await page.getByText(result.scoreLegacyMethodology).waitFor(LOADED);

      // The site has lost its French page since then.
      await publishWebsite(domain, {
        "/": html("en", "Harbour Bags", ENGLISH),
        "/de/": html("de", "Harbour Taschen", GERMAN),
      });
      await page.getByRole("button", { name: result.rerun }).first().click();
      await expect
        .poll(async () => (await readAudit(domain))?.report?.methodologyVersion, AUDITED)
        .toBeGreaterThan(1);
      const again = (await readAudit(domain))!;
      expect(again).toMatchObject({ id: audit.id, status: "succeeded", attemptNumber: 2 });
      expect(again.report!.findings.map(({ title }) => title)).not.toContain(
        "URL locale and html lang disagree",
      );
      await page.getByText(result.scoreLegacyMethodology).waitFor({ state: "hidden" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.audit.deep > connect.audit.deep.changes > connect.audit.deep.refused
  it(
    "checks every page of a claimed domain, and shows what changed since the last time",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      await enableWorkspaceFlag(admin, "workspace-domains");
      const { organizationId } = await provisionNativeProjectFixture(admin, "Deep audit E2E");
      const domain = await publishShopWithMistakes();
      const linked = await seedLinkedDomain({ organizationId, domain, marketIds: ["france-fr"] });
      const readRuns = () =>
        db
          .select()
          .from(localisationDeepAudits)
          .where(eq(localisationDeepAudits.linkedDomainId, linked.id))
          .orderBy(asc(localisationDeepAudits.createdAt));
      const runAudit = page.getByRole("button", { name: uiText(deepMessages.runAudit) });

      await openDomainPage(page, admin, linked.id, "audit");
      await page.getByText(uiText(deepMessages.emptyTitle)).waitFor(LOADED);
      await runAudit.click();
      await page.getByText(uiText(deepMessages.diffFirstRun)).waitFor({ timeout: 120_000 });
      const [first] = await readRuns();
      expect(first).toMatchObject({ status: "succeeded", pagesRendered: 3 });
      const untranslated = page.getByText("Locale URL still reads as English", { exact: true });
      await untranslated.first().waitFor(LOADED);

      // The French page is translated now, and nothing else changed.
      await publishWebsite(domain, {
        "/": html("en", "Harbour Bags", ENGLISH),
        "/fr/": html("fr", "Sacs Harbour", FRENCH),
        "/de/": html("en", "Harbour Taschen", GERMAN),
      });
      await runAudit.click();
      await expect.poll(async () => (await readRuns()).at(-1)?.status, AUDITED).toBe("succeeded");
      const second = (await readRuns()).at(-1)!;
      expect(second.id).not.toBe(first!.id);
      expect(second.summary!.diff!.fixed).toBeGreaterThan(0);
      expect(second.summary!.diff!.unchanged).toBeGreaterThan(0);
      await page
        .getByText(uiText(deepMessages.diffSummary, second.summary!.diff!))
        .first()
        .waitFor(LOADED);
      await page.getByRole("tab", { name: uiText(deepMessages.diffFixed) }).click();
      await untranslated.first().waitFor(LOADED);

      // A site that turns the audit away gets no score, and the last report stays.
      await publishWebsite(domain, { "/": { status: 403, body: "Access denied" } });
      await runAudit.click();
      await page.getByText(uiText(deepMessages.failedTitle)).waitFor({ timeout: 120_000 });
      expect((await readRuns()).at(-1)).toMatchObject({ status: "failed", score: null });
      await page.getByText(uiText(deepMessages.viewingRun)).waitFor(LOADED);
    },
    TEST_TIMEOUT_MS,
  );
});
