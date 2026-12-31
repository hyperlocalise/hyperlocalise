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
import { isDeepStrictEqual } from "node:util";

import { sql } from "drizzle-orm";
import type { Page, Request, Response } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorQueueFilterCategoryMessages as fieldMessages } from "@/packages/content-editor/filtering-strings/filter-categories.messages";
import { languagePickerMessages } from "../../packages/content-editor/opening-files/language-picker.messages";
import { contentEditorAdvancedFilterMessages as filterMessages } from "@/packages/content-editor/filtering-strings/advanced-filter.messages";
import { contentEditorOverflowMenuMessages } from "../../packages/content-editor/using-toolbar/more-menu.messages";
import { contentEditorExportDialogMessages } from "../../packages/content-editor/importing-and-exporting/export-dialog.messages";
import { contentEditorViewMenuMessages } from "../../packages/content-editor/using-toolbar/view-menu.messages";
import { stringsToolbarMessages } from "../../packages/content-editor/using-toolbar/strings-toolbar.messages";
import { stringListMessages } from "../../packages/content-editor/browsing-strings/string-list.messages";
import { filterNameMessages } from "../../packages/content-editor/filtering-strings/filter-names.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import { db } from "@/lib/database/client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import {
  compactAdvancedQueueFilter,
  contentEditorAdvancedQueueFilterLabelLimit,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

import { getE2ePage, loginAsIdentity, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import { newE2eContext } from "../fixtures/context";
import {
  buildFilterSeed,
  dayIn,
  expectedFilterKeys,
  FILTER_TAGS,
  FRENCH,
  GERMAN,
  plainStrings,
  provisionFilterFixture,
  SEARCH_WORD,
  seedFilterFile,
  seedManyPlainStrings,
  type FilterLocale,
  type FilterSeedString,
} from "../helpers/advanced-filter-fixture";
import {
  approveTranslation,
  contentEditorUrl,
  editorRow,
  openContentEditor,
  readTranslations,
  saveDraft,
  SAVED,
  filterQueue,
  openFileFromFilesPanel,
  queueFilterField,
} from "../helpers/content-editor-fixture";
import {
  activeFilters,
  chooseFilters,
  clearFilters,
  filterByDates,
  queueAskFor,
  removeFilterButton,
} from "../helpers/editor-filters";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { readPlaywrightDownload } from "../helpers/project-files";
import { errorAlerts } from "../helpers/alerts";
import { uiText } from "../helpers/ui-text";

const TIMEOUT = 240_000;
/** The table of single fields opens the menu some thirty times. */
const TABLE_TIMEOUT = 900_000;
const UI_TIMEOUT = 30_000;
const QUEUE_PATH = "/files/detail/cat/queue";

type QueueSegment = { key: string; externalStringId: string };
type QueuePage = {
  segments: QueueSegment[];
  pagination?: { offset: number; limit: number; totalCount: number; hasMore: boolean };
};

/** What one read of the queue asked for. Fields left out must be absent from the request. */
type QueueAsk = {
  advanced?: ContentEditorAdvancedQueueFilter;
  locale?: FilterLocale;
  sourcePath?: string;
  search?: string;
  queueFilter?: string;
  offset?: number;
  /** The zone the filter's days are counted in: the browser's own. */
  timeZone?: string;
};

/** The browser's time zone, which the editor sends with every filtered read. */
let browserZone = "UTC";

/** The keys a filter keeps, with its days counted in the browser's zone as go-svc does. */
function expectedKeys(
  seed: readonly FilterSeedString[],
  filter: ContentEditorAdvancedQueueFilter,
  locale: FilterLocale = FRENCH,
) {
  return expectedFilterKeys(seed, filter, locale, browserZone);
}

function queueRequestMatches(url: string, ask: QueueAsk) {
  const parsed = new URL(url);
  if (!parsed.pathname.endsWith(QUEUE_PATH)) return false;
  const params = parsed.searchParams;
  const raw = params.get("queueAdvanced");
  const advanced = raw ? (JSON.parse(raw) as ContentEditorAdvancedQueueFilter) : undefined;
  const expected =
    ask.advanced && Object.keys(compactAdvancedQueueFilter(ask.advanced)).length > 0
      ? compactAdvancedQueueFilter(ask.advanced)
      : undefined;
  // A filtered read names the zone its days are counted in; an unfiltered one has no need to.
  const zone = params.get("timeZone") ?? undefined;
  const zoneMatches = expected ? zone === (ask.timeZone ?? browserZone) : true;
  return (
    isDeepStrictEqual(advanced, expected) &&
    zoneMatches &&
    params.get("targetLocale") === (ask.locale ?? FRENCH) &&
    (ask.sourcePath === undefined || params.get("sourcePath") === ask.sourcePath) &&
    // The search box keeps a space after a finished `tag:` word; the search itself is trimmed.
    (params.get("search")?.trim() || undefined) === ask.search &&
    (params.get("queueFilter") || "all") === (ask.queueFilter ?? "all") &&
    Number(params.get("offset") ?? 0) === (ask.offset ?? 0)
  );
}

function waitForQueue(page: Page, ask: QueueAsk) {
  return page.waitForResponse(
    (response) => response.request().method() === "GET" && queueRequestMatches(response.url(), ask),
    { timeout: UI_TIMEOUT },
  );
}

async function readQueue(response: Response): Promise<QueuePage> {
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { contentEditorQueue: QueuePage };
  return body.contentEditorQueue;
}

/**
 * Every row of the read the editor made, past its first page: the editor reads a page at a time
 * (20 rows beside the grid), so the rest is read here with the editor's own address and token.
 */
async function readWholeQueue(page: Page, response: Response): Promise<QueuePage> {
  const first = await readQueue(response);
  const segments = [...first.segments];
  const authorization = await response.request().headerValue("authorization");
  let pagination = first.pagination;
  while (pagination?.hasMore) {
    const url = new URL(response.url());
    url.searchParams.set("offset", String(segments.length));
    const next = await page.request.get(url.toString(), {
      headers: authorization ? { authorization } : {},
    });
    expect(next.status()).toBe(200);
    const body = (await next.json()) as { contentEditorQueue: QueuePage };
    if (body.contentEditorQueue.segments.length === 0) break;
    segments.push(...body.contentEditorQueue.segments);
    pagination = body.contentEditorQueue.pagination;
  }
  return { segments, pagination: first.pagination };
}

function keysOf(queue: QueuePage) {
  return queue.segments.map((segment) => segment.key).sort();
}

/** The count under the list once the editor has read every row of the filter. */
async function expectLoadedCount(page: Page, count: number, more = false) {
  await page
    .getByText(uiText(stringListMessages.paginationSummary, { count, more: more ? "+" : "" }), {
      exact: true,
    })
    .waitFor({ timeout: UI_TIMEOUT });
}

/** The list shows exactly these keys: the server's page, the count, and no row left over. */
async function expectShown(page: Page, response: Response, expected: string[]) {
  const queue = await readWholeQueue(page, response);
  expect(keysOf(queue)).toEqual(expected);
  expect(queue.pagination?.totalCount).toBe(expected.length);
  if (expected.length > 0) {
    await expectLoadedCount(page, expected.length);
  } else {
    await vi.waitFor(
      async () => expect(await page.locator("[data-segment-row]").count()).toBe(0),
      SAVED,
    );
  }
  return queue;
}

async function signIn() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginWithRole(page, "localization_manager");
  browserZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  return { page, identity };
}

/** Plain strings with these source texts, in this order. */
function withTexts(prefix: string, texts: readonly string[]): FilterSeedString[] {
  return plainStrings(prefix, texts.length).map((string, index) => ({
    ...string,
    sourceText: texts[index]!,
  }));
}

/** Opens a seeded file in the editor and waits for its first, unfiltered page. */
async function openEditor(
  page: Page,
  project: NativeProjectFixture,
  sourcePath: string,
  locale: FilterLocale = FRENCH,
) {
  const [response] = await Promise.all([
    waitForQueue(page, { locale, sourcePath }),
    openContentEditor(page, project, sourcePath, undefined, locale),
  ]);
  return response;
}

/** The editor's address with a filter already in it, as a shared link or a reload carries it. */
function filteredUrl(
  project: NativeProjectFixture,
  sourcePath: string,
  params: Record<string, string>,
  locale: FilterLocale = FRENCH,
) {
  const url = new URL(contentEditorUrl(project, sourcePath, undefined, locale));
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  return url.toString();
}

function advancedInUrl(page: Page) {
  const raw = new URL(page.url()).searchParams.get("queueAdvanced");
  return raw ? (JSON.parse(raw) as ContentEditorAdvancedQueueFilter) : undefined;
}

function filterButton(page: Page) {
  return page.getByRole("button", {
    name: uiText(filterNameMessages.filterQueueAria),
  });
}

/** Takes the filters off, chooses these in the menu, and returns the queue the editor read. */
async function applyFilter(
  page: Page,
  filter: ContentEditorAdvancedQueueFilter,
  ask: Omit<QueueAsk, "advanced"> = {},
) {
  await clearFilters(page);
  await vi.waitFor(() => expect(advancedInUrl(page)).toBeUndefined(), SAVED);
  const [response] = await Promise.all([
    waitForQueue(page, { ...ask, ...queueAskFor(filter) }),
    chooseFilters(page, filter),
  ]);
  return response;
}

/** The bearer token and go-svc base the editor reads its queue with, for direct calls. */
async function editorApi(page: Page, open: () => Promise<unknown>) {
  const [request] = await Promise.all([
    page.waitForRequest(
      (r: Request) => r.method() === "GET" && new URL(r.url()).pathname.endsWith(QUEUE_PATH),
    ),
    open(),
  ]);
  const authorization = await request.headerValue("authorization");
  if (!authorization) throw new Error("The editor read its queue without a bearer token");
  return { url: new URL(request.url()), headers: { authorization } };
}

/** Reads the queue straight from the API with a filter, as Iris or a script would. */
async function apiKeys(api: Awaited<ReturnType<typeof editorApi>>, params: Record<string, string>) {
  const url = new URL(api.url);
  url.searchParams.delete("queueAdvanced");
  url.searchParams.delete("search");
  url.searchParams.delete("queueFilter");
  url.searchParams.set("offset", "0");
  url.searchParams.set("limit", "100");
  // The editor's zone, unless the call says otherwise.
  if (browserZone) url.searchParams.set("timeZone", browserZone);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  const response = await fetch(url, { headers: api.headers });
  expect(response.status).toBe(200);
  const body = (await response.json()) as { contentEditorQueue: QueuePage };
  return keysOf(body.contentEditorQueue);
}

/** Switches the editor's language with the picker in its header. */
async function switchLanguage(page: Page, locale: FilterLocale) {
  await page.getByLabel(uiText(languagePickerMessages.targetLocaleAriaLabel)).click();
  await page
    .getByRole("option")
    .filter({ hasText: formatLocaleDisplayName({ formatMessage: (m) => uiText(m) }, locale) })
    .first()
    .click();
}

/** Opens another file of the project from the editor's Files panel. */
const switchFile = openFileFromFilesPanel;

/** Downloads the filtered view as CSV and returns the string keys in it. */
async function downloadFilteredKeys(page: Page, prefix: string) {
  await page
    .getByRole("button", { name: uiText(contentEditorOverflowMenuMessages.triggerAria) })
    .click();
  await page
    .getByRole("menuitem", { name: uiText(contentEditorOverflowMenuMessages.downloadFilteredView) })
    .click();
  const dialog = page.getByRole("dialog", {
    name: uiText(contentEditorExportDialogMessages.title),
  });
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: UI_TIMEOUT }),
    dialog
      .getByRole("button", {
        name: uiText(contentEditorExportDialogMessages.download),
        exact: true,
      })
      .click(),
  ]);
  const csv = (await readPlaywrightDownload(download)).toString("utf8");
  const pattern = new RegExp(`${prefix.replace(".", "\\.")}\\.s\\d+`, "g");
  return [...new Set(csv.match(pattern) ?? [])].sort();
}

