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
 * HL-2103: looking back at over-the-air releases. The History view lists who published what and
 * when, a release opens next to the one before it, and the Activity tab lists everything that
 * happened to a project's distributions.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { fullName, uniqueName, waitForActivityEvents } from "../helpers/activity-log-fixture";
import { seedTranslations, signInMember } from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { openMembersPage, removeMember } from "../helpers/members";
import {
  changeTranslation,
  createBucket,
  createDistribution,
  createLiveDistribution,
  distributionRequest,
  evenVariants,
  openReleases,
  provisionReleasesFixture,
  publishDistribution,
  readLiveStrings,
  RELEASE_TIMEOUT_MS,
  seedDestination,
  seedExperiment,
  signInWithHyperlab,
  type ReleasesFixture,
} from "../helpers/releases-fixture";
import { uiText } from "../helpers/ui-text";
import { distributionsMessages as tabMessages } from "@/packages/releases/browsing-distributions/distributions.messages";
import { listPaginationMessages } from "@/packages/workspace/paging-lists/list-pagination.messages";
import { releaseHistoryMessages as messages } from "@/packages/releases/comparing-releases/release-history.messages";
import { releasesActivityMessages } from "@/packages/releases/tracking-activity/releases-activity.messages";

const TEST_TIMEOUT = 180_000;
const DAY_MS = 86_400_000;
const HISTORY_PAGE_SIZE = 20;
const ACTIVITY_PAGE_SIZE = 25;
const LIVE = uiText(messages.live);
const LISTED = { timeout: RELEASE_TIMEOUT_MS, interval: 250 };

async function switchTo(page: Page, identity: EmulatorIdentity) {
  await page.context().clearCookies();
  await loginAsIdentity(page, identity);
}

/** The history's rows below its header, as text: release, status, person, changes, locales. */
function readHistory(page: Page) {
  return page
    .getByRole("region", { name: uiText(messages.historyTitle) })
    .getByRole("row")
    .filter({ hasNot: page.getByRole("columnheader") })
    .evaluateAll((rows) =>
      rows.map((row) =>
        [...row.children].slice(0, 5).map((cell) => {
          // Without the label that a phone shows beside the value.
          const value = cell.querySelector("[data-slot=table-cell-value]") ?? cell;
          return value.textContent.trim();
        }),
      ),
    );
}

/** Waits until the history lists exactly these releases, in this order. */
async function expectHistory(page: Page, sequences: readonly number[], live?: number) {
  await vi.waitFor(async () => {
    const rows = await readHistory(page);
    expect(rows.map(([release]) => release)).toEqual(
      sequences.map((sequence) => uiText(messages.releaseName, { sequence })),
    );
    expect(rows.flatMap(([, status], index) => (status!.endsWith(LIVE) ? [index] : []))).toEqual(
      live === undefined ? [] : [sequences.indexOf(live)],
    );
  }, LISTED);
}

/** Opens a release from the open history and returns its comparison. */
async function viewChanges(page: Page, sequence: number) {
  await page
    .getByRole("button", { name: uiText(messages.viewChangesLabel, { sequence }), exact: true })
    .click();
  const comparison = page.getByTestId("release-comparison");
  await comparison
    .getByRole("heading", { level: 3 })
    .waitFor({ state: "visible", timeout: RELEASE_TIMEOUT_MS });
  return comparison;
}

/** The compared strings on the open comparison: key, language, text before and text after. */
async function readComparison(page: Page) {
  const rows = page.getByTestId("release-comparison").getByRole("row");
  // A value has a sign that only sighted people see and words that only screen readers say, and a
  // language has its flag. Neither is part of the text.
  return rows.evaluateAll((all) =>
    all
      .filter((row) => row.children.length === 3 && row.querySelector("td"))
      .map((row) => {
        const key = row.children[0]!.children[0]!.textContent;
        const locale = row.querySelector('[data-slot="language"]')!.lastElementChild!.textContent;
        const [before, after] = [row.children[1]!, row.children[2]!].map((cell) => {
          const value = cell.querySelector('[dir="auto"]')?.cloneNode(true) as Element | undefined;
          value?.querySelectorAll(".sr-only").forEach((words) => words.remove());
          return value?.textContent ?? null;
        });
        return [key, locale, before, after];
      })
      .sort(([a], [b]) => (a! < b! ? -1 : 1)),
  );
}

