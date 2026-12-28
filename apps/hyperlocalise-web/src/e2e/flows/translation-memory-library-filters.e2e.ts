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

// HL-1625: the translation memory library shows the memories of the workspace and of a TMS in one
// table, with totals, a search by name, language or project, and filters that combine. go-svc finds
// and counts what Hyperlocalise stores; the memories of a connected Crowdin come from the Crowdin mock.
import { randomInt, randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { memoryLibraryFiltersMessages as filterMessages } from "@/packages/memories/browsing-memories/filtering-memories/memory-library-filters.messages";
import { memoryLibraryTotalsMessages as totalsMessages } from "@/packages/memories/browsing-memories/totalling-memories/memory-library-totals.messages";
import { translationMemoriesPageViewMessages as pageMessages } from "@/packages/memories/browsing-memories/translation-memories-page-view.messages";
import { groupedTableMessages } from "@/components/ui/grouped-table.messages";
import { nothingFoundTitles } from "@/components/ui/nothing-found.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import { workspaceListHeaderMessages } from "@/components/workspace-list-header.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import {
  dismissUpdateAnnouncer,
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  readCrowdinRequests,
  seedCrowdinConnection,
  setCrowdinMode,
  type CrowdinMockMemory,
} from "../helpers/crowdin-glossary-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { toggleFilter } from "../helpers/filter-menu";
import { attachMemory, localIds, seedMemory } from "../helpers/library-fixture";
import { SAVED, seedRoleMemory } from "../helpers/memory-role-fixture";
import { seedEntries } from "../helpers/translation-memory-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

/**
 * A new admin's workspace with two memories of its own. Product UI is in French, and the website uses
 * it. Support is in German with a draft, and both the website and the help center use it.
 */
async function provisionLibrary(page: Page) {
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const { organizationId, userId } = await localIds(identity);
  const suffix = randomUUID().slice(0, 8);
  const product = await seedMemory(organizationId, `Product UI ${suffix}`);
  const support = await seedMemory(organizationId, `Support ${suffix}`);
  await seedEntries(product.id, [
    { sourceText: "Save changes", targetText: "Enregistrer" },
    { sourceText: "Close", targetText: "Fermer" },
  ]);
  await seedEntries(support.id, [
    {
      sourceText: "Close",
      targetText: "Zu",
      targetLocale: "de-DE",
      reviewStatus: "pending",
    },
  ]);
  const website = await provisionNativeProjectFixture(identity, "Website");
  const helpCenter = await provisionNativeProjectFixture(identity, "Help center");
  await attachMemory(website, product.id);
  await attachMemory(website, support.id);
  await attachMemory(helpCenter, support.id);
  return {
    identity,
    slug: identity.organizationSlug,
    organizationId,
    userId,
    suffix,
    product,
    support,
    website,
    helpCenter,
  };
}

/** A memory that was synced from Crowdin, in Spanish, with 500 units. */
async function seedSyncedMemory(organizationId: string, name: string) {
  const memory = await seedRoleMemory(organizationId, { name, source: "external_tms" });
  await db
    .update(schema.memories)
    .set({ localeCoverage: ["en-US", "es-ES"], segmentCount: 500, syncState: "synced" })
    .where(eq(schema.memories.id, memory.id));
  return memory;
}

async function openLibrary(page: Page, slug: string) {
  await openPage(
    page,
    organizationPath(slug, "/translation-memories"),
    "page-translation-memories",
  );
  await dismissUpdateAnnouncer(page, 1_000);
}

function library(page: Page) {
  return page.getByTestId("page-translation-memories");
}

function searchBox(page: Page) {
  return library(page).getByRole("searchbox", {
    name: uiText(workspaceListHeaderMessages.search),
  });
}

/** Waits until the table has exactly these of the test's memories. */
async function expectListed(page: Page, all: readonly { name: string }[], names: string[]) {
  await vi.waitFor(async () => {
    const listed: string[] = [];
    for (const { name } of all) {
      const row = library(page).getByRole("row").getByText(name, { exact: true });
      if ((await row.count()) > 0) listed.push(name);
    }
    expect(listed).toEqual(names);
  }, SAVED);
}

/** The button that shows one source, with how many memories match there. */
async function expectSourceCounts(
  page: Page,
  counts: { all: number; native: number; tms: number },
) {
  for (const [message, count] of [
    [pageMessages.sourceAll, counts.all],
    [pageMessages.sourceNative, counts.native],
    [pageMessages.sourceExternalTms, counts.tms],
  ] as const) {
    await library(page)
      .getByRole("button", { name: `${uiText(message)} (${count})`, exact: true })
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  }
}

async function expectText(page: Page, text: string) {
  await library(page)
    .getByText(text, { exact: true })
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

function clearFilters(page: Page) {
  return (
    library(page)
      .getByRole("button", { name: uiText(viewToolbarMessages.clearFilters), exact: true })
      // The one in the row of active filters clears the search too. An empty list has its own.
      .first()
      .click()
  );
}

describe("the totals and filters of the translation memory library", () => {
  useE2eBrowser();

  // @journey tm.library.find
  it(
    "HL-1625: sums up the library, and finds memories by language, project and combined filters",
    async () => {
      const page = getE2ePage();
      const { slug, organizationId, suffix, product, support, website, helpCenter } =
        await provisionLibrary(page);
      const synced = await seedSyncedMemory(organizationId, `Marketing ${suffix}`);
      const all = [product, support, synced];

      await openLibrary(page, slug);
      await expectListed(page, all, [product.name, support.name, synced.name]);
      await expectSourceCounts(page, { all: 3, native: 2, tms: 1 });
      await expectText(page, uiText(totalsMessages.memoriesBySource, { native: 2, external: 1 }));
      // Two French units, a German one, and the 500 that Crowdin reports.
      await expectText(page, "503");
      // The website counts once for its two memories. The third project is the one in Crowdin.
      const projects = library(page)
        .locator('[data-slot="stat"]')
        .filter({ hasText: uiText(totalsMessages.projects) });
      await projects.getByText("3", { exact: true }).waitFor({ state: "visible" });

      // The name of a language, its code, and the name of a project.
      for (const [search, names] of [
        ["German", [support.name]],
        ["fr-FR", [product.name]],
        ["es", [synced.name]],
        [helpCenter.projectName, [support.name]],
        [`marketing ${suffix}`, [synced.name]],
      ] as const) {
        await searchBox(page).fill(search);
        await expectListed(page, all, [...names]);
        await expectText(page, uiText(filterMessages.matchCount, { count: 1 }));
      }
      await searchBox(page).fill("");
      await expectListed(page, all, [product.name, support.name, synced.name]);

      // Each filter narrows what the others left.
      await toggleFilter(page, uiText(filterMessages.projectLabel), website.projectName);
      await expectListed(page, all, [product.name, support.name]);
      await toggleFilter(
        page,
        uiText(filterMessages.accessLabel),
        uiText(filterMessages.accessEdit),
      );
      await toggleFilter(
        page,
        uiText(filterMessages.draftsLabel),
        uiText(filterMessages.draftsToReview),
      );
      await expectListed(page, all, [support.name]);
      await expectSourceCounts(page, { all: 1, native: 1, tms: 0 });
      // The totals stay those of the whole library.
      await expectText(page, uiText(totalsMessages.memoriesBySource, { native: 2, external: 1 }));

      // A draft in French does not exist, so the page says that nothing matches, and goes back.
      await searchBox(page).fill("fr-FR");
      await expectText(page, uiText(nothingFoundTitles.memories, { query: "fr-FR" }));
      await clearFilters(page);
      await expectListed(page, all, [product.name, support.name, synced.name]);
      expect(await searchBox(page).inputValue()).toBe("");

      await toggleFilter(
        page,
        uiText(filterMessages.accessLabel),
        uiText(filterMessages.accessView),
      );
      await toggleFilter(page, uiText(pageMessages.syncLabel), uiText(pageMessages.syncSynced));
      await expectListed(page, all, [synced.name]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.library.provider > tm.library.provider.down
  it(
    "HL-1625: lists a connected Crowdin's memories beside the workspace's, also when it fails",
    async () => {
      const page = getE2ePage();
      const { slug, organizationId, userId, suffix, product, support } =
        await provisionLibrary(page);
      const id = randomInt(100_000, 900_000);
      const shop: CrowdinMockMemory = {
        id,
        name: `Storefront ${suffix}`,
        languageId: "en",
        languageIds: ["en", "it"],
        segments: [{ id: id * 10, texts: { en: "Your parcel", it: "Il tuo pacco" } }],
      };
      const { token } = await seedCrowdinConnection({
        organizationId,
        userIds: [userId],
        data: { projects: [], glossaries: [], memories: [shop] },
      });
      const all = [product, support, shop];

      await openLibrary(page, slug);
      await expectListed(page, all, [product.name, support.name, shop.name]);
      await expectSourceCounts(page, { all: 3, native: 2, tms: 1 });
      await expectText(page, uiText(totalsMessages.memoriesBySource, { native: 2, external: 1 }));
      // Crowdin does not say which projects use its memories, and the total says so.
      await expectText(
        page,
        uiText(totalsMessages.projectsWithoutProvider, { provider: "Crowdin" }),
      );
      await searchBox(page).fill("Italian");
      await expectListed(page, all, [shop.name]);
      await searchBox(page).fill("");

      // While Crowdin fails, the workspace's memories stay, and nothing claims to count Crowdin's.
      await setCrowdinMode(token, "fail");
      await openLibrary(page, slug);
      const retry = library(page).getByRole("button", {
        name: uiText(groupedTableMessages.retry),
        exact: true,
      });
      await retry.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await expectListed(page, all, [product.name, support.name]);
      await expectText(page, uiText(totalsMessages.workspaceMemoriesOnly, { provider: "Crowdin" }));

      await setCrowdinMode(token, "normal");
      await retry.click();
      await expectListed(page, all, [product.name, support.name, shop.name]);

      // Looking at the library copies nothing and changes nothing in Crowdin.
      expect(
        await db.$count(schema.memories, eq(schema.memories.organizationId, organizationId)),
      ).toBe(2);
      const requests = await readCrowdinRequests(token);
      expect(requests.filter(({ method }) => method !== "GET")).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.library.failed
  it(
    "HL-1625: says that the library did not load instead of showing it empty, and loads it again",
    async () => {
      const page = getE2ePage();
      const { slug, suffix, product, support } = await provisionLibrary(page);
      const message = `The library is down ${suffix}`;
      let down = true;
      const isList = (url: URL) => url.pathname.endsWith(`/orgs/${slug}/translation-memories`);
      await page.route(isList, async (route) => {
        const request = route.request();
        if (!down || request.method() !== "GET") {
          await route.fallback();
          return;
        }
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          headers: {
            "access-control-allow-origin": (await request.headerValue("origin")) ?? "*",
          },
          body: JSON.stringify({ error: "internal_error", message }),
        });
      });
      try {
        await openLibrary(page, slug);
        // The page tries a few times by itself before it says so.
        await expectText(page, message);
        await expectListed(page, [product, support], []);
        expect(
          await library(page)
            .getByText(uiText(pageMessages.firstRunTitle), { exact: true })
            .count(),
        ).toBe(0);

        down = false;
        await library(page)
          .getByRole("button", { name: uiText(groupedTableMessages.retry), exact: true })
          .click();
        await expectListed(page, [product, support], [product.name, support.name]);
      } finally {
        await page.unroute(isList);
      }
    },
    TEST_TIMEOUT_MS,
  );
});