type SingleFieldCase = { name: string; filter: ContentEditorAdvancedQueueFilter };

const singleFieldCases: SingleFieldCase[] = [
  { name: "added from", filter: { addedFrom: "2026-11-10" } },
  { name: "added to", filter: { addedTo: "2026-11-10" } },
  { name: "added from and to", filter: { addedFrom: "2026-11-10", addedTo: "2026-11-10" } },
  { name: "updated from", filter: { updatedFrom: "2026-11-10" } },
  { name: "updated to", filter: { updatedTo: "2026-11-10" } },
  { name: "updated from and to", filter: { updatedFrom: "2026-11-02", updatedTo: "2026-11-19" } },
  // "Any" comes first: a new label filter is "any" until it is changed, and the editor doesn't read
  // the same list again.
  ...(["include_any", "include_all"] as const).flatMap((mode) => [
    {
      name: `labels ${mode} with one`,
      filter: { includeLabelMode: mode, includeLabelIds: ["checkout"] },
    },
    {
      name: `labels ${mode} with two`,
      filter: { includeLabelMode: mode, includeLabelIds: ["checkout", "cart"] },
    },
  ]),
  ...(["exclude_any", "exclude_all"] as const).flatMap((mode) => [
    {
      name: `labels ${mode} with one`,
      filter: { excludeLabelMode: mode, excludeLabelIds: ["cart"] },
    },
    {
      name: `labels ${mode} with two`,
      filter: { excludeLabelMode: mode, excludeLabelIds: ["checkout", "cart"] },
    },
  ]),
  { name: "no labels", filter: { withoutLabels: true } },
  ...(["plain", "plural", "icu", "asset"] as const).map((stringType) => ({
    name: `string type ${stringType}`,
    filter: { stringType },
  })),
  ...(["translated", "untranslated", "partially_translated"] as const).map((translationStatus) => ({
    name: `translation status ${translationStatus}`,
    filter: { translationStatus },
  })),
  ...(["approved", "not_approved", "partially_approved"] as const).map((approvalStatus) => ({
    name: `approval status ${approvalStatus}`,
    filter: { approvalStatus },
  })),
  ...(["with", "without"] as const).map((qaIssues) => ({
    name: `QA issues ${qaIssues}`,
    filter: { qaIssues },
  })),
  ...(["with", "without"] as const).map((comments) => ({
    name: `comments ${comments}`,
    filter: { comments },
  })),
  ...(["with", "without", "auto_only"] as const).map((screenshots) => ({
    name: `screenshots ${screenshots}`,
    filter: { screenshots },
  })),
  ...(["visible", "hidden"] as const).map((visibility) => ({
    name: `visibility ${visibility}`,
    filter: { visibility },
  })),
];