/** Picks an option of the toolbar's filter menu, such as a person, and closes the menu. */
async function pickFilter(page: Page, category: string, option: string) {
  await page
    .getByTestId("page-project-releases")
    .getByRole("button", { name: uiText(messages.filterLabel), exact: true })
    .click();
  const categoryItem = page.getByRole("menuitem", { name: category });
  await categoryItem.waitFor();
  // Without moving the mouse into the list, where hovering a category opens it.
  await categoryItem.dispatchEvent("click");
  await page.getByRole("menuitemcheckbox", { name: option, exact: true }).click();
  await page.keyboard.press("Escape");
}

/** Keeps the days between two times, both included, in the toolbar's date filter. */
async function pickDates(page: Page, range: { from?: Date; to?: Date }) {
  await page.getByRole("button", { name: uiText(messages.dateRange), exact: true }).click();
  const popover = page.getByRole("dialog", { name: uiText(messages.dateRange) });
  for (const [label, day] of [
    [messages.dateFrom, range.from],
    [messages.dateTo, range.to],
  ] as const) {
    if (day) {
      const input = popover.getByLabel(uiText(label), { exact: true });
      await input.fill(day.toISOString().slice(0, 10));
      await input.press("Enter");
    }
  }
  await page.keyboard.press("Escape");
}

/** The entries of the open Activity tab. */
function activityEntries(page: Page) {
  return page.getByTestId("page-project-releases").locator("ol").getByRole("listitem");
}

/** What an entry says after the name of who did it. */
function did(message: MessageDescriptor, values: Record<string, string | number>) {
  return uiText(message, { ...values, actor: "" }).trim();
}

/** Waits until the Activity tab lists exactly these entries, each found by a part of its text. */
async function expectActivity(page: Page, entries: readonly string[]) {
  await vi.waitFor(async () => {
    expect(await activityEntries(page).allTextContents()).toEqual(
      entries.map((entry) => expect.stringContaining(entry)),
    );
  }, LISTED);
}

function pickKind(page: Page, kind: "Publishing" | "Distributions" | "Experiments") {
  return page
    .getByRole("radiogroup", { name: uiText(releasesActivityMessages.categoryLabel) })
    .getByRole("radio", { name: uiText(releasesActivityMessages[`category${kind}`]), exact: true })
    .click();
}

const released = (sequence: number, name: string) =>
  did(releasesActivityMessages.releasePublished, { sequence, name });

async function readReleases(distributionId: string) {
  return db
    .select()
    .from(schema.otaReleases)
    .where(eq(schema.otaReleases.distributionId, distributionId))
    .orderBy(schema.otaReleases.sequence);
}

async function changeRelease(
  releaseId: string,
  change: Partial<typeof schema.otaReleases.$inferInsert>,
) {
  const changed = await db
    .update(schema.otaReleases)
    .set(change)
    .where(eq(schema.otaReleases.id, releaseId))
    .returning({ id: schema.otaReleases.id });
  expect(changed).toHaveLength(1);
}

