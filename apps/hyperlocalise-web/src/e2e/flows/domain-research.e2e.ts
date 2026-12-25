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
 * Search research for a linked domain. docker/dataforseo-mock-e2e/server.mjs plays the service that
 * sells the search data, and docker/google-drive-mock-e2e/server.mjs plays Search Console.
 */
import { randomBytes } from "node:crypto";

import { asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { keywordScreenMessages as keywordMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/domains/_components/domain-keyword-screen.messages";
import { domainKeywordsViewMessages as ideaMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/domains/_components/domain-keywords-view.messages";
import { domainOverviewViewMessages as overviewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/domains/_components/domain-overview-view.messages";
import { domainRanksViewMessages as rankMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/domains/_components/domain-ranks-view.messages";
import { domainResearchSharedMessages as sharedMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/domains/_components/domain-research-shared.messages";
import { domainSearchConsoleViewMessages as consoleMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/domains/_components/domain-search-console-view.messages";
import { db, schema } from "@/lib/database/client";
import { getResearchMarket } from "@/lib/domains/research-prototype";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { waitForDone } from "../helpers/done-mark";
import { openSecondBrowser, shareProjectWithPerson } from "../helpers/access-fixture";
import {
  openDomainPage,
  searchDataRequests,
  seedLinkedDomain,
  setSearchRankings,
  type SearchRanking,
} from "../helpers/domain-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { openMembersPage, orgRequest } from "../helpers/members";
import {
  connectSearchConsole,
  setGoogleMode,
  setSearchConsoleSites,
  type SearchConsoleRow,
} from "../helpers/search-console-fixture";
import { uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT_MS = 300_000;
const market = (id: string) => getResearchMarket(id)!;
const LOADED = { state: "visible", timeout: 30_000 } as const;
const SOON = { timeout: 30_000 };
const FRANCE = market("france-fr");
/** Another country with the language of France. */
const CANADA = market("canada-fr");
const SPAIN = market("spain-es");
/** What one request to go-svc may check. */
const RANK_BATCH = 20;

const { domainResearchKeywords, domainResearchTrackedKeywords, domainResearchRankSnapshots } =
  schema;

/** A phrase that no other test looks up: answers are kept for days. */
const phrase = (words: string) => `${words} ${randomBytes(4).toString("hex")}`;

const ranking = (keyword: string, rank: number, path = "/"): SearchRanking => ({
  keyword,
  rank,
  volume: 1200,
  traffic: 300,
  path,
});

/** An admin with a verified domain that researches France, Canada and Spain. */
async function signInWithDomain() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  await enableWorkspaceFlag(admin, "workspace-domains");
  const project = await provisionNativeProjectFixture(admin, "Research E2E");
  const linked = await seedLinkedDomain({
    organizationId: project.organizationId,
    marketIds: [FRANCE.id, CANADA.id, SPAIN.id],
    projectId: project.projectId,
  });
  return { page, admin, project, ...linked };
}

async function searchKeywords(page: Page, seed: string) {
  await page.getByLabel(uiText(keywordMessages.query), { exact: true }).fill(seed);
  await page.getByRole("button", { name: uiText(keywordMessages.search), exact: true }).click();
}

const selectKeyword = (page: Page, keyword: string) =>
  page.getByRole("checkbox", {
    name: uiText(ideaMessages.selectKeyword, { keyword }),
    exact: true,
  });

function readSavedKeywords(linkedDomainId: string) {
  return db
    .select()
    .from(domainResearchKeywords)
    .where(eq(domainResearchKeywords.linkedDomainId, linkedDomainId))
    .orderBy(asc(domainResearchKeywords.createdAt), asc(domainResearchKeywords.keyword));
}

function readTrackedKeywords(linkedDomainId: string) {
  return db
    .select()
    .from(domainResearchTrackedKeywords)
    .where(eq(domainResearchTrackedKeywords.linkedDomainId, linkedDomainId))
    .orderBy(asc(domainResearchTrackedKeywords.keyword));
}

/** The cells of a table's row, by the row's heading. */
function rowCells(page: Page, table: string, heading: string) {
  return page
    .getByRole("table", { name: table })
    .getByRole("row")
    .filter({ has: page.getByRole("rowheader", { name: heading, exact: true }) })
    .getByRole("cell");
}

async function addTrackedKeywords(page: Page, keywords: string[]) {
  await page
    .getByRole("button", { name: uiText(rankMessages.addCta) })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: uiText(rankMessages.addTitle) });
  await dialog.getByLabel(uiText(rankMessages.addLabel)).fill(keywords.join("\n"));
  await dialog.getByRole("button", { name: uiText(rankMessages.addSubmit) }).click();
  await dialog.waitFor({ state: "hidden", timeout: 60_000 });
}

describe("search research", () => {
  useE2eBrowser();

  // @journey connect.seo.keywords > connect.seo.overview
  it(
    "captures today's numbers, saves keyword ideas for one market, and says so when there are none",
    async () => {
      const { page, admin, id, domain } = await signInWithDomain();
      const shoes = phrase("chaussures");
      await setSearchRankings(domain, FRANCE.locationCode, [
        ranking(shoes, 3, "/fr/chaussures"),
        { ...ranking(`${shoes} rouges`, 14, "/fr/chaussures"), traffic: 50 },
      ]);

      // Nobody has looked yet, so there are no numbers, and no zeros in their place.
      await openDomainPage(page, admin, id, "overview", FRANCE.id);
      await page.getByText(uiText(overviewMessages.noSnapshot)).waitFor(LOADED);
      await page.getByRole("button", { name: uiText(overviewMessages.refresh) }).click();
      await expect
        .poll(
          () => rowCells(page, uiText(overviewMessages.keywordsTab), shoes).allInnerTexts(),
          SOON,
        )
        .toEqual(["3", "1,200", "300"]);
      await page.reload();
      await rowCells(page, uiText(overviewMessages.keywordsTab), shoes).first().waitFor(LOADED);
      await page.getByRole("tab", { name: uiText(overviewMessages.pagesTab) }).click();
      await expect
        .poll(() =>
          page
            .getByRole("table", { name: uiText(overviewMessages.pagesTab) })
            .getByRole("row")
            .filter({ hasText: "/fr/chaussures" })
            .getByRole("cell")
            .allInnerTexts(),
        )
        .toEqual(["2", "350"]);

      const seed = phrase("bottes");
      const kept = [seed, `best ${seed}`];
      await openDomainPage(page, admin, id, "keywords", FRANCE.id);
      await searchKeywords(page, seed);
      await selectKeyword(page, `${seed} price`).waitFor(LOADED);
      for (const keyword of kept) {
        await selectKeyword(page, keyword).check();
      }
      await page.getByRole("button", { name: uiText(ideaMessages.save), exact: true }).click();
      await waitForDone(page, ideaMessages.savedCount, { count: kept.length });
      await page.reload();
      await selectKeyword(page, kept[1]!).waitFor(LOADED);
      expect(await selectKeyword(page, `${seed} price`).count()).toBe(0);

      // Canada shares the language, not the keywords.
      await openDomainPage(page, admin, id, "keywords", CANADA.id);
      await waitForSettledPage(page);
      expect(await selectKeyword(page, seed).count()).toBe(0);
      await searchKeywords(page, seed);
      await selectKeyword(page, seed).check();
      await page.getByRole("button", { name: uiText(ideaMessages.save), exact: true }).click();
      await waitForDone(page, ideaMessages.savedCount, { count: 1 });
      const saved = await readSavedKeywords(id);
      expect(
        saved.map(({ keyword, marketId, volume, kd }) => [keyword, marketId, volume, kd]),
      ).toEqual([
        [`best ${seed}`, FRANCE.id, 4900, 31],
        [seed, FRANCE.id, 5000, 30],
        [seed, CANADA.id, 5000, 30],
      ]);

      // The service is busy, broken, or knows nothing. Nothing is made up.
      for (const [word, message] of [
        ["MOCK_SEO_BUSY", "Rate limit"],
        ["MOCK_SEO_FAIL", "Internal Error"],
      ]) {
        await searchKeywords(page, phrase(word!));
        await page.getByText(message!).first().waitFor(LOADED);
      }
      await searchKeywords(page, phrase("MOCK_SEO_EMPTY"));
      await page.getByText(uiText(ideaMessages.emptyDescription)).waitFor(LOADED);
      expect(await readSavedKeywords(id)).toHaveLength(3);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.seo.ranks
  it(
    "follows more keywords than one request takes, and shows how their rankings change",
    async () => {
      const { page, admin, id, domain } = await signInWithDomain();
      const seed = phrase("sac");
      const typed = Array.from({ length: RANK_BATCH + 3 }, (_, index) => `${seed} ${index + 101}`);
      const [climber, faller, lost, absent] = typed as [string, string, string, string];
      const table = uiText(rankMessages.ranksTable);
      const cells = (keyword: string) => rowCells(page, table, keyword).allInnerTexts();
      await setSearchRankings(domain, FRANCE.locationCode, [
        ranking(climber, 8, "/fr/sacs"),
        ranking(faller, 2),
        ranking(lost, 5),
      ]);

      await openDomainPage(page, admin, id, "ranks", FRANCE.id);
      await page.getByText(uiText(rankMessages.emptyTitle)).waitFor(LOADED);
      await addTrackedKeywords(page, typed);
      const none = uiText(rankMessages.unranked);
      await expect
        .poll(() => cells(climber), SOON)
        .toEqual(
          // Nobody asked for the searches a month of a keyword that was typed in.
          ["8", "0", `https://${domain}/fr/sacs`, none, uiText(rankMessages.deviceDesktop)],
        );
      expect((await cells(absent)).slice(0, 2)).toEqual([none, "0"]);
      expect(await page.getByRole("table", { name: table }).getByRole("rowheader").count()).toBe(
        typed.length,
      );

      // One idea from the research is followed too, with its searches a month.
      await openDomainPage(page, admin, id, "keywords", FRANCE.id);
      await searchKeywords(page, seed);
      await selectKeyword(page, `best ${seed}`).check();
      await page.getByRole("button", { name: uiText(ideaMessages.sendToRanks) }).click();
      await waitForDone(page, ideaMessages.sentToRanksCount, { count: 1 });
      // The same keyword in Canada is another one.
      await setSearchRankings(domain, CANADA.locationCode, [ranking(climber, 1)]);
      await openDomainPage(page, admin, id, "ranks", CANADA.id);
      await addTrackedKeywords(page, [climber]);
      await expect.poll(async () => (await cells(climber))[0], SOON).toBe("1");

      await setSearchRankings(domain, FRANCE.locationCode, [
        ranking(climber, 3, "/fr/sacs"),
        ranking(faller, 6),
        ranking(absent, 9),
      ]);
      await openDomainPage(page, admin, id, "ranks", FRANCE.id);
      expect((await cells(`best ${seed}`)).slice(3, 4)).toEqual(["4,900"]);
      await page.getByRole("button", { name: uiText(rankMessages.refreshCta) }).click();
      await page
        .locator("[data-ui-sdk-announcer]")
        .getByText(uiText(doneMarkMessages.updated), { exact: true })
        .waitFor({ state: "attached", timeout: 60_000 });
      await expect.poll(async () => (await cells(climber)).slice(0, 2), SOON).toEqual(["3", "+5"]);
      expect((await cells(faller)).slice(0, 2)).toEqual(["6", "-4"]);
      expect((await cells(lost)).slice(0, 2)).toEqual([none, "0"]);
      expect((await cells(absent)).slice(0, 1)).toEqual(["9"]);

      const tracked = await readTrackedKeywords(id);
      expect(tracked).toHaveLength(typed.length + 2);
      const climbers = tracked.filter(({ keyword }) => keyword === climber);
      expect(
        climbers.map(({ marketId, position, previousPosition }) => [
          marketId,
          position,
          previousPosition,
        ]),
      ).toEqual(
        expect.arrayContaining([
          [FRANCE.id, 3, 8],
          [CANADA.id, 1, 1],
        ]),
      );
      const inFrance = climbers.find(({ marketId }) => marketId === FRANCE.id)!;
      const snapshots = await db
        .select({ position: domainResearchRankSnapshots.position })
        .from(domainResearchRankSnapshots)
        .where(eq(domainResearchRankSnapshots.trackedKeywordId, inFrance.id));
      expect(snapshots.map(({ position }) => position).toSorted()).toEqual([3, 8]);

      // When the service is busy, the last rankings stay.
      const { id: _id, ...sameMarket } = inFrance;
      await db
        .insert(domainResearchTrackedKeywords)
        .values({ ...sameMarket, keyword: phrase("MOCK_SEO_BUSY") });
      await page.getByRole("button", { name: uiText(rankMessages.refreshCta) }).click();
      await page.getByText("Rate limit").first().waitFor({ timeout: 60_000 });
      const after = await readTrackedKeywords(id);
      expect(after.find((row) => row.id === inFrance.id)).toMatchObject({
        position: 3,
        previousPosition: 8,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.seo.keywords
  it(
    "is only for a verified domain, for people who may see its project, and for managers to change",
    async () => {
      const { page, admin, project, id } = await signInWithDomain();
      const pending = await seedLinkedDomain({
        organizationId: project.organizationId,
        marketIds: [FRANCE.id],
        status: "pending_verification",
      });
      const seed = phrase("montre");
      const expand = (authorization: string, slug: string, linkedDomainId: string) =>
        orgRequest(
          authorization,
          slug,
          "POST",
          `/domains/linked-domains/${linkedDomainId}/research/keywords/expand`,
          { seedKeyword: seed, marketId: FRANCE.id },
        );

      await openDomainPage(page, admin, pending.id, "keywords", FRANCE.id);
      await page.getByText(uiText(sharedMessages.pendingTitle)).waitFor(LOADED);
      expect(await page.getByLabel(uiText(keywordMessages.query)).count()).toBe(0);
      const asAdmin = await openMembersPage(page, admin);
      const refused = await expand(asAdmin, admin.organizationSlug, pending.id);
      expect(refused).toMatchObject({
        status: 400,
        body: { error: "linked_domain_not_verified" },
      });

      const other = await openSecondBrowser(page);
      try {
        // A translator reads the research once the project is shared with them, and starts none.
        const translator = await provisionWorkspaceMember(admin, "translator");
        await loginAsIdentity(other.page, translator);
        const keywordsPage = e2eUrl(
          organizationPath(admin.organizationSlug, `/domains/${id}/keywords`),
        );
        await other.page.goto(keywordsPage);
        await other.page.getByText(uiText(sharedMessages.missingTitle)).waitFor(LOADED);
        await shareProjectWithPerson(asAdmin, admin.organizationSlug, {
          projectId: project.projectId,
          workosUserId: translator.workosUserId,
          locales: ["fr-FR"],
        });
        const [request] = await Promise.all([
          other.page.waitForRequest((sent) =>
            sent.url().endsWith(`/domains/linked-domains/${id}/research`),
          ),
          openDomainPage(other.page, translator, id, "keywords", FRANCE.id),
        ]);
        await other.page.getByLabel(uiText(keywordMessages.query)).waitFor(LOADED);
        const asTranslator = (await request.headerValue("authorization"))!;
        expect((await expand(asTranslator, admin.organizationSlug, id)).status).toBe(403);

        // Someone from another workspace doesn't learn that the domain is there.
        await other.page.context().clearCookies();
        const stranger = await loginAsAdmin(other.page);
        await enableWorkspaceFlag(stranger, "workspace-domains");
        const asStranger = await openMembersPage(other.page, stranger);
        expect((await expand(asStranger, stranger.organizationSlug, id)).status).toBe(404);
        expect((await expand(asStranger, admin.organizationSlug, id)).status).toBe(403);
        await other.page.goto(
          e2eUrl(organizationPath(stranger.organizationSlug, `/domains/${id}/keywords`)),
        );
        await other.page.getByText(uiText(sharedMessages.missingTitle)).waitFor(LOADED);
      } finally {
        await other.close();
      }
      // Nothing was asked of the service, which costs money.
      expect(await searchDataRequests(seed)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("Search Console", () => {
  useE2eBrowser();

  // @journey connect.seo.console
  it(
    "shows what people searched in the locale's country, and what to do when it can't",
    async () => {
      const { page, admin, id, domain } = await signInWithDomain();
      const queries = uiText(consoleMessages.queriesTab);
      const searched = (query: string, fields: Partial<SearchConsoleRow>): SearchConsoleRow => ({
        daysAgo: 5,
        query,
        page: `https://${domain}/`,
        country: "fra",
        clicks: 10,
        impressions: 200,
        position: 4,
        ...fields,
      });
      const site = {
        siteUrl: `sc-domain:${domain}`,
        rows: [
          searched("chaussures", { clicks: 30, impressions: 400, position: 2 }),
          searched("chaussures", { daysAgo: 6 }),
          searched("bottes", { daysAgo: 20, page: `https://${domain}/bottes` }),
          searched("sandales", { daysAgo: 60 }),
          searched("zapatos", { country: "esp", clicks: 7, impressions: 70 }),
        ],
        pages: { [`https://${domain}/bottes`]: "Submitted and indexed" },
      };

      await openDomainPage(page, admin, id, "search-console", FRANCE.id);
      await page.getByText(uiText(consoleMessages.connectTitle), { exact: true }).waitFor(LOADED);

      // The account has another site only.
      const account = `search-console-${domain}`;
      await connectSearchConsole(admin, account, [{ siteUrl: "https://other.example/" }]);
      await openDomainPage(page, admin, id, "search-console", FRANCE.id);
      await page.getByText(uiText(consoleMessages.noPropertyTitle)).waitFor(LOADED);

      await setSearchConsoleSites(account, [site]);
      await page.reload();
      const cells = (query: string) => rowCells(page, queries, query).allInnerTexts();
      const listed = () =>
        page.getByRole("table", { name: queries }).getByRole("rowheader").allInnerTexts();
      // 40 clicks of 600 views, at positions 2 and 4.
      await expect.poll(() => cells("chaussures"), SOON).toEqual(["40", "600", "6.67%", "2.7"]);
      expect(await listed()).toEqual(["chaussures", "bottes"]);

      const chooseRange = async (range: typeof consoleMessages.last7Days) => {
        await page.getByRole("combobox", { name: uiText(consoleMessages.dateRangeLabel) }).click();
        await page.getByRole("option", { name: uiText(range), exact: true }).click();
      };
      await chooseRange(consoleMessages.last7Days);
      await expect.poll(listed, SOON).toEqual(["chaussures"]);
      await chooseRange(consoleMessages.last3Months);
      await expect.poll(listed, SOON).toEqual(["chaussures", "bottes", "sandales"]);

      await page.getByLabel(uiText(consoleMessages.inspectLabel)).fill(`https://${domain}/bottes`);
      await page.getByRole("button", { name: uiText(consoleMessages.inspectCta) }).click();
      await page.getByText("Submitted and indexed").waitFor(LOADED);

      await openDomainPage(page, admin, id, "search-console", SPAIN.id);
      await expect.poll(() => cells("zapatos"), SOON).toEqual(["7", "70", "10%", "4"]);
      expect(await listed()).toEqual(["zapatos"]);

      // Google is down, and then the person takes the access away there.
      await setGoogleMode(account, "fail");
      await page.reload();
      await page.getByText(uiText(consoleMessages.loadError)).waitFor({ timeout: 60_000 });
      expect(await page.getByRole("table", { name: queries }).count()).toBe(0);
      await setGoogleMode(account, "revoked");
      await page.reload();
      await page
        .getByText(uiText(consoleMessages.needsReauthTitle), { exact: true })
        .waitFor({ timeout: 60_000 });
    },
    TEST_TIMEOUT_MS,
  );
});