describe("advanced filter in the editor", () => {
  useE2eBrowser();

  // @journey editor.find.advanced
  it(
    "shows exactly the right strings for each field alone",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionFilterFixture(identity);
      const all = await openEditor(page, project, file.sourcePath);
      expect(keysOf(await readWholeQueue(page, all))).toEqual(
        seed.map((string) => string.key).sort(),
      );

      for (const { name, filter } of singleFieldCases) {
        const expected = expectedKeys(seed, filter);
        // Every value keeps some strings and leaves out others, so no row passes by accident.
        expect(expected.length, name).toBeGreaterThan(0);
        expect(expected.length, name).toBeLessThan(seed.length);
        const response = await applyFilter(page, filter);
        try {
          await expectShown(page, response, expected);
        } catch (error) {
          throw new Error(`${name}: ${String(error)}`, { cause: error });
        }
        expect(advancedInUrl(page), name).toEqual(queueAskFor(filter).advanced);
      }
    },
    TABLE_TIMEOUT,
  );

  // @journey editor.find.advanced
  it(
    "combines fields, matches the API and downloads exactly the filtered strings",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionFilterFixture(identity);
      const api = await editorApi(page, () => openEditor(page, project, file.sourcePath));

      // Not approved reads the open language; the partial statuses are checked on their own.
      const combined: ContentEditorAdvancedQueueFilter = {
        includeLabelMode: "include_any",
        includeLabelIds: ["checkout", "cart"],
        stringType: "plural",
        approvalStatus: "not_approved",
        qaIssues: "with",
        updatedFrom: "2026-11-05",
        updatedTo: "2026-11-15",
      };
      const expected = expectedKeys(seed, combined);
      expect(expected).toEqual(["filter.s38"]);
      await expectShown(page, await applyFilter(page, combined), expected);
      expect(
        await apiKeys(api, { queueAdvanced: JSON.stringify(compactAdvancedQueueFilter(combined)) }),
      ).toEqual(expected);
      expect(await downloadFilteredKeys(page, "filter")).toEqual(expected);

      // A wider filter, so the download is checked on more than one row.
      const wide: ContentEditorAdvancedQueueFilter = { stringType: "plain", visibility: "visible" };
      const wideKeys = expectedKeys(seed, wide);
      expect(wideKeys.length).toBeGreaterThan(5);
      await expectShown(page, await applyFilter(page, wide), wideKeys);
      expect(await downloadFilteredKeys(page, "filter")).toEqual(wideKeys);
      expect(
        await apiKeys(api, { queueAdvanced: JSON.stringify(compactAdvancedQueueFilter(wide)) }),
      ).toEqual(wideKeys);

      // No labels keeps what excluding every label of the project keeps, in the editor and the API.
      const noLabels: ContentEditorAdvancedQueueFilter = { withoutLabels: true };
      const untagged = expectedKeys(seed, noLabels);
      expect(untagged).toEqual(
        expectedKeys(seed, { excludeLabelMode: "exclude_any", excludeLabelIds: [...FILTER_TAGS] }),
      );
      await expectShown(page, await applyFilter(page, noLabels), untagged);
      expect(await apiKeys(api, { queueAdvanced: JSON.stringify(noLabels) })).toEqual(untagged);

      // Including and excluding the same label leaves nothing, and is not an error.
      const contradiction: ContentEditorAdvancedQueueFilter = {
        includeLabelIds: ["cart"],
        excludeLabelMode: "exclude_any",
        excludeLabelIds: ["cart"],
      };
      expect(expectedKeys(seed, contradiction)).toEqual([]);
      await expectShown(page, await applyFilter(page, contradiction), []);
      expect(await errorAlerts(page).count()).toBe(0);
      await filterButton(page).waitFor();
    },
    TIMEOUT,
  );

  // @journey editor.find.advanced
  it(
    "intersects the advanced filter with the search, tags and a quick filter",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);

      const advanced: ContentEditorAdvancedQueueFilter = { approvalStatus: "not_approved" };
      await applyFilter(page, advanced);

      const search = page.getByLabel(uiText(stringsToolbarMessages.searchAria));
      const withSearch = seed.filter((string) => string.sourceText.includes(SEARCH_WORD));
      const searched = waitForQueue(page, { advanced, search: SEARCH_WORD });
      await search.fill(SEARCH_WORD);
      await expectShown(page, await searched, expectedKeys(withSearch, advanced));

      // A `tag:` word becomes a Labels filter, in the row of active filters.
      const tagged: ContentEditorAdvancedQueueFilter = {
        ...advanced,
        includeLabelIds: ["checkout"],
      };
      const withTag = waitForQueue(page, { advanced: tagged, search: SEARCH_WORD });
      await search.press("End");
      await search.pressSequentially(" tag:checkout ");
      const tagKeys = expectedKeys(withSearch, tagged);
      expect(tagKeys.length).toBeGreaterThan(0);
      await expectShown(page, await withTag, tagKeys);
      await removeFilterButton(page, fieldMessages.labels).waitFor();

      // Another field from the menu adds to the filters that are on.
      const quick = waitForQueue(page, {
        advanced: tagged,
        search: SEARCH_WORD,
        queueFilter: "with_comments",
      });
      await filterQueue(page, filterMessages.comments, uiText(fieldMessages.withComments));
      const commentKeys = expectedKeys(withSearch, { ...tagged, comments: "with" });
      await expectShown(page, await quick, commentKeys);

      // A link can carry both, and the list is what all of them keep.
      const params = {
        queueFilter: "with_comments",
        search: SEARCH_WORD,
        queueAdvanced: JSON.stringify(compactAdvancedQueueFilter(tagged)),
      };
      const linked = waitForQueue(page, {
        advanced: tagged,
        search: SEARCH_WORD,
        queueFilter: "with_comments",
      });
      await page.goto(filteredUrl(project, file.sourcePath, params), {
        waitUntil: "domcontentloaded",
      });
      const everything = expectedKeys(withSearch, { ...tagged, comments: "with" });
      expect(everything.length).toBeGreaterThan(0);
      await expectShown(page, await linked, everything);
    },
    TIMEOUT,
  );

  // @journey editor.find.advanced
  it(
    "counts the days of a date range in the person's time zone",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionFilterFixture(identity);
      const context = await newE2eContext(page.context().browser()!, {
        timezoneId: "Pacific/Auckland",
      });
      try {
        const far = await context.newPage();
        await loginAsIdentity(far, identity);
        expect(await far.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe(
          "Pacific/Auckland",
        );
        const zone = "Pacific/Auckland";
        const [first] = await Promise.all([
          waitForQueue(far, { sourcePath: file.sourcePath }),
          openContentEditor(far, project, file.sourcePath, undefined, FRENCH),
        ]);
        await readQueue(first);

        // In Auckland (UTC+13 in November) 23:59 UTC on the 10th and 00:00 UTC on the 11th are
        // both on the 11th, at 12:59 and 13:00.
        expect(dayIn(new Date("2026-11-10T23:59:00.000Z"), zone)).toBe("2026-11-11");
        const day: ContentEditorAdvancedQueueFilter = {
          updatedFrom: "2026-11-11",
          updatedTo: "2026-11-11",
        };
        const expected = expectedFilterKeys(seed, day, FRENCH, zone);
        expect(expected).toEqual(expect.arrayContaining(["filter.s41", "filter.s42"]));
        // In UTC the same day has s42 alone: the zone changes the answer.
        expect(expectedFilterKeys(seed, day, FRENCH, "UTC")).not.toContain("filter.s41");
        const response = await applyFilter(far, day, { timeZone: zone });
        expect(new URL(response.url()).searchParams.get("timeZone")).toBe(zone);
        await expectShown(far, response, expected);

        // The 10th in Auckland ends at 11:00 UTC that day, so neither edge string is in it.
        const tenth: ContentEditorAdvancedQueueFilter = { updatedTo: "2026-11-10" };
        const earlier = expectedFilterKeys(seed, tenth, FRENCH, zone);
        expect(earlier).not.toContain("filter.s41");
        expect(earlier).not.toContain("filter.s42");
        await expectShown(far, await applyFilter(far, tenth, { timeZone: zone }), earlier);

        // A script that sends no zone gets UTC days, as before.
        const api = await editorApi(far, () => far.reload({ waitUntil: "domcontentloaded" }));
        const utcKeys = await apiKeys(api, {
          queueAdvanced: JSON.stringify(tenth),
          timeZone: "",
        });
        expect(utcKeys).toEqual(expectedFilterKeys(seed, tenth, FRENCH, "UTC"));
        expect(utcKeys).toContain("filter.s41");
      } finally {
        await context.close();
      }
    },
    TIMEOUT,
  );

  // @journey editor.find.advanced
  it(
    "reads partial statuses across languages and the others in the open one",
    async () => {
      const { page, identity } = await signIn();
      const strings = buildFilterSeed();
      // A string with drafts in both languages, which the test approves one language at a time.
      const target = strings.find(
        (string) =>
          string.type === "plain" &&
          !string.hidden &&
          string.translations[FRENCH] === "draft" &&
          string.translations[GERMAN] === "draft",
      )!;
      const { project, file, seed } = await provisionFilterFixture(identity, strings);
      await openEditor(page, project, file.sourcePath);

      // Both partial options are offered on a native project.
      for (const [field, partial] of [
        [filterMessages.translationStatus, filterMessages.partiallyTranslated],
        [filterMessages.approvalStatus, filterMessages.partiallyApproved],
      ] as const) {
        await queueFilterField(page, field, () =>
          page.getByRole("menuitemradio", { name: uiText(partial), exact: true }).waitFor(),
        );
      }

      const partlyApproved: ContentEditorAdvancedQueueFilter = {
        approvalStatus: "partially_approved",
      };
      const approved: ContentEditorAdvancedQueueFilter = { approvalStatus: "approved" };
      const notApproved: ContentEditorAdvancedQueueFilter = { approvalStatus: "not_approved" };
      const approvedIn = (locale: FilterLocale) => {
        const next = seed.map((string) =>
          string.key === target.key
            ? { ...string, translations: { ...string.translations, [locale]: "approved" as const } }
            : string,
        );
        seed.splice(0, seed.length, ...next);
      };
      expect(expectedKeys(seed, partlyApproved)).not.toContain(target.key);

      // Approve French only: the string is now partly approved, in either language.
      await approveTranslation(editorRow(page, target.sourceText));
      approvedIn(FRENCH);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId, FRENCH))[target.key]?.status).toBe(
          "approved",
        );
      }, SAVED);
      await page.reload({ waitUntil: "domcontentloaded" });
      const partlyFrench = await expectShown(
        page,
        await applyFilter(page, partlyApproved),
        expectedKeys(seed, partlyApproved, FRENCH),
      );
      expect(keysOf(partlyFrench)).toContain(target.key);
      const french = await expectShown(
        page,
        await applyFilter(page, approved),
        expectedKeys(seed, approved, FRENCH),
      );
      expect(keysOf(french)).toContain(target.key);

      // The filter goes with the language; in German the string still waits for approval.
      const german = waitForQueue(page, { advanced: approved, locale: GERMAN });
      await switchLanguage(page, GERMAN);
      const germanApproved = await expectShown(
        page,
        await german,
        expectedKeys(seed, approved, GERMAN),
      );
      expect(keysOf(germanApproved)).not.toContain(target.key);
      expect(advancedInUrl(page)).toEqual(approved);
      const germanPending = await expectShown(
        page,
        await applyFilter(page, notApproved, { locale: GERMAN }),
        expectedKeys(seed, notApproved, GERMAN),
      );
      expect(keysOf(germanPending)).toContain(target.key);
      // Partly approved reads every language, so German shows the same strings as French did.
      const partlyGerman = await expectShown(
        page,
        await applyFilter(page, partlyApproved, { locale: GERMAN }),
        expectedKeys(seed, partlyApproved, GERMAN),
      );
      expect(keysOf(partlyGerman)).toEqual(keysOf(partlyFrench));

      // Approving German too: the string is approved everywhere, so no longer partly approved.
      await approveTranslation(editorRow(page, target.sourceText));
      approvedIn(GERMAN);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId, GERMAN))[target.key]?.status).toBe(
          "approved",
        );
      }, SAVED);
      const germanAfter = await expectShown(
        page,
        await applyFilter(page, approved, { locale: GERMAN }),
        expectedKeys(seed, approved, GERMAN),
      );
      expect(keysOf(germanAfter)).toContain(target.key);
      const partlyAfter = await expectShown(
        page,
        await applyFilter(page, partlyApproved, { locale: GERMAN }),
        expectedKeys(seed, partlyApproved, GERMAN),
      );
      expect(keysOf(partlyAfter)).not.toContain(target.key);
    },
    TIMEOUT,
  );

  // @journey editor.find.advanced.link
  it(
    "keeps the filter after a reload and on another file, and counts its fields",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionFilterFixture(identity);
      const otherSeed = buildFilterSeed("other").slice(0, 12);
      const other = await seedFilterFile(project, "locales/other-strings.json", otherSeed);
      await openEditor(page, project, file.sourcePath);

      const filter: ContentEditorAdvancedQueueFilter = {
        stringType: "plain",
        translationStatus: "translated",
        updatedFrom: "2026-11-01",
        updatedTo: "2026-11-20",
      };
      const expected = expectedKeys(seed, filter);
      await expectShown(page, await applyFilter(page, filter), expected);
      expect(advancedInUrl(page)).toEqual(compactAdvancedQueueFilter(filter));
      // Three fields: the string type, the translation status and the update range.
      await filterButton(page).filter({ hasText: "3" }).waitFor();

      const reloaded = waitForQueue(page, { advanced: filter, sourcePath: file.sourcePath });
      await page.reload({ waitUntil: "domcontentloaded" });
      await expectShown(page, await reloaded, expected);
      await filterButton(page).filter({ hasText: "3" }).waitFor();

      // The row names what is applied.
      await activeFilters(page)
        .getByText(uiText(filterMessages.typePlain), { exact: true })
        .waitFor();

      const otherFile = waitForQueue(page, { advanced: filter, sourcePath: other.sourcePath });
      await switchFile(page, other.sourcePath);
      await expectShown(page, await otherFile, expectedKeys(otherSeed, filter));
      expect(advancedInUrl(page)).toEqual(compactAdvancedQueueFilter(filter));
    },
    TIMEOUT,
  );

  // @journey editor.find.stay
  it(
    "keeps a saved row in place until the list is read again",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);

      const untranslated: ContentEditorAdvancedQueueFilter = {
        translationStatus: "untranslated",
        stringType: "plain",
      };
      const before = expectedKeys(seed, untranslated);
      await expectShown(page, await applyFilter(page, untranslated), before);
      // French is the last language this string lacks.
      const target = seed.find(
        (string) =>
          before.includes(string.key) && string.translations[GERMAN] !== "none" && !string.hidden,
      )!;
      expect(target).toBeDefined();

      const row = editorRow(page, target.sourceText);
      await saveDraft(page, row, "Ligne traduite");
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId, FRENCH))[target.key]?.text).toBe(
          "Ligne traduite",
        );
      }, SAVED);
      // Rows never disappear from under the reader.
      await row.waitFor();

      const reread = waitForQueue(page, { advanced: untranslated });
      await page.reload({ waitUntil: "domcontentloaded" });
      await expectShown(
        page,
        await reread,
        before.filter((key) => key !== target.key),
      );
    },
    TIMEOUT,
  );

  // @journey editor.find.advanced
  it(
    "clears every filter at once and never keeps a range that ends before it starts",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);

      // A range cannot end before it starts: the other date follows, so no list comes out empty.
      const day = { updatedFrom: "2026-11-10", updatedTo: "2026-11-10" };
      const [response] = await Promise.all([
        waitForQueue(page, { advanced: day }),
        filterByDates(page, fieldMessages.updated, { from: "2026-11-20", to: "2026-11-10" }),
      ]);
      await expectShown(page, response, expectedKeys(seed, day));

      const filter: ContentEditorAdvancedQueueFilter = {
        includeLabelIds: ["cart"],
        stringType: "plural",
        approvalStatus: "approved",
        updatedFrom: "2026-11-01",
      };
      await expectShown(page, await applyFilter(page, filter), expectedKeys(seed, filter));
      await clearFilters(page);
      // The editor read the unfiltered list when it opened and may show it from its cache.
      await expectLoadedCount(page, seed.length);
      await vi.waitFor(() => expect(advancedInUrl(page)).toBeUndefined(), SAVED);
      // With no filter on, the Filter button is its icon alone, no longer marked active.
      await vi.waitFor(
        async () => expect(await filterButton(page).getAttribute("data-active")).toBeNull(),
        SAVED,
      );
    },
    TIMEOUT,
  );

  // @journey editor.find.advanced.link
  it(
    "keeps the valid fields of a hand-edited link and ignores the rest",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);

      // An unknown field and an impossible date drop out; the string type stays.
      const kept: ContentEditorAdvancedQueueFilter = { stringType: "plural" };
      const edited = waitForQueue(page, { advanced: kept });
      await page.goto(
        filteredUrl(project, file.sourcePath, {
          queueAdvanced: JSON.stringify({
            stringType: "plural",
            colour: "blue",
            updatedFrom: "2026-02-31",
            approvalStatus: "maybe",
          }),
        }),
        { waitUntil: "domcontentloaded" },
      );
      await expectShown(page, await edited, expectedKeys(seed, kept));

      // Text that is not a filter at all shows every string.
      const broken = waitForQueue(page, {});
      await page.goto(filteredUrl(project, file.sourcePath, { queueAdvanced: "{not json" }), {
        waitUntil: "domcontentloaded",
      });
      await expectShown(page, await broken, seed.map((string) => string.key).sort());
    },
    TIMEOUT,
  );

  // @journey editor.find.repetitions
  // @journey editor.find.numbers
  it(
    "finds strings that repeat, and strings that are only numbers",
    async () => {
      const { page, identity } = await signIn();
      const strings = withTexts("texts", [
        "Save",
        "Save",
        "save",
        "Cancel",
        "1,200.50",
        "25%",
        "25%",
        "10 kg",
        "{0}",
      ]);
      const { project, file } = await provisionFilterFixture(identity, strings);
      // Cancel is in another file too, which only the list of all files counts.
      await seedFilterFile(project, "locales/other.json", withTexts("other", ["Cancel"]));
      const api = await editorApi(page, () => openEditor(page, project, file.sourcePath));

      const saves = ["texts.s1", "texts.s2"];
      const [lower, cancel, price, percent, percentAgain, weight, placeholder] = [
        "texts.s3",
        "texts.s4",
        "texts.s5",
        "texts.s6",
        "texts.s7",
        "texts.s8",
        "texts.s9",
      ] as const;
      const cases: [ContentEditorAdvancedQueueFilter, string[]][] = [
        // Every copy, the first one too.
        [{ repetitions: "repeated" }, [...saves, percent, percentAgain]],
        [{ repetitions: "not_repeated" }, [lower, cancel, price, weight, placeholder]],
        [{ numbers: "only" }, [price, percent, percentAgain]],
        [{ numbers: "not_only" }, [...saves, lower, cancel, weight, placeholder]],
        [
          { repetitions: "not_repeated", numbers: "not_only" },
          [lower, cancel, weight, placeholder],
        ],
      ];
      for (const [filter, expected] of cases) {
        await expectShown(page, await applyFilter(page, filter), expected);
        expect(advancedInUrl(page)).toEqual(filter);
      }

      expect(
        await apiKeys(api, {
          sourcePath: "*",
          queueAdvanced: JSON.stringify({ repetitions: "repeated" }),
        }),
      ).toEqual(["other.s1", ...saves, cancel, percent, percentAgain]);
    },
    TIMEOUT,
  );

  // @journey editor.find.inline-tags
  // @journey editor.find.sort.inline-tags
  it(
    "finds strings with tags in their text, and sorts by how many there are",
    async () => {
      const { page, identity } = await signIn();
      const strings = withTexts("texts", [
        "Save",
        "<b>Save</b> now",
        "Dear {name}, 1 < 2",
        'Read <a href="/guide">the <i>guide</i></a>',
        "One<br/>two",
        "\u001eHLHTPH_AB12_0\u001fHidden\u001eHLHTPH_AB12_1\u001f",
      ]);
      const [plain, bold, placeholder, link, lineBreak, formatting] = strings.map(({ key }) => key);
      const { project, file } = await provisionFilterFixture(identity, strings);
      await openEditor(page, project, file.sourcePath);

      const tagged = [bold!, link!, lineBreak!, formatting!];
      for (const [inlineTags, expected] of [
        ["without", [plain!, placeholder!]],
        ["with", tagged],
      ] as const) {
        await expectShown(page, await applyFilter(page, { inlineTags }), expected.toSorted());
        expect(advancedInUrl(page)).toEqual({ inlineTags });
      }

      // The order goes on inside the filter, and strings with as many tags keep the file's order.
      const sortBy = async (sort: "inline_tags_desc" | "inline_tags_asc") => {
        await page
          .getByRole("button", { name: uiText(contentEditorViewMenuMessages.triggerAria) })
          .click({ timeout: UI_TIMEOUT });
        const [response] = await Promise.all([
          page.waitForResponse(
            (candidate) =>
              queueRequestMatches(candidate.url(), { advanced: { inlineTags: "with" } }) &&
              new URL(candidate.url()).searchParams.get("queueSort") === sort,
            { timeout: UI_TIMEOUT },
          ),
          page
            .getByRole("combobox", { name: uiText(viewToolbarMessages.orderingLabel) })
            .selectOption(sort),
        ]);
        await page.keyboard.press("Escape");
        return (await readWholeQueue(page, response)).segments.map(({ key }) => key);
      };
      expect(await sortBy("inline_tags_desc")).toEqual([link, bold, formatting, lineBreak]);
      expect(await sortBy("inline_tags_asc")).toEqual([lineBreak, bold, formatting, link]);
    },
    TIMEOUT,
  );

  // @journey editor.find.advanced.link
  it(
    "stops at the label limit and survives a label that no string has any more",
    async () => {
      const { page, identity } = await signIn();
      const limit = contentEditorAdvancedQueueFilterLabelLimit;
      const tag = (index: number) => `t${String(index + 1).padStart(2, "0")}`;
      // One label more than the filter takes, each on its own string.
      const strings = plainStrings("limit", limit + 1, (index) => [tag(index)]);
      const { project, file, seed } = await provisionFilterFixture(identity, strings);
      await openEditor(page, project, file.sourcePath);

      const asked: URL[] = [];
      const record = (request: Request) => {
        const url = new URL(request.url());
        if (url.pathname.endsWith(QUEUE_PATH)) asked.push(url);
      };
      page.on("request", record);
      try {
        const chosen = Array.from({ length: limit }, (_, index) => tag(index));
        const filter: ContentEditorAdvancedQueueFilter = {
          includeLabelMode: "include_any",
          includeLabelIds: chosen,
        };
        let full: ReturnType<typeof waitForQueue> | undefined;
        await queueFilterField(page, fieldMessages.labels, async () => {
          const label = (index: number) =>
            page.getByRole("menuitemcheckbox", { name: tag(index), exact: true });
          for (let index = 0; index < limit; index += 1) {
            // Ticking them all takes longer than the wait for one answer.
            if (index === limit - 1) full = waitForQueue(page, { advanced: filter });
            if ((await label(index).getAttribute("aria-checked")) !== "true") {
              await label(index).click();
            }
          }
          await page
            .getByText(uiText(filterMessages.labelSelectionLimit, { count: limit }), {
              exact: true,
            })
            .waitFor();
          // One more is not taken.
          await label(limit).click();
          expect(await label(limit).getAttribute("aria-checked")).toBe("false");
        });
        await expectShown(page, await full!, expectedKeys(seed, filter));
        const sizes = asked
          .map((url) => url.searchParams.get("queueAdvanced"))
          .filter((raw): raw is string => Boolean(raw))
          .map(
            (raw) =>
              (JSON.parse(raw) as ContentEditorAdvancedQueueFilter).includeLabelIds?.length ?? 0,
          );
        expect(Math.max(...sizes)).toBe(limit);
      } finally {
        page.off("request", record);
      }

      // A link with more labels than the limit asks for the first fifty only.
      const many = Array.from({ length: limit + 1 }, (_, index) => tag(index));
      const capped = waitForQueue(page, {
        advanced: { includeLabelMode: "include_any", includeLabelIds: many.slice(0, limit) },
      });
      await page.goto(
        filteredUrl(project, file.sourcePath, {
          queueAdvanced: JSON.stringify({ includeLabelMode: "include_any", includeLabelIds: many }),
        }),
        { waitUntil: "domcontentloaded" },
      );
      await readQueue(await capped);

      // The label goes from every string after it was put in the filter: the link still opens,
      // shows the label as a chip with no strings, and taking the chip off shows them all again.
      const gone = tag(0);
      const tagged: ContentEditorAdvancedQueueFilter = { includeLabelIds: [gone] };
      const before = waitForQueue(page, { advanced: tagged });
      await page.goto(
        filteredUrl(project, file.sourcePath, { queueAdvanced: JSON.stringify(tagged) }),
        { waitUntil: "domcontentloaded" },
      );
      await expectShown(page, await before, expectedKeys(seed, tagged));
      await db.execute(
        sql`update project_translation_keys set tags = array_remove(tags, ${gone}) where project_id = ${project.projectId}`,
      );
      const after = waitForQueue(page, { advanced: tagged });
      await page.reload({ waitUntil: "domcontentloaded" });
      await expectShown(page, await after, []);
      const chip = removeFilterButton(page, fieldMessages.labels);
      await chip.waitFor();
      // Every string is back: one more than the editor's first page of fifty holds. The editor
      // reads the next page when the list nears its end, which these rows may not reach, so the
      // last one can wait behind Load more.
      const all = seed.map((string) => string.key).sort();
      const cleared = waitForQueue(page, {});
      const rest = waitForQueue(page, { offset: limit });
      await chip.click();
      const shown = await readWholeQueue(page, await cleared);
      expect(keysOf(shown)).toEqual(all);
      expect(shown.pagination?.totalCount).toBe(all.length);
      const loadMore = page.getByRole("button", {
        name: uiText(stringListMessages.loadMore),
      });
      const allLoaded = page.getByText(
        uiText(stringListMessages.paginationSummary, { count: all.length, more: "" }),
        { exact: true },
      );
      await loadMore.or(allLoaded).first().waitFor({ timeout: UI_TIMEOUT });
      if (await loadMore.isVisible()) await loadMore.click();
      await readQueue(await rest);
      await expectLoadedCount(page, all.length);
    },
    TIMEOUT,
  );

  // @journey editor.find.advanced.many
  it(
    "pages through a big result with the right count",
    async () => {
      const { page, identity } = await signIn();
      const BIG = 5_000;
      const { project } = await provisionFilterFixture(identity, []);
      const sourcePath = "locales/big.json";
      // Five thousand strings with the label, and a few without it.
      const strings: FilterSeedString[] = [
        ...plainStrings("big", BIG, () => ["bulk"]),
        ...plainStrings("loose", 10),
      ];
      await seedManyPlainStrings(project, sourcePath, strings);
      await openEditor(page, project, sourcePath);

      const filter: ContentEditorAdvancedQueueFilter = { includeLabelIds: ["bulk"] };
      // The editor reads the next page by itself while its last rows are near the end of the
      // list, so every read of the filter is recorded, by offset, from before it is applied.
      const reads = new Map<number, Promise<QueuePage>>();
      const record = (response: Response) => {
        if (response.request().method() !== "GET") return;
        const offset = Number(new URL(response.url()).searchParams.get("offset") ?? 0);
        if (queueRequestMatches(response.url(), { advanced: filter, offset })) {
          reads.set(offset, readQueue(response));
        }
      };
      page.on("response", record);
      try {
        const first = await readQueue(await applyFilter(page, filter));
        expect(first.pagination).toMatchObject({ offset: 0, totalCount: BIG, hasMore: true });
        const limit = first.pagination!.limit;
        expect(first.segments).toHaveLength(limit);
        expect(first.segments.every((segment) => segment.key.startsWith("big."))).toBe(true);

        /** The pages read so far, each right after the one before, and the count shows them. */
        const expectPagesShown = async () => {
          const offsets = [...reads.keys()].sort((a, b) => a - b);
          expect(offsets).toEqual(offsets.map((_, index) => index * limit));
          const shown = uiText(stringListMessages.paginationSummary, {
            count: offsets.length * limit,
            more: "+",
          });
          expect(await page.getByText(shown, { exact: true }).count()).toBe(1);
          return offsets.length;
        };
        let pages = 0;
        await vi.waitFor(async () => {
          pages = await expectPagesShown();
        }, SAVED);
        if (pages === 1) {
          await page.getByRole("button", { name: uiText(stringListMessages.loadMore) }).click();
          await vi.waitFor(() => expect(reads.has(limit)).toBe(true), SAVED);
        }

        const second = await reads.get(limit)!;
        expect(second.pagination).toMatchObject({ offset: limit, totalCount: BIG, hasMore: true });
        expect(second.segments.every((segment) => segment.key.startsWith("big."))).toBe(true);
        const firstKeys = new Set(keysOf(first));
        expect(keysOf(second).some((key) => firstKeys.has(key))).toBe(false);

        // Load more reads one page past what is loaded, and the count follows it.
        await vi.waitFor(async () => {
          pages = await expectPagesShown();
        }, SAVED);
        await page.getByRole("button", { name: uiText(stringListMessages.loadMore) }).click();
        await vi.waitFor(async () => {
          expect(await expectPagesShown()).toBeGreaterThan(pages);
        }, SAVED);
      } finally {
        page.off("response", record);
      }
    },
    TIMEOUT,
  );
});