describe("Releases: history", () => {
  useE2eBrowser();

  // @journey deliver.release.history > deliver.release.compare
  it(
    "lists what two people published, and shows the texts each release changed",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(owner);
      const annaName = uniqueName("Anna");
      const benName = uniqueName("Ben");

      const { identity: anna } = await signInMember(page, owner, "localization_manager", annaName);
      const { id, manifestUrl } = await createLiveDistribution(page, project, { name: "Shop" });
      const first = await readLiveStrings(manifestUrl);
      expect(first).toEqual({ greeting: "Bonjour", farewell: "Au revoir" });

      await signInMember(page, owner, "developer", benName);
      await changeTranslation(project, "greeting", { text: "Salut" });
      await changeTranslation(project, "save", { status: "approved" });
      await changeTranslation(project, "farewell", { status: "needs_review" });
      await publishDistribution(page, project, id);
      const second = await readLiveStrings(manifestUrl);

      await switchTo(page, anna);
      await changeTranslation(project, "greeting", { text: "Coucou" });
      await publishDistribution(page, project, id);
      const third = await readLiveStrings(manifestUrl);
      const [oldest] = await readReleases(id);
      const threeDaysAgo = new Date(Date.now() - 3 * DAY_MS);
      await changeRelease(oldest!.id, { releasedAt: threeDaysAgo });

      await openReleases(page, project, { distribution: id, view: "history" });
      await expectHistory(page, [3, 2, 1], 3);
      const rows = await readHistory(page);
      expect(rows.map(([, , person, changes, locales]) => [person, changes, locales])).toEqual([
        [expect.stringContaining(fullName(annaName)), "1", "1 of 1"],
        [expect.stringContaining(fullName(benName)), "3", "1 of 1"],
        [expect.stringContaining(fullName(annaName)), "2", "1 of 1"],
      ]);
      const times = await page
        .getByRole("region", { name: uiText(messages.historyTitle) })
        .locator("time")
        .evaluateAll((all) => all.map((time) => time.getAttribute("datetime")));
      const saved = await readReleases(id);
      expect(times).toEqual(saved.map(({ releasedAt }) => releasedAt.toISOString()).reverse());

      // Release 3 changed one text. Release 2 changed one, added one and left one out.
      const comparison = await viewChanges(page, 3);
      await comparison.getByText(uiText(messages.comparedWith, { sequence: 2 })).waitFor();
      const french = "French (France)";
      expect(await readComparison(page)).toEqual([
        ["greeting", french, second.greeting, third.greeting],
      ]);

      await comparison
        .getByRole("button", { name: uiText(messages.backToHistory, { name: "Shop" }) })
        .click();
      await viewChanges(page, 2);
      expect(second).toEqual({ greeting: "Salut", save: "Enregistrer" });
      const changes = [
        ["farewell", french, first.farewell, null],
        ["greeting", french, first.greeting, second.greeting],
        ["save", french, null, second.save],
      ];
      expect(await readComparison(page)).toEqual(changes);
      const kinds = comparison.getByRole("radiogroup", {
        name: uiText(messages.changeFilterLabel),
      });
      for (const [kind, change] of [
        [messages.filterRemoved, changes[0]],
        [messages.filterUpdated, changes[1]],
        [messages.filterAdded, changes[2]],
      ] as const) {
        await kinds.getByRole("radio", { name: uiText(kind, { count: 1 }) }).click();
        await vi.waitFor(async () => expect(await readComparison(page)).toEqual([change]), LISTED);
      }

      await comparison
        .getByRole("button", { name: uiText(messages.backToHistory, { name: "Shop" }) })
        .click();
      await viewChanges(page, 1);
      await comparison.getByText(uiText(messages.comparedWithNothing)).waitFor();
      expect(await readComparison(page)).toEqual([
        ["farewell", french, null, first.farewell],
        ["greeting", french, null, first.greeting],
      ]);

      await openReleases(page, project, { distribution: id, view: "history" });
      await pickFilter(page, uiText(messages.publisherFilter), fullName(benName));
      await expectHistory(page, [2]);
      await openReleases(page, project, { distribution: id, view: "history" });
      await pickFilter(page, uiText(messages.publisherFilter), fullName(annaName));
      await expectHistory(page, [3, 1], 3);
      await pickDates(page, { from: threeDaysAgo, to: threeDaysAgo });
      await expectHistory(page, [1]);
      await openReleases(page, project, { distribution: id, view: "history" });
      await pickDates(page, { from: new Date(Date.now() - DAY_MS) });
      await expectHistory(page, [3, 2], 3);
    },
  );

  // @journey deliver.release.compare
  it(
    "leaves out a language that was only turned off or on, and says when saved files are gone",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(owner, { targetLocales: ["fr-FR", "de-DE"] });
      await seedTranslations(project, "de-DE", { greeting: { text: "Hallo", status: "approved" } });
      const { id, manifestUrl } = await createLiveDistribution(page, project, {
        name: "Languages",
        locales: ["fr-FR", "de-DE"],
      });
      const setGerman = (enabled: boolean) =>
        distributionRequest(page, project, "PATCH", `/${id}/locales/de-DE`, { enabled });

      await setGerman(false);
      await changeTranslation(project, "greeting", { text: "Salut" });
      await publishDistribution(page, project, id);
      await setGerman(true);
      await changeTranslation(project, "greeting", { text: "Guten Tag" }, "de-DE");
      await publishDistribution(page, project, id);
      expect(await readLiveStrings(manifestUrl, "de-DE")).toEqual({ greeting: "Guten Tag" });

      await openReleases(page, project, { distribution: id, view: "history" });
      await viewChanges(page, 2);
      expect(await readComparison(page)).toEqual([
        ["greeting", "French (France)", "Bonjour", "Salut"],
      ]);
      await openReleases(page, project, { distribution: id, view: "history" });
      await viewChanges(page, 3);
      expect(await readComparison(page)).toEqual([
        ["greeting", "German (Germany)", "Hallo", "Guten Tag"],
      ]);

      const [first, second] = await readReleases(id);
      await changeRelease(first!.id, { contents: {} });
      await openReleases(page, project, { distribution: id, view: "history", release: second!.id });
      const comparison = page.getByTestId("release-comparison");
      await comparison.getByText(uiText(messages.contentMissingTitle)).waitFor();
      const missing = uiText(messages.contentMissingRelease, { sequence: 1 });
      await comparison
        .getByText(uiText(messages.contentMissingDescription, { releases: missing }))
        .waitFor();
      expect(await readComparison(page)).toEqual([]);
    },
  );

  // @journey deliver.release.history > deliver.release.activity
  it(
    "pages through a long history, and keeps the name of someone who left",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(owner);
      const leaverName = uniqueName("Lea");
      const { identity: leaver } = await signInMember(
        page,
        owner,
        "localization_manager",
        leaverName,
      );
      const { id } = await createLiveDistribution(page, project, { name: "Long" });
      const [first] = await readReleases(id);
      const total = ACTIVITY_PAGE_SIZE + 1;
      const { id: _id, ...release } = first!;
      await db.insert(schema.otaReleases).values(
        Array.from({ length: total - 1 }, (_, index) => ({
          ...release,
          sequence: index + 2,
          releasedAt: new Date(release.releasedAt.getTime() + (index + 1) * 1_000),
        })),
      );

      await switchTo(page, owner);
      await openMembersPage(page, owner);
      await removeMember(page, leaver.email);

      await openReleases(page, project, { distribution: id, view: "history" });
      const newestFirst = Array.from({ length: total }, (_, index) => total - index);
      await expectHistory(page, newestFirst.slice(0, HISTORY_PAGE_SIZE), total);
      const pages = page.getByRole("navigation", {
        name: uiText(listPaginationMessages.paginationLabel),
      });
      await pages.getByRole("button", { name: uiText(listPaginationMessages.nextPage) }).click();
      await expectHistory(page, newestFirst.slice(HISTORY_PAGE_SIZE));
      expect((await readHistory(page)).at(-1)![2]).toContain(fullName(leaverName));
      await pages
        .getByRole("button", { name: uiText(listPaginationMessages.previousPage) })
        .click();
      await expectHistory(page, newestFirst.slice(0, HISTORY_PAGE_SIZE), total);

      await openReleases(page, project, { tab: "activity" });
      const releases = newestFirst.map((sequence) => released(sequence, "Long"));
      await expectActivity(page, releases.slice(0, ACTIVITY_PAGE_SIZE));
      await page.getByRole("button", { name: uiText(releasesActivityMessages.loadOlder) }).click();
      await expectActivity(page, [
        ...releases,
        did(releasesActivityMessages.distributionCreated, { name: "Long" }),
      ]);
      await page.getByText(uiText(releasesActivityMessages.endOfActivity)).waitFor();
      expect(await activityEntries(page).last().textContent()).toContain(fullName(leaverName));
    },
  );
});

/** One live distribution of a colleague, and one the owner edited, moved, rotated and revoked. */
async function seedActivity(page: Page, owner: EmulatorIdentity, project: ReleasesFixture) {
  const bucket = `e2e-activity-${project.projectId.replace(/[^a-z0-9]/g, "")}`.slice(0, 63);
  await createBucket(bucket);
  const destinationId = await seedDestination(project, { name: "Old bucket", bucket });
  const { id: webId } = await createLiveDistribution(page, project, { name: "Web", destinationId });
  await distributionRequest(page, project, "PATCH", `/${webId}`, { name: "Website" });
  await distributionRequest(page, project, "POST", `/${webId}/move`, { destinationId: null });
  await distributionRequest(page, project, "POST", `/${webId}/rotate`, {});
  await distributionRequest(page, project, "POST", `/${webId}/revoke`);

  const colleagueName = uniqueName("Cleo");
  await signInMember(page, owner, "localization_manager", colleagueName);
  const { id: mobileId } = await createDistribution(page, project, { name: "Mobile" });
  await publishDistribution(page, project, mobileId);
  await switchTo(page, owner);
  return { webId, mobileId, colleagueName };
}

describe("Releases: activity", () => {
  useE2eBrowser();

  // @journey deliver.release.activity > deliver.release.history
  it(
    "lists what happened to each distribution, narrows it down, and opens what an entry is about",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionReleasesFixture(owner);
      const { webId, mobileId, colleagueName } = await seedActivity(page, owner, project);
      const mobile = [
        released(1, "Mobile"),
        did(releasesActivityMessages.distributionCreated, { name: "Mobile" }),
      ];
      const webEvents = [
        did(releasesActivityMessages.distributionRevoked, { name: "Website" }),
        did(releasesActivityMessages.distributionRotated, { name: "Website" }),
        did(releasesActivityMessages.distributionMoved, { name: "Website" }),
        did(releasesActivityMessages.distributionUpdated, { name: "Website" }),
      ];
      const webStart = [
        released(1, "Website"),
        did(releasesActivityMessages.distributionCreated, { name: "Website" }),
      ];

      await openReleases(page, project, { tab: "activity" });
      await expectActivity(page, [...mobile, ...webEvents, ...webStart]);
      const entry = (text: string) => activityEntries(page).filter({ hasText: text });
      await entry(webEvents[2]!)
        .filter({ hasText: "Old bucket" })
        .filter({ hasText: uiText(tabMessages.hostedCdn) })
        .waitFor();
      await entry(webEvents[3]!)
        .getByText(
          uiText(releasesActivityMessages.activityChangedFields, {
            fields: uiText(releasesActivityMessages.fieldName),
          }),
        )
        .waitFor();

      await pickKind(page, "Publishing");
      await expectActivity(page, [mobile[0]!, webStart[0]!]);
      await pickKind(page, "Distributions");
      await expectActivity(page, [mobile[1]!, ...webEvents, webStart[1]!]);

      await openReleases(page, project, { tab: "activity" });
      await pickFilter(page, uiText(releasesActivityMessages.distributionFilter), "Website");
      await expectActivity(page, [...webEvents, ...webStart]);
      await openReleases(page, project, { tab: "activity" });
      await pickFilter(
        page,
        uiText(releasesActivityMessages.personFilter),
        fullName(colleagueName),
      );
      await expectActivity(page, mobile);

      const [mobileRelease] = await readReleases(mobileId);
      const twoDaysAgo = new Date(Date.now() - 2 * DAY_MS);
      await changeRelease(mobileRelease!.id, { releasedAt: twoDaysAgo });
      await openReleases(page, project, { tab: "activity" });
      await pickDates(page, { to: twoDaysAgo });
      await expectActivity(page, [mobile[0]!]);

      // A release opens its comparison, and any other entry opens its distribution.
      await entry(mobile[0]!).getByRole("link").click();
      await page
        .getByTestId("release-comparison")
        .getByText(uiText(messages.comparedWithNothing))
        .waitFor({ timeout: RELEASE_TIMEOUT_MS });
      expect(new URL(page.url()).searchParams.get("release")).toBe(mobileRelease!.id);
      await openReleases(page, project, { tab: "activity" });
      await entry(webEvents[0]!).getByRole("link").click();
      await page.getByTestId("distribution-detail").waitFor({ timeout: RELEASE_TIMEOUT_MS });
      expect(new URL(page.url()).searchParams.get("distribution")).toBe(webId);

      // Apps get nothing from a revoked distribution, so none of its releases is live.
      await openReleases(page, project, { distribution: webId, view: "history" });
      await expectHistory(page, [1]);
      await openReleases(page, project, { distribution: mobileId, view: "history" });
      await expectHistory(page, [1], 1);
    },
  );

  // @journey deliver.release.activity > deliver.experiment
  it(
    "shows experiments to admins and localization managers only",
    { timeout: TEST_TIMEOUT },
    async () => {
      const page = getE2ePage();
      const { identity: owner, authorization } = await signInWithHyperlab(page);
      const project = await provisionReleasesFixture(owner);
      const pack = await createLiveDistribution(page, project, { name: "Friendly" });
      const experimentId = await seedExperiment(authorization, project.organizationSlug, {
        name: "Friendlier copy",
        variants: evenVariants("friendlier-copy", { treatment: pack.id }),
        isActive: true,
      });
      await seedExperiment(authorization, project.organizationSlug, {
        name: "Another project",
        variants: evenVariants("another-project"),
      });
      await waitForActivityEvents(project.organizationId, "hyperlab_experiment_created", 2);
      await waitForActivityEvents(project.organizationId, "hyperlab_experiment_status_changed", 1);
      const releases = [
        released(1, "Friendly"),
        did(releasesActivityMessages.distributionCreated, { name: "Friendly" }),
      ];
      const experiments = [
        did(releasesActivityMessages.experimentTurnedOn, { name: "Friendlier copy" }),
        did(releasesActivityMessages.experimentAdded, { name: "Friendlier copy" }),
      ];

      await openReleases(page, project, { tab: "activity" });
      await expectActivity(page, [...experiments, ...releases]);
      await signInMember(page, owner, "localization_manager");
      await openReleases(page, project, { tab: "activity" });
      await expectActivity(page, [...experiments, ...releases]);
      await pickKind(page, "Experiments");
      await expectActivity(page, experiments);
      await activityEntries(page).first().getByRole("link").click();
      await page.waitForURL((url) =>
        url.pathname.endsWith(`/hyperlab/experiments/${experimentId}`),
      );
      await page.getByRole("heading", { name: "Friendlier copy" }).waitFor();

      for (const role of ["developer", "translator"] as const) {
        await signInMember(page, owner, role);
        await openReleases(page, project, { tab: "activity" });
        await expectActivity(page, releases);
        await waitForSettledPage(page);
        const kinds = page.getByRole("radiogroup", {
          name: uiText(releasesActivityMessages.categoryLabel),
        });
        expect(await kinds.getByRole("radio").allTextContents()).toEqual([
          uiText(releasesActivityMessages.categoryAll),
          uiText(releasesActivityMessages.categoryPublishing),
          uiText(releasesActivityMessages.categoryDistributions),
        ]);
      }
    },
  );
});
