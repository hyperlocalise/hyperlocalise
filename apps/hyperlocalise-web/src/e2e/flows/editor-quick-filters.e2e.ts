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

import { eq } from "drizzle-orm";
import type { Page, Request, Response } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { languagePickerMessages } from "../../packages/content-editor/opening-files/language-picker.messages";
import { projectFileCatWorkspaceMessages as workspaceMessages } from "@/components/content-editor/project-file/project-file-content-editor-workspace.messages";
import {
  contentEditorAdvancedFilterMessages,
  contentEditorQueueFilterQualifierMessages,
} from "@/packages/content-editor/filtering-strings/advanced-filter.messages";
import { contentEditorQueueEmptyStateMessages as emptyStateMessages } from "@/packages/content-editor/filtering-strings/no-strings.messages";
import { contentEditorQueueFilterCategoryMessages as categoryMessages } from "@/packages/content-editor/filtering-strings/filter-categories.messages";
import { contentEditorTagSearchMessages as tagMessages } from "@/packages/content-editor/filtering-strings/tag-search.messages";
import { contentEditorTranslatedByMessages } from "@/packages/content-editor/filtering-strings/translated-by.messages";
import { contentEditorViewMenuMessages } from "../../packages/content-editor/using-toolbar/view-menu.messages";
import { contentEditorOverflowMenuMessages } from "../../packages/content-editor/using-toolbar/more-menu.messages";
import { contentEditorBulkBarMessages } from "../../packages/content-editor/changing-selected-strings/bulk-actions.messages";
import { contentEditorSegmentActionsMessages } from "../../packages/content-editor/changing-strings/string-actions.messages";
import { contentEditorExportDialogMessages } from "../../packages/content-editor/importing-and-exporting/export-dialog.messages";
import { stringsToolbarMessages } from "../../packages/content-editor/using-toolbar/strings-toolbar.messages";
import { bulkActionMessages } from "../../packages/content-editor/changing-selected-strings/bulk-actions.messages";
import { nearbyStringsMessages } from "../../packages/content-editor/browsing-strings/nearby-strings.messages";
import { contentEditorRowSizeMessages } from "../../packages/content-editor/choosing-row-size/row-size.messages";
import { stringListMessages } from "../../packages/content-editor/browsing-strings/string-list.messages";
import { listSizeMessages } from "../../packages/content-editor/filtering-strings/list-size.messages";
import { filterNameMessages } from "../../packages/content-editor/filtering-strings/filter-names.messages";
import { writtenByMessages } from "@/components/ui/written-by.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import {
  nothingFoundFilterTitles,
  nothingFoundMessages,
  nothingFoundTitles,
} from "@/components/ui/nothing-found.messages";
import { db, schema } from "@/lib/database/client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import {
  compactAdvancedQueueFilter,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { isValidLabelId } from "@/lib/projects/content-editor/label-id";
import {
  translatedByJobQualifier,
  translatedByMemberQualifier,
} from "@/lib/projects/translations/translated-by-qualifier";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsIdentity,
  loginWithRole,
  provisionWorkspaceIdentity,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { captureClipboard, readCapturedClipboard } from "../helpers/clipboard";
import { plainStrings, seedManyPlainStrings } from "../helpers/advanced-filter-fixture";
import {
  chooseStringAction,
  contentEditorUrl,
  editorRow,
  filterQueue,
  openContentEditor,
  openFileFromFilesPanel,
  openRow,
  readTranslations,
  saveDraft,
  SAVED,
  tickRows,
  typeTranslation,
  provisionEditorFixture,
} from "../helpers/content-editor-fixture";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { readPlaywrightDownload } from "../helpers/project-files";
import {
  buildQuickSeed,
  expectedQuickKeys,
  FRENCH,
  GERMAN,
  provisionQuickFilterFixture,
  QUICK_JOB_TITLE,
  searchedQuickKeys,
  seedQuickFile,
  sortedQuickKeys,
  SOURCE_WORD,
  TRANSLATION_WORD,
  type QuickFilter,
  type QuickLocale,
  type QuickSeedString,
  type QuickSort,
} from "../helpers/quick-filter-fixture";
import { errorAlerts } from "../helpers/alerts";
import { pickViewIcon, savedView, viewForm } from "../helpers/saved-views";
import { uiText } from "../helpers/ui-text";
import { clearFilters, removeFilterButton } from "../helpers/editor-filters";

const TIMEOUT = 240_000;
/** The table of quick filters picks some twenty filters from the menu. */
const TABLE_TIMEOUT = 600_000;
const UI_TIMEOUT = 30_000;
const QUEUE_PATH = "/files/detail/cat/queue";

type QueueSegment = { key: string };
type QueuePage = {
  segments: QueueSegment[];
  pagination?: { offset: number; limit: number; totalCount: number; hasMore: boolean };
};

/** What one read of the queue asked for. Fields left out must be absent from the request. */
type QueueAsk = {
  locale?: QuickLocale;
  sourcePath?: string;
  queueFilter?: QuickFilter;
  qualifier?: string;
  sort?: QuickSort;
  search?: string;
  /** The tags of the search box, which the editor sends as the advanced filter's labels. */
  tags?: string[];
  /** The other fields of the filter menu that are on beside the quick filter. */
  advanced?: ContentEditorAdvancedQueueFilter;
  offset?: number;
};

function queueRequestMatches(url: string, ask: QueueAsk) {
  const parsed = new URL(url);
  if (!parsed.pathname.endsWith(QUEUE_PATH)) return false;
  const params = parsed.searchParams;
  const raw = params.get("queueAdvanced");
  const advanced = raw ? (JSON.parse(raw) as ContentEditorAdvancedQueueFilter) : undefined;
  const asked = compactAdvancedQueueFilter({ ...ask.advanced, includeLabelIds: ask.tags });
  const expected = Object.keys(asked).length > 0 ? asked : undefined;
  return (
    isDeepStrictEqual(advanced, expected) &&
    params.get("targetLocale") === (ask.locale ?? FRENCH) &&
    (ask.sourcePath === undefined || params.get("sourcePath") === ask.sourcePath) &&
    (params.get("search")?.trim() || undefined) === ask.search &&
    (params.get("queueFilter") || "all") === (ask.queueFilter ?? "all") &&
    (params.get("queueFilterQualifier") || undefined) === ask.qualifier &&
    (params.get("queueSort") || "file_order") === (ask.sort ?? "file_order") &&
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
 * Every row of the read the editor made, in order, past its first page: the editor reads a page
 * at a time, so the rest is read here with the editor's own address and token.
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
  return queue.segments.map((segment) => segment.key);
}

/** The count under the list once the editor has read every row it shows. */
async function expectLoadedCount(page: Page, count: number) {
  await page
    .getByText(uiText(stringListMessages.paginationSummary, { count, more: "" }), { exact: true })
    .waitFor({ timeout: UI_TIMEOUT });
}

function rows(page: Page) {
  return page.locator("[data-segment-row]");
}

/** The source text of every seeded key, to find a key's row on the page. */
const sourceByKey = new Map(
  [...buildQuickSeed(), ...buildQuickSeed("other")].map((string) => [
    string.key,
    string.sourceText,
  ]),
);

/**
 * The text of every row the list renders, in list order. The list is virtual, so it is scrolled
 * from top to bottom and each row is read while it is on screen.
 */
async function renderedRowTexts(page: Page) {
  return page.evaluate(async () => {
    const first = document.querySelector("[data-segment-row]");
    let scroller = first?.parentElement ?? null;
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) {
      scroller = scroller.parentElement;
    }
    if (!scroller) return [];
    const frame = () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    const seen = new Map<number, string>();
    scroller.scrollTop = 0;
    await frame();
    for (let step = 0; step < 500; step += 1) {
      for (const item of scroller.querySelectorAll<HTMLElement>("[data-index]")) {
        const row = item.querySelector<HTMLElement>("[data-segment-row]");
        if (row) seen.set(Number(item.dataset.index), row.innerText);
      }
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1) break;
      scroller.scrollTop += Math.max(1, Math.floor(scroller.clientHeight * 0.8));
      await frame();
    }
    scroller.scrollTop = 0;
    return [...seen.entries()].sort(([a], [b]) => a - b).map(([, text]) => text);
  });
}

/** The list renders exactly these keys' rows, in this order. */
async function expectRendered(page: Page, expected: readonly string[]) {
  const sources = expected.map((key) => {
    const source = sourceByKey.get(key);
    if (!source) throw new Error(`No seeded source text for ${key}`);
    return source;
  });
  await vi.waitFor(async () => {
    const texts = await renderedRowTexts(page);
    expect(texts).toHaveLength(sources.length);
    sources.forEach((source, index) => expect(texts[index], `row ${index + 1}`).toContain(source));
  }, SAVED);
}

/** The list shows exactly these keys, in this order: the server's rows, the count, no row more. */
/**
 * The rows on the page are these keys. For a list the editor may serve from its query cache,
 * such as the unfiltered list again after a filter comes off, where no request is sent.
 */
async function expectShownOnPage(page: Page, expected: string[]) {
  await expectLoadedCount(page, expected.length);
  await expectRendered(page, expected);
}

async function expectShown(page: Page, response: Response, expected: string[]) {
  const queue = await readWholeQueue(page, response);
  expect(keysOf(queue)).toEqual(expected);
  expect(queue.pagination?.totalCount).toBe(expected.length);
  if (expected.length > 0) {
    await expectLoadedCount(page, expected.length);
    await expectRendered(page, expected);
  } else {
    await vi.waitFor(async () => expect(await rows(page).count()).toBe(0), SAVED);
  }
  return queue;
}

/** The source texts of these keys, for finding their rows. */
function sourcesOf(seed: readonly QuickSeedString[], keys: readonly string[]) {
  return keys.map((key) => seed.find((string) => string.key === key)!.sourceText);
}

function stringAt(seed: readonly QuickSeedString[], position: number) {
  return seed.find((string) => string.position === position)!;
}

async function signIn() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginWithRole(page, "localization_manager");
  return { page, identity };
}

/** Opens a seeded file in the editor and waits for its first, unfiltered page. */
async function openEditor(
  page: Page,
  project: NativeProjectFixture,
  sourcePath: string,
  locale: QuickLocale = FRENCH,
) {
  const [response] = await Promise.all([
    waitForQueue(page, { locale, sourcePath }),
    openContentEditor(page, project, sourcePath, undefined, locale),
  ]);
  return response;
}

/** The editor's address with these parameters, as a shared link or a reload carries them. */
function editorUrlWith(
  project: NativeProjectFixture,
  sourcePath: string,
  params: Record<string, string>,
  locale: QuickLocale = FRENCH,
) {
  const url = new URL(contentEditorUrl(project, sourcePath, undefined, locale));
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  return url.toString();
}

/**
 * Picks an option of one category of the filter menu, then closes the menu. The category's name
 * is followed by a count while one of its options is on, so it is matched by its start.
 */
async function pickFilter(page: Page, category: MessageDescriptor, option: string) {
  await filterQueue(page, category, option);
}

/** A quick filter as a person picks it: the category it sits in and the option's label. */
type MenuPick = { category: MessageDescriptor; option: string };

const STATUS = categoryMessages.status;
const ANY_OPTION = uiText(categoryMessages.any);

function statusPick(message: MessageDescriptor): MenuPick {
  return { category: STATUS, option: uiText(message) };
}

/** Picks a quick filter and returns the queue the editor read for it. */
async function applyQuickFilter(page: Page, pick: MenuPick, ask: QueueAsk) {
  const [response] = await Promise.all([
    waitForQueue(page, ask),
    pickFilter(page, pick.category, pick.option),
  ]);
  return response;
}

/**
 * Turns the filter off: picking the option that is on again shows every string. The editor read
 * the unfiltered list when it opened and may show it from its cache, so check the page with
 * `expectShownOnPage`.
 */
async function clearQuickFilter(page: Page, pick: MenuPick) {
  await pickFilter(page, pick.category, pick.option);
  await vi.waitFor(
    () => expect(new URL(page.url()).searchParams.has("queueFilter")).toBe(false),
    SAVED,
  );
}

/** Chooses a sort in the display menu and returns the queue the editor read for it. */
async function applySort(page: Page, sort: QuickSort, ask: Omit<QueueAsk, "sort"> = {}) {
  await page
    .getByRole("button", { name: uiText(contentEditorViewMenuMessages.triggerAria) })
    .click({ timeout: UI_TIMEOUT });
  const select = page.getByRole("combobox", { name: uiText(viewToolbarMessages.orderingLabel) });
  const [response] = await Promise.all([
    waitForQueue(page, { ...ask, sort }),
    select.selectOption(sort),
  ]);
  await page.keyboard.press("Escape");
  return response;
}

function searchBox(page: Page) {
  return page.getByLabel(uiText(stringsToolbarMessages.searchAria));
}

/** Switches the editor's language with the picker in its header. */
async function switchLanguage(page: Page, locale: QuickLocale) {
  await page.getByLabel(uiText(languagePickerMessages.targetLocaleAriaLabel)).click();
  await page
    .getByRole("option")
    .filter({ hasText: formatLocaleDisplayName({ formatMessage: (m) => uiText(m) }, locale) })
    .first()
    .click();
}

/** The row the editor has open. */
function focusedRow(page: Page) {
  return page.locator("[data-segment-row][data-focused]");
}

/** Records every queue read the page makes, to check what it never asked for. */
function recordQueueReads(page: Page) {
  const asked: URL[] = [];
  const record = (request: Request) => {
    const url = new URL(request.url());
    if (url.pathname.endsWith(QUEUE_PATH)) asked.push(url);
  };
  page.on("request", record);
  return { asked, stop: () => page.off("request", record) };
}

type QuickFilterCase = {
  name: string;
  filter: QuickFilter;
  pick: MenuPick;
  qualifier?: string;
};

function quickFilterCases(jobId: string): QuickFilterCase[] {
  return [
    {
      name: "untranslated",
      filter: "untranslated",
      pick: statusPick(filterNameMessages.filterUntranslated),
    },
    {
      name: "needs review",
      filter: "needs_review",
      pick: statusPick(filterNameMessages.filterNeedsReview),
    },
    { name: "reviewed", filter: "reviewed", pick: statusPick(filterNameMessages.filterReviewed) },
    {
      name: "source changed",
      filter: "source_changed",
      pick: statusPick(filterNameMessages.filterSourceChanged),
    },
    {
      name: "has issues",
      filter: "has_issues",
      pick: { category: categoryMessages.queries, option: ANY_OPTION },
    },
    {
      name: "QA issues",
      filter: "qa_issues",
      pick: { category: contentEditorAdvancedFilterMessages.qaIssues, option: ANY_OPTION },
    },
    {
      name: "machine translated",
      filter: "machine_translated",
      pick: { category: filterNameMessages.filterMachineTranslated, option: ANY_OPTION },
    },
    {
      name: "machine translated by an agent",
      filter: "machine_translated",
      qualifier: "agent",
      pick: {
        category: filterNameMessages.filterMachineTranslated,
        option: uiText(contentEditorQueueFilterQualifierMessages.agent),
      },
    },
    {
      name: "machine translated by import",
      filter: "machine_translated",
      qualifier: "import",
      pick: {
        category: filterNameMessages.filterMachineTranslated,
        option: uiText(writtenByMessages.import),
      },
    },
    {
      name: "any origin",
      filter: "origin",
      pick: { category: filterNameMessages.filterOrigin, option: ANY_OPTION },
    },
    {
      name: "origin translation memory",
      filter: "origin",
      qualifier: "memory",
      pick: {
        category: filterNameMessages.filterOrigin,
        option: uiText(writtenByMessages.memory),
      },
    },
    {
      name: "translated by the agent",
      filter: "translated_by",
      qualifier: "agent",
      pick: {
        category: filterNameMessages.filterTranslatedBy,
        option: uiText(contentEditorTranslatedByMessages.agent),
      },
    },
    {
      name: "translated by a job",
      filter: "translated_by",
      qualifier: translatedByJobQualifier(jobId),
      pick: { category: filterNameMessages.filterTranslatedBy, option: QUICK_JOB_TITLE },
    },
    {
      name: "with comments",
      filter: "with_comments",
      pick: {
        category: contentEditorAdvancedFilterMessages.comments,
        option: uiText(categoryMessages.withComments),
      },
    },
    {
      name: "hidden",
      filter: "hidden",
      pick: {
        category: contentEditorAdvancedFilterMessages.visibility,
        option: uiText(filterNameMessages.filterHidden),
      },
    },
    {
      name: "not hidden",
      filter: "not_hidden",
      pick: {
        category: contentEditorAdvancedFilterMessages.visibility,
        option: uiText(filterNameMessages.filterNotHidden),
      },
    },
  ];
}

/** Which qualifier the seed reads for a picked qualifier: the author kind, not the job id. */
function seedQualifier(qualifier: string | undefined) {
  if (qualifier?.startsWith("job:")) return "job";
  if (qualifier?.startsWith("user:")) return "member";
  return qualifier;
}

const SORTS: readonly QuickSort[] = [
  "file_order_desc",
  "untranslated_first",
  "key_asc",
  "key_desc",
  "source_length_asc",
  "source_length_desc",
  "qa_issues_desc",
  "file_order",
];

/** Chooses each sort in turn, and checks the order of the list and the link. */
async function checkSorts(
  page: Page,
  seed: readonly QuickSeedString[],
  sorts: readonly QuickSort[],
) {
  for (const sort of sorts) {
    const expected = sortedQuickKeys(seed, sort);
    const response = await applySort(page, sort);
    try {
      await expectShown(page, response, expected);
    } catch (error) {
      throw new Error(`${sort}: ${String(error)}`, { cause: error });
    }
    expect(new URL(page.url()).searchParams.get("queueSort") ?? "file_order", sort).toBe(sort);
  }
}

describe("quick filters, search, sort and links in the editor", () => {
  useE2eBrowser();

  // @journey editor.find
  it(
    "shows exactly the expected strings for each quick filter",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed, jobId } = await provisionQuickFilterFixture(identity);
      const all = await openEditor(page, project, file.sourcePath);
      await expectShown(page, all, expectedQuickKeys(seed, "all"));

      for (const { name, filter, pick, qualifier } of quickFilterCases(jobId)) {
        const expected = expectedQuickKeys(seed, filter, FRENCH, seedQualifier(qualifier));
        // Every filter keeps some strings and leaves out others, so no row passes by accident.
        expect(expected.length, name).toBeGreaterThan(0);
        expect(expected.length, name).toBeLessThan(seed.length);
        // A filter adds to the ones that are on, so the one before it comes off first.
        await clearFilters(page);
        const response = await applyQuickFilter(page, pick, { queueFilter: filter, qualifier });
        try {
          await expectShown(page, response, expected);
        } catch (error) {
          throw new Error(`${name}: ${String(error)}`, { cause: error });
        }
        const params = new URL(page.url()).searchParams;
        expect(params.get("queueFilter"), name).toBe(filter);
        expect(params.get("queueFilterQualifier") ?? undefined, name).toBe(qualifier);
      }

      // "Translated by" a member: the menu names members by their display name, so the member is
      // chosen with a link, as a filter in the URL.
      const member = translatedByMemberQualifier(project.userId);
      const byMember = waitForQueue(page, { queueFilter: "translated_by", qualifier: member });
      await page.goto(
        editorUrlWith(project, file.sourcePath, {
          queueFilter: "translated_by",
          queueFilterQualifier: member,
        }),
        { waitUntil: "domcontentloaded" },
      );
      await expectShown(
        page,
        await byMember,
        expectedQuickKeys(seed, "translated_by", FRENCH, "member"),
      );

      // All in the same category drops the member; picking it again shows every string.
      const anyone: MenuPick = {
        category: filterNameMessages.filterTranslatedBy,
        option: ANY_OPTION,
      };
      await expectShown(
        page,
        await applyQuickFilter(page, anyone, { queueFilter: "translated_by" }),
        expectedQuickKeys(seed, "translated_by"),
      );
      await clearQuickFilter(page, anyone);
      await expectShownOnPage(page, expectedQuickKeys(seed, "all"));
      expect(new URL(page.url()).searchParams.has("queueFilter")).toBe(false);
    },
    TABLE_TIMEOUT,
  );

  // @journey editor.find.combine
  // @journey editor.find.exclude
  // @journey editor.undo.origin
  it(
    "combines a status with queries and origin, leaves out a label, and a link carries them all",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);

      const human = new Set(expectedQuickKeys(seed, "origin", FRENCH, "human"));
      const review = new Set(expectedQuickKeys(seed, "needs_review"));
      const queries = new Set(expectedQuickKeys(seed, "has_issues"));
      const byHuman = seed.map((string) => string.key).filter((key) => human.has(key));
      const inReview = byHuman.filter((key) => review.has(key));
      const withQueries = inReview.filter((key) => queries.has(key));
      const withoutLabel = withQueries.filter(
        (key) => !seed.find((string) => string.key === key)!.tags.includes("checkout"),
      );
      // Each filter takes some strings away and leaves some, so none passes by accident.
      expect(byHuman.length).toBeGreaterThan(inReview.length);
      expect(inReview.length).toBeGreaterThan(withQueries.length);
      expect(withQueries.length).toBeGreaterThan(withoutLabel.length);
      expect(withoutLabel.length).toBeGreaterThan(0);

      const origin: MenuPick = {
        category: filterNameMessages.filterOrigin,
        option: uiText(writtenByMessages.person),
      };
      await expectShown(
        page,
        await applyQuickFilter(page, origin, { queueFilter: "origin", qualifier: "human" }),
        byHuman,
      );
      // A status joins the origin instead of taking its place.
      const advanced: ContentEditorAdvancedQueueFilter = { origin: "human" };
      await expectShown(
        page,
        await applyQuickFilter(page, statusPick(filterNameMessages.filterNeedsReview), {
          queueFilter: "needs_review",
          advanced,
        }),
        inReview,
      );
      advanced.queries = "any";
      await expectShown(
        page,
        await applyQuickFilter(
          page,
          { category: categoryMessages.queries, option: ANY_OPTION },
          { queueFilter: "needs_review", advanced },
        ),
        withQueries,
      );
      const excluded: ContentEditorAdvancedQueueFilter = {
        ...advanced,
        excludeLabelMode: "exclude_any",
        excludeLabelIds: ["checkout"],
      };
      await expectShown(
        page,
        await applyQuickFilter(
          page,
          { category: categoryMessages.excludedLabels, option: "checkout" },
          { queueFilter: "needs_review", advanced: excluded },
        ),
        withoutLabel,
      );

      const again = waitForQueue(page, { queueFilter: "needs_review", advanced: excluded });
      await page.reload({ waitUntil: "domcontentloaded" });
      await expectShown(page, await again, withoutLabel);

      // Every filter has its own X in the row, and the others stay on.
      for (const field of [
        categoryMessages.status,
        categoryMessages.queries,
        filterNameMessages.filterOrigin,
        categoryMessages.excludedLabels,
      ]) {
        await removeFilterButton(page, field).waitFor();
      }
      const wider = waitForQueue(page, { queueFilter: "needs_review", advanced });
      await removeFilterButton(page, categoryMessages.excludedLabels).click();
      await expectShown(page, await wider, withQueries);
    },
    TIMEOUT,
  );

  // @journey editor.find.combine.statuses
  // @journey editor.find.combine.any
  // @journey editor.find.combine.clear
  it(
    "shows strings of several statuses, and strings that match any filter instead of all",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);

      const inFileOrder = (keep: (key: string) => boolean) =>
        seed.map((string) => string.key).filter(keep);
      const review = new Set(expectedQuickKeys(seed, "needs_review"));
      const reviewed = new Set(expectedQuickKeys(seed, "reviewed"));
      const tagged = new Set(
        seed.filter((string) => string.tags.includes("checkout")).map((string) => string.key),
      );

      await applyQuickFilter(page, statusPick(filterNameMessages.filterNeedsReview), {
        queueFilter: "needs_review",
      });
      // A second status joins the first instead of taking its place.
      const statuses: ContentEditorAdvancedQueueFilter = { statuses: ["needs_review", "reviewed"] };
      const translated = inFileOrder((key) => review.has(key) || reviewed.has(key));
      expect(translated.length).toBeLessThan(seed.length);
      await expectShown(
        page,
        await applyQuickFilter(page, statusPick(filterNameMessages.filterReviewed), {
          advanced: statuses,
        }),
        translated,
      );
      // One filter has nothing to match with, however many statuses it holds.
      const match = (message: MessageDescriptor) =>
        page.getByRole("button", {
          name: uiText(viewToolbarMessages.changeFilterMatch, { match: uiText(message) }),
          exact: true,
        });
      expect(await match(viewToolbarMessages.matchAllFilters).count()).toBe(0);

      const label: MenuPick = { category: categoryMessages.labels, option: "checkout" };
      const all: ContentEditorAdvancedQueueFilter = {
        ...statuses,
        includeLabelMode: "include_any",
        includeLabelIds: ["checkout"],
      };
      const allKeys = inFileOrder((key) => translated.includes(key) && tagged.has(key));
      const anyKeys = inFileOrder((key) => translated.includes(key) || tagged.has(key));
      expect(allKeys.length).toBeLessThan(tagged.size);
      expect(anyKeys.length).toBeGreaterThan(translated.length);
      await expectShown(page, await applyQuickFilter(page, label, { advanced: all }), allKeys);

      await match(viewToolbarMessages.matchAllFilters).click();
      const anyRead = waitForQueue(page, { advanced: { ...all, match: "any" } });
      await page
        .getByRole("menuitemradio", {
          name: uiText(viewToolbarMessages.matchAnyFilter),
          exact: true,
        })
        .click();
      await expectShown(page, await anyRead, anyKeys);

      // A search still narrows what any of the filters keeps.
      const found = new Set(searchedQuickKeys(seed, SOURCE_WORD));
      const both = anyKeys.filter((key) => found.has(key));
      expect(both.length).toBeGreaterThan(0);
      expect(both.length).toBeLessThan(found.size);
      const searched = waitForQueue(page, {
        advanced: { ...all, match: "any" },
        search: SOURCE_WORD,
      });
      await searchBox(page).fill(SOURCE_WORD);
      await expectShown(page, await searched, both);

      // The link keeps the match, and taking a filter off leaves nothing to match.
      const again = waitForQueue(page, {
        advanced: { ...all, match: "any" },
        search: SOURCE_WORD,
      });
      await page.reload({ waitUntil: "domcontentloaded" });
      await expectShown(page, await again, both);
      await match(viewToolbarMessages.matchAnyFilter).waitFor();
      const left = waitForQueue(page, { advanced: statuses, search: SOURCE_WORD });
      await removeFilterButton(page, categoryMessages.labels).click();
      await expectShown(
        page,
        await left,
        translated.filter((key) => found.has(key)),
      );
      expect(await match(viewToolbarMessages.matchAnyFilter).count()).toBe(0);

      // The shortcut works from inside the search box too, and leaves the search as it is.
      const cleared = waitForQueue(page, { search: SOURCE_WORD });
      await searchBox(page).press("Alt+Shift+F");
      await expectShown(
        page,
        await cleared,
        inFileOrder((key) => found.has(key)),
      );
      expect(await searchBox(page).inputValue()).toBe(SOURCE_WORD);
    },
    TIMEOUT,
  );

  // @journey editor.type.leave
  it(
    "keeps unsaved and skipped rows in the browser only",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);
      const reads = recordQueueReads(page);

      try {
        // Typed and not saved: the row is under Unsaved, which the server never hears of.
        const typed = stringAt(seed, 2);
        await typeTranslation(page, editorRow(page, typed.sourceText), "Brouillon non enregistré");
        await pickFilter(page, STATUS, uiText(filterNameMessages.filterUnsaved));
        await vi.waitFor(async () => {
          expect(await rows(page).count()).toBe(1);
          expect(await rows(page).first().textContent()).toContain(typed.sourceText);
        }, SAVED);
        // Picking it again shows every string.
        await pickFilter(page, STATUS, uiText(filterNameMessages.filterUnsaved));
        await expectLoadedCount(page, seed.length);

        // Skip the 4th string, an untranslated one.
        const skipped = stringAt(seed, 4);
        expect(skipped.states[FRENCH]).toBe("none");
        expect(skipped.hidden).toBe(false);
        await tickRows(page, [skipped.sourceText]);
        await page
          .getByRole("button", { name: uiText(bulkActionMessages.bulkSkip), exact: true })
          .click();
        // Skip clears the ticks, which takes the bulk bar (and its Done) away: Select turns the
        // selection mode off.
        const select = page.getByRole("button", {
          name: uiText(contentEditorBulkBarMessages.select),
          exact: true,
        });
        await vi.waitFor(async () => {
          expect(await select.getAttribute("aria-pressed")).toBe("true");
        }, SAVED);
        await select.click();
        await pickFilter(page, STATUS, uiText(filterNameMessages.filterSkipped));
        await vi.waitFor(async () => {
          expect(await rows(page).count()).toBe(1);
          expect(await rows(page).first().textContent()).toContain(skipped.sourceText);
        }, SAVED);
        await pickFilter(page, STATUS, uiText(filterNameMessages.filterSkipped));
        await expectLoadedCount(page, seed.length);

        const clientOnly = reads.asked.filter((url) =>
          ["unsaved", "skipped"].includes(url.searchParams.get("queueFilter") ?? ""),
        );
        expect(clientOnly).toEqual([]);
        expect(new URL(page.url()).searchParams.has("queueFilter")).toBe(false);
      } finally {
        reads.stop();
      }

      // Neither survives a reload: the draft was never saved, and Skip is for this visit only.
      page.once("dialog", (dialog) => void dialog.accept());
      const reread = waitForQueue(page, {});
      await page.reload({ waitUntil: "domcontentloaded" });
      await expectShown(page, await reread, expectedQuickKeys(seed, "all"));
      expect((await readTranslations(project.projectId, FRENCH))[stringAt(seed, 2).key]?.text).toBe(
        stringAt(seed, 2).frenchText,
      );
      for (const filter of [filterNameMessages.filterUnsaved, filterNameMessages.filterSkipped]) {
        await pickFilter(page, STATUS, uiText(filter));
        await vi.waitFor(async () => expect(await rows(page).count()).toBe(0), SAVED);
        await pickFilter(page, STATUS, uiText(filter));
        await expectLoadedCount(page, seed.length);
      }
    },
    TIMEOUT,
  );

  // @journey editor.find.sort
  it(
    "orders the list by each sort",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);

      await checkSorts(page, seed, SORTS);
      // The sorts are not all the same order, so each one was checked on its own.
      expect(sortedQuickKeys(seed, "key_asc")).not.toEqual(sortedQuickKeys(seed, "file_order"));
      expect(sortedQuickKeys(seed, "untranslated_first")).not.toEqual(
        sortedQuickKeys(seed, "file_order"),
      );
    },
    TIMEOUT,
  );

  // @journey editor.find.sort.text
  it(
    "orders the list by the source and the translation, from A to Z and back",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);

      await checkSorts(page, seed, [
        "source_text_asc",
        "source_text_desc",
        "target_text_asc",
        "target_text_desc",
      ]);

      // A third of the strings have no French, and they come last both ways.
      const untranslated = expectedQuickKeys(seed, "all").filter(
        (key) => !seed.find((string) => string.key === key)?.frenchText,
      );
      expect(untranslated).toHaveLength(10);
      for (const sort of ["target_text_asc", "target_text_desc"] as const) {
        expect(sortedQuickKeys(seed, sort).slice(-10), sort).toEqual(untranslated);
      }
    },
    TIMEOUT,
  );

  // @journey editor.find.sort.length
  it(
    "orders the list by the length of the translation, with untranslated strings last",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);

      await checkSorts(page, seed, ["target_length_asc", "target_length_desc"]);

      const longest = sortedQuickKeys(seed, "target_length_desc")[0];
      expect(seed.find((string) => string.key === longest)?.frenchText).toBe("Voir le panier 17");
    },
    TIMEOUT,
  );

  // @journey editor.find.search
  it(
    "searches source text, translation and key from /, and clearing restores the list",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);

      // `/` focuses the search box from anywhere outside a text field.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press("/");
      const search = searchBox(page);
      await vi.waitFor(async () => {
        expect(await search.evaluate((element) => element === document.activeElement)).toBe(true);
      }, SAVED);

      const cases = [
        // Source text, in any case.
        SOURCE_WORD.toUpperCase(),
        // French translations only.
        TRANSLATION_WORD,
        // A key only.
        stringAt(seed, 11).key.split(".").at(-1)!,
      ];
      for (const text of cases) {
        const expected = searchedQuickKeys(seed, text);
        expect(expected.length, text).toBeGreaterThan(0);
        expect(expected.length, text).toBeLessThan(seed.length);
        const response = waitForQueue(page, { search: text });
        await search.fill(text);
        await expectShown(page, await response, expected);
        expect(new URL(page.url()).searchParams.get("search")).toBe(text);
      }
      // The translation word is in no source text or key: the translation matched.
      const byTranslation = new Set(searchedQuickKeys(seed, TRANSLATION_WORD));
      for (const string of seed.filter((s) => byTranslation.has(s.key))) {
        expect(string.sourceText.toLowerCase()).not.toContain(TRANSLATION_WORD);
        expect(string.key).not.toContain(TRANSLATION_WORD);
      }

      // The unfiltered list was read when the editor opened and may come from the cache.
      await search.fill("");
      await expectShownOnPage(page, expectedQuickKeys(seed, "all"));
      expect(new URL(page.url()).searchParams.has("search")).toBe(false);

      // No match: an empty list with the search's own message, not a spinner.
      const none = waitForQueue(page, { search: "zzqx-nothing" });
      await search.fill("zzqx-nothing");
      await expectShown(page, await none, []);
      await page
        .getByText(uiText(nothingFoundTitles.strings, { query: "zzqx-nothing" }), { exact: true })
        .waitFor();
      expect(await page.getByLabel(uiText(stringListMessages.loadingSegmentsAria)).count()).toBe(0);
    },
    TIMEOUT,
  );

  // @journey editor.find.search > editor.find.search.marked
  it(
    "marks the words a search found in the source, translation and key, and shows a match in the context",
    async () => {
      const { page, identity } = await signIn();
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "receipt.title", sourceText: "Your order", text: "Votre commande" },
        { key: "cart.pay", sourceText: "Print the receipt", text: "Imprimer" },
        {
          key: "cart.total",
          sourceText: "Total",
          text: "Somme",
          context: "The last line of the receipt, in bold",
        },
        { key: "cart.empty", sourceText: "Empty", text: "Vide" },
      ]);
      await openContentEditor(page, project, file.sourcePath);
      const row = (source: string) => editorRow(page, source);
      const marks = (source: string) => row(source).locator("mark");
      await row("Empty").waitFor({ state: "visible", timeout: UI_TIMEOUT });
      expect(await page.locator("[data-segment-row] mark").count()).toBe(0);

      await searchBox(page).fill("Receipt");
      await row("Empty").waitFor({ state: "detached", timeout: UI_TIMEOUT });
      // The key and the source text have the word as it is written there, in any case.
      for (const [source, word] of [
        ["Your order", "receipt"],
        ["Print the receipt", "receipt"],
        ["Total", "receipt"],
      ] as const) {
        await marks(source).first().waitFor({ state: "visible", timeout: UI_TIMEOUT });
        const found = await marks(source).allInnerTexts();
        expect(
          found.every((text) => text === word),
          `${source}: ${found.join(", ")}`,
        ).toBe(true);
      }
      // Nothing else in the row has the word, so the row shows the part of the context that does.
      await row("Total")
        .getByText("line of the receipt")
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT });

      await searchBox(page).fill("commande");
      await row("Print the receipt").waitFor({ state: "detached", timeout: UI_TIMEOUT });
      // The open row marks it in its text box, which draws its text by itself.
      await row("Your order")
        .locator('mark, [class*="bg-search-match"]')
        .filter({ hasText: "commande" })
        .first()
        .waitFor({ state: "visible", timeout: UI_TIMEOUT });

      await searchBox(page).fill("");
      await row("Empty").waitFor({ state: "visible", timeout: UI_TIMEOUT });
      expect(await page.locator("[data-segment-row] mark").count()).toBe(0);
    },
    TIMEOUT,
  );

  // @journey editor.find.search.word
  it(
    "searches for a whole word, and a link keeps the choice",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);

      // "in" is in "Shipping address" and "Billing address", and a word of its own in "Sign in".
      const text = "in";
      const inside = searchedQuickKeys(seed, text);
      const whole = seed
        .filter((string) =>
          [string.key, string.sourceText, string.frenchText ?? ""].some((value) =>
            /(?<![\p{L}\p{N}_])in(?![\p{L}\p{N}_])/iu.test(value),
          ),
        )
        .map((string) => string.key);
      expect(whole.length).toBeGreaterThan(0);
      expect(whole.length).toBeLessThan(inside.length);

      const toggle = page.getByRole("button", {
        name: uiText(stringsToolbarMessages.wholeWord),
        exact: true,
      });
      expect(await toggle.count()).toBe(0);
      const plain = waitForQueue(page, { search: text });
      await searchBox(page).fill(text);
      await expectShown(page, await plain, inside);

      const words = waitForQueue(page, { search: text, advanced: { wholeWord: true } });
      await toggle.click();
      await expectShown(page, await words, whole);
      expect(await toggle.getAttribute("aria-pressed")).toBe("true");

      const again = waitForQueue(page, { search: text, advanced: { wholeWord: true } });
      await page.reload({ waitUntil: "domcontentloaded" });
      await expectShown(page, await again, whole);

      // Off again, the word is found inside longer ones.
      await toggle.click();
      await expectShownOnPage(page, inside);
    },
    TIMEOUT,
  );

  // @journey editor.find.search.regex
  it(
    "searches with a regular expression, and leaves the list alone while it is not valid",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);

      // The source texts that start with one of two words, and nothing that only contains them.
      const text = "^(sign|billing) .";
      const found = seed
        .filter((string) =>
          [string.key, string.sourceText, string.frenchText ?? ""].some((value) =>
            /^(sign|billing) ./i.test(value),
          ),
        )
        .map((string) => string.key);
      expect(found.length).toBeGreaterThan(1);

      // As plain text, nothing has it.
      const plain = waitForQueue(page, { search: text });
      await searchBox(page).fill(text);
      await expectShown(page, await plain, []);

      const toggle = page.getByRole("button", {
        name: uiText(stringsToolbarMessages.regex),
        exact: true,
      });
      const matched = waitForQueue(page, { search: text, advanced: { regex: true } });
      await toggle.click();
      await expectShown(page, await matched, found);
      expect(await toggle.getAttribute("aria-pressed")).toBe("true");

      // Half an expression: the box says so, and the strings stay.
      await searchBox(page).fill("^(sign|billing");
      await page.getByText(uiText(stringsToolbarMessages.invalidRegex), { exact: true }).waitFor();
      await expectShownOnPage(page, found);

      const again = waitForQueue(page, { search: text, advanced: { regex: true } });
      await page.reload({ waitUntil: "domcontentloaded" });
      await expectShown(page, await again, found);
    },
    TIMEOUT,
  );

  // @journey editor.find.nearby
  it(
    "shows the strings around a search result, and opens one of them in a new tab",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);
      const target = stringAt(seed, 5);
      const around = (side: MessageDescriptor) =>
        page.getByRole("group", { name: uiText(side, { key: target.key }), exact: true });
      const links = (side: MessageDescriptor) => around(side).getByRole("link");
      const opens = (position: number) =>
        uiText(nearbyStringsMessages.open, { key: stringAt(seed, position).key });

      const toggle = async () => {
        await page
          .getByRole("button", { name: uiText(contentEditorViewMenuMessages.triggerAria) })
          .click({ timeout: UI_TIMEOUT });
        await page
          .getByRole("switch", { name: uiText(contentEditorRowSizeMessages.nearbyStrings) })
          .click();
        await page.keyboard.press("Escape");
      };
      // The whole file shows every string beside its neighbours already.
      await toggle();
      await expectShownOnPage(
        page,
        seed.map((string) => string.key),
      );
      expect(await around(nearbyStringsMessages.before).count()).toBe(0);

      const found = waitForQueue(page, { search: target.key });
      await searchBox(page).fill(target.key);
      await expectShown(page, await found, [target.key]);
      await around(nearbyStringsMessages.before).waitFor({ timeout: UI_TIMEOUT });
      for (const [side, positions] of [
        [nearbyStringsMessages.before, [3, 4]],
        [nearbyStringsMessages.after, [6, 7]],
      ] as const) {
        expect(
          await links(side).evaluateAll((all) =>
            all.map((link) => link.getAttribute("aria-label")),
          ),
        ).toEqual(positions.map(opens));
      }
      // They are context: the list still counts and holds the one string that was found.
      await page
        .getByRole("status")
        .getByText(uiText(listSizeMessages.strings, { count: 1 }))
        .waitFor({ timeout: UI_TIMEOUT });

      const [opened] = await Promise.all([
        page.context().waitForEvent("page"),
        links(nearbyStringsMessages.after).first().click(),
      ]);
      await vi.waitFor(
        async () => expect(await searchBox(opened).inputValue()).toBe(stringAt(seed, 6).key),
        SAVED,
      );
      await editorRow(opened, stringAt(seed, 6).sourceText).waitFor({ timeout: UI_TIMEOUT });
      await opened.close();

      // The browser remembers the choice.
      await page.reload({ waitUntil: "domcontentloaded" });
      await around(nearbyStringsMessages.before).waitFor({ timeout: UI_TIMEOUT });
      await toggle();
      await around(nearbyStringsMessages.before).waitFor({ state: "detached" });
    },
    TIMEOUT,
  );

  // @journey editor.find.words
  it(
    "shows how many words a search and a filter leave, and no words without them",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);

      const size = page.getByRole("status");
      const wholeList = size.getByText(uiText(listSizeMessages.strings, { count: seed.length }), {
        exact: true,
      });
      const leaves = (strings: number, words: number) =>
        size.getByText(
          uiText(listSizeMessages.stringsAndWords, {
            strings: uiText(listSizeMessages.strings, { count: strings }),
            words: uiText(listSizeMessages.words, { count: words }),
          }),
          { exact: true },
        );
      await wholeList.waitFor({ timeout: UI_TIMEOUT });

      // "Add to basket", "Remove from basket", "Basket total" and "Basket is empty".
      const search = searchBox(page);
      await search.fill(SOURCE_WORD);
      await leaves(4, 11).waitFor({ timeout: UI_TIMEOUT });

      // A filter beside the search counts what both leave: only "Add to basket" is untranslated.
      await applyQuickFilter(page, statusPick(filterNameMessages.filterUntranslated), {
        queueFilter: "untranslated",
        search: SOURCE_WORD,
      });
      await leaves(1, 3).waitFor({ timeout: UI_TIMEOUT });

      // The words of the whole file are in the bar at the bottom, so the list leaves them out.
      await clearQuickFilter(page, statusPick(filterNameMessages.filterUntranslated));
      await search.fill("");
      await wholeList.waitFor({ timeout: UI_TIMEOUT });
    },
    TIMEOUT,
  );

  // @journey editor.find.search
  it(
    "HL-1447: searches special and long input literally, without an error",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);
      const search = searchBox(page);

      // Each character a database pattern or a regular expression would read as special finds
      // the one string that has it, not every string.
      for (const text of ["%", "_", "\\", "(", "*", "🛒", "سلة"]) {
        const expected = searchedQuickKeys(seed, text);
        expect(expected, text).toHaveLength(1);
        const response = waitForQueue(page, { search: text });
        await search.fill(text);
        await expectShown(page, await response, expected);
      }

      // A long search, of Latin and of non-Latin text, reads an empty list and shows no error.
      // The box may shorten what it sends, but never below a hundred units.
      for (const text of ["a".repeat(500), "é".repeat(200), "🛒".repeat(100)]) {
        const response = page.waitForResponse(
          (r) =>
            new URL(r.url()).pathname.endsWith(QUEUE_PATH) &&
            (new URL(r.url()).searchParams.get("search") ?? "").length >= 100,
          { timeout: UI_TIMEOUT },
        );
        await search.fill(text);
        expect((await response).status(), `search of ${[...text].length} characters`).toBe(200);
        await vi.waitFor(async () => expect(await rows(page).count()).toBe(0), SAVED);
        expect(await errorAlerts(page).count()).toBe(0);
      }
    },
    TIMEOUT,
  );

  // @journey editor.find.tags
  it(
    "filters by tag chips, searches a tag that no string has yet, and refuses bad tag syntax",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);
      const search = searchBox(page);
      const reads = recordQueueReads(page);

      try {
        // A finished `tag:` word becomes a chip and filters by the tag.
        const tagged = waitForQueue(page, { tags: ["checkout"] });
        await search.click();
        await search.pressSequentially("tag:checkout ");
        const checkoutKeys = seed
          .filter((string) => string.tags.includes("checkout"))
          .sort((a, b) => a.position - b.position)
          .map((string) => string.key);
        await expectShown(page, await tagged, checkoutKeys);
        const chip = removeFilterButton(page, categoryMessages.labels);
        await chip.waitFor();

        // Taking the chip off shows every string again.
        const cleared = waitForQueue(page, {});
        await chip.click();
        await expectShown(page, await cleared, expectedQuickKeys(seed, "all"));

        // A tag no string has: Enter still filters by it, and the list is empty.
        await search.click();
        await search.pressSequentially("tag:nosuch");
        await page
          .getByText(uiText(tagMessages.noMatch, { tag: "nosuch" }), { exact: true })
          .waitFor();
        const missing = waitForQueue(page, { tags: ["nosuch"] });
        await search.press("Enter");
        await expectShown(page, await missing, []);
        await removeFilterButton(page, categoryMessages.labels).click();
        await expectLoadedCount(page, seed.length);

        // An empty tag lists the project's tags; Escape closes the list without picking one.
        await search.fill("");
        await search.pressSequentially("tag:");
        const suggestions = page.getByRole("listbox", { name: uiText(tagMessages.suggestions) });
        for (const tag of ["cart", "checkout", "promo"]) {
          await suggestions.getByRole("option", { name: tag, exact: true }).waitFor();
        }
        await search.press("Escape");
        await suggestions.waitFor({ state: "hidden" });
        // A letter outside a–z, 0–9, _ and - shows the hint, and Enter takes nothing.
        await search.fill("");
        await search.pressSequentially("tag:é");
        await page.getByText(uiText(tagMessages.typeTag), { exact: true }).waitFor();
        await search.press("Enter");
        expect(await removeFilterButton(page, categoryMessages.labels).count()).toBe(0);
        await search.fill("");
        // `tag:a b` finishes the word at the space: `a` is a tag and `b` searched as text.
        const split = waitForQueue(page, { tags: ["a"], search: "b" });
        await search.pressSequentially("tag:a b");
        await expectShown(page, await split, []);

        // No read ever asked for a broken tag.
        const asked = reads.asked
          .map((url) => url.searchParams.get("queueAdvanced"))
          .filter((raw): raw is string => Boolean(raw))
          .flatMap(
            (raw) => (JSON.parse(raw) as ContentEditorAdvancedQueueFilter).includeLabelIds ?? [],
          );
        expect(asked.length).toBeGreaterThan(0);
        expect(asked.every((tag) => isValidLabelId(tag))).toBe(true);
        expect(asked).not.toContain("é");
        expect(asked).not.toContain("");
      } finally {
        reads.stop();
      }
    },
    TIMEOUT,
  );

  // @journey editor.find.sort
  it(
    "intersects a quick filter, a tag, a search and a sort, and the URL carries all of them",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);

      await applyQuickFilter(page, statusPick(filterNameMessages.filterNeedsReview), {
        queueFilter: "needs_review",
      });
      const search = searchBox(page);
      const tagged = waitForQueue(page, { queueFilter: "needs_review", tags: ["checkout"] });
      await search.click();
      await search.pressSequentially("tag:checkout ");
      await tagged;
      const searched = waitForQueue(page, {
        queueFilter: "needs_review",
        tags: ["checkout"],
        search: TRANSLATION_WORD,
      });
      await search.pressSequentially(TRANSLATION_WORD);
      await searched;
      const response = await applySort(page, "key_desc", {
        queueFilter: "needs_review",
        tags: ["checkout"],
        search: TRANSLATION_WORD,
      });

      const needsReview = new Set(expectedQuickKeys(seed, "needs_review"));
      const found = new Set(searchedQuickKeys(seed, TRANSLATION_WORD));
      const expected = sortedQuickKeys(seed, "key_desc").filter((key) => {
        const string = seed.find((s) => s.key === key)!;
        return needsReview.has(key) && found.has(key) && string.tags.includes("checkout");
      });
      // More than one row, so the order is checked too.
      expect(expected.length).toBeGreaterThan(1);
      await expectShown(page, response, expected);

      // The same address in a new tab shows the same rows, in the same order.
      const link = page.url();
      const params = new URL(link).searchParams;
      expect(params.get("queueFilter")).toBe("needs_review");
      expect(params.get("queueSort")).toBe("key_desc");
      expect(params.get("search")).toBe(TRANSLATION_WORD);
      expect(JSON.parse(params.get("queueAdvanced")!)).toEqual(
        compactAdvancedQueueFilter({ includeLabelIds: ["checkout"] }),
      );
      const tab = await page.context().newPage();
      try {
        const [again] = await Promise.all([
          waitForQueue(tab, {
            queueFilter: "needs_review",
            tags: ["checkout"],
            search: TRANSLATION_WORD,
            sort: "key_desc",
          }),
          tab.goto(link, { waitUntil: "domcontentloaded" }),
        ]);
        await expectShown(tab, again, expected);
      } finally {
        await tab.close();
      }
    },
    TIMEOUT,
  );

  // @journey editor.find.stay
  it(
    "keeps a saved row in place under Untranslated until the list is read again",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);

      const before = expectedQuickKeys(seed, "untranslated");
      await expectShown(
        page,
        await applyQuickFilter(page, statusPick(filterNameMessages.filterUntranslated), {
          queueFilter: "untranslated",
        }),
        before,
      );
      const target = stringAt(seed, 4);
      expect(before).toContain(target.key);

      const row = editorRow(page, target.sourceText);
      await saveDraft(page, row, "Ligne traduite");
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId, FRENCH))[target.key]?.text).toBe(
          "Ligne traduite",
        );
      }, SAVED);
      // Rows never disappear from under the reader, and the count does not jump.
      await row.waitFor();
      await expectLoadedCount(page, before.length);
      expect(await rows(page).count()).toBe(before.length);

      const reread = waitForQueue(page, { queueFilter: "untranslated" });
      await page.reload({ waitUntil: "domcontentloaded" });
      await expectShown(
        page,
        await reread,
        before.filter((key) => key !== target.key),
      );
    },
    TIMEOUT,
  );

  // @journey editor.find.keep
  it(
    "keeps the filter when switching language and file, and falls back from bad URL values",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed, jobId } = await provisionQuickFilterFixture(identity);
      const otherSeed = buildQuickSeed("other").slice(0, 12);
      const other = await seedQuickFile(project, "locales/other-quick.json", otherSeed, jobId);
      await openEditor(page, project, file.sourcePath);

      await expectShown(
        page,
        await applyQuickFilter(page, statusPick(filterNameMessages.filterUntranslated), {
          queueFilter: "untranslated",
        }),
        expectedQuickKeys(seed, "untranslated", FRENCH),
      );

      // French to German keeps the filter and reads German's untranslated strings.
      const german = waitForQueue(page, { queueFilter: "untranslated", locale: GERMAN });
      await switchLanguage(page, GERMAN);
      const germanKeys = expectedQuickKeys(seed, "untranslated", GERMAN);
      expect(germanKeys).not.toEqual(expectedQuickKeys(seed, "untranslated", FRENCH));
      await expectShown(page, await german, germanKeys);
      expect(new URL(page.url()).searchParams.get("queueFilter")).toBe("untranslated");

      // Another file keeps it too.
      const otherFile = waitForQueue(page, {
        queueFilter: "untranslated",
        locale: GERMAN,
        sourcePath: other.sourcePath,
      });
      await openFileFromFilesPanel(page, other.sourcePath);
      await expectShown(
        page,
        await otherFile,
        expectedQuickKeys(otherSeed, "untranslated", GERMAN),
      );
      expect(new URL(page.url()).searchParams.get("queueFilter")).toBe("untranslated");

      // An unknown filter or sort, and a tag that is not one, fall back to the defaults.
      const fallback = waitForQueue(page, { sourcePath: file.sourcePath });
      await page.goto(
        editorUrlWith(project, file.sourcePath, {
          queueFilter: "everything",
          queueSort: "sideways",
          queueAdvanced: JSON.stringify({ includeLabelIds: ["a b", "é"] }),
        }),
        { waitUntil: "domcontentloaded" },
      );
      await expectShown(page, await fallback, expectedQuickKeys(seed, "all"));
      expect(await errorAlerts(page).count()).toBe(0);
    },
    TIMEOUT,
  );

  // @journey editor.find.save
  it(
    "saves the filters as a view with an icon, and opens it in another file and language",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed, jobId } = await provisionQuickFilterFixture(identity);
      const otherSeed = buildQuickSeed("other").slice(0, 12);
      const other = await seedQuickFile(project, "locales/other-quick.json", otherSeed, jobId);
      await openEditor(page, project, file.sourcePath);

      await page
        .getByRole("button", { name: uiText(viewToolbarMessages.newView), exact: true })
        .click();
      const newView = viewForm(page);
      await newView.name.fill("To translate");
      await pickViewIcon(page, { icon: "translate", color: "Mint" });
      expect(await newView.create.isDisabled()).toBe(true);
      // The filters are chosen while the form is open.
      await expectShown(
        page,
        await applyQuickFilter(page, statusPick(filterNameMessages.filterUntranslated), {
          queueFilter: "untranslated",
        }),
        expectedQuickKeys(seed, "untranslated", FRENCH),
      );
      await newView.create.click();
      await newView.form.waitFor({ state: "hidden", timeout: UI_TIMEOUT });
      await savedView(page, "To translate", { open: true }).waitFor({ timeout: UI_TIMEOUT });

      // The view belongs to the project, so its other files and languages have it.
      const opened = waitForQueue(page, { sourcePath: other.sourcePath, locale: GERMAN });
      await page.goto(contentEditorUrl(project, other.sourcePath, undefined, GERMAN), {
        waitUntil: "domcontentloaded",
      });
      await expectShown(page, await opened, expectedQuickKeys(otherSeed, "all", GERMAN));
      const filtered = waitForQueue(page, {
        sourcePath: other.sourcePath,
        locale: GERMAN,
        queueFilter: "untranslated",
      });
      await savedView(page, "To translate").click();
      await expectShown(page, await filtered, expectedQuickKeys(otherSeed, "untranslated", GERMAN));
    },
    TIMEOUT,
  );

  // @journey editor.open.link
  it(
    "copies a link to a string that opens on its file showing only that string",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);
      const target = stringAt(seed, 6);

      await captureClipboard(page);
      const row = editorRow(page, target.sourceText);
      await openRow(row);
      await chooseStringAction(page, row, contentEditorSegmentActionsMessages.copyLink);
      const link = await readCapturedClipboard(page);
      expect(new URL(link).searchParams.get("segment")).toBe(target.key);
      expect(new URL(link).searchParams.get("sourcePath")).toBe(file.sourcePath);

      // The link shows that string alone, with its key in the search box, and opens it.
      const tab = await page.context().newPage();
      try {
        const linked = waitForQueue(tab, { sourcePath: file.sourcePath, search: target.key });
        await tab.goto(link, { waitUntil: "domcontentloaded" });
        await expectShown(tab, await linked, [target.key]);
        expect(await searchBox(tab).inputValue()).toBe(target.key);
        await vi.waitFor(async () => {
          expect(await focusedRow(tab).textContent()).toContain(target.sourceText);
        }, SAVED);

        // Clearing the search shows the whole file again, and the address no longer opens the
        // string on reload.
        const whole = waitForQueue(tab, { sourcePath: file.sourcePath });
        await searchBox(tab).fill("");
        await expectShown(tab, await whole, expectedQuickKeys(seed, "all"));
        await vi.waitFor(() => {
          expect(new URL(tab.url()).searchParams.has("segment")).toBe(false);
        }, SAVED);
      } finally {
        await tab.close();
      }

      // A link to a string that was deleted opens the whole file on its first row, with a
      // notice: the search for its key is cleared.
      await db
        .delete(schema.projectTranslationKeys)
        .where(eq(schema.projectTranslationKeys.id, file.keyIds[target.key]!));
      const reread = waitForQueue(page, {});
      await page.goto(link, { waitUntil: "domcontentloaded" });
      await expectShown(
        page,
        await reread,
        expectedQuickKeys(seed, "all").filter((key) => key !== target.key),
      );
      await vi.waitFor(async () => {
        expect(await focusedRow(page).textContent()).toContain(stringAt(seed, 1).sourceText);
      }, SAVED);
      await page.getByText(uiText(workspaceMessages.linkedStringNotOpened)).waitFor();

      // Someone from another workspace sees none of the project's strings.
      const stranger = await provisionWorkspaceIdentity();
      await page.context().clearCookies();
      await loginAsIdentity(page, stranger);
      await page.goto(link, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await waitForSettledPage(page);
      const body = await page.locator("body").innerText();
      for (const string of seed.slice(0, 10)) {
        expect(body).not.toContain(string.sourceText);
        expect(body).not.toContain(string.key);
      }
      // A file of the stranger's own workspace that does not exist leaks nothing either.
      await page.goto(
        e2eUrl(
          organizationPath(
            stranger.organizationSlug,
            `/projects/${project.projectId}/files/content-editor?${new URLSearchParams({
              sourcePath: file.sourcePath,
              locale: FRENCH,
              segment: stringAt(seed, 1).key,
            })}`,
          ),
        ),
        { waitUntil: "domcontentloaded", timeout: 60_000 },
      );
      await waitForSettledPage(page);
      expect(await page.locator("body").innerText()).not.toContain(stringAt(seed, 1).sourceText);
    },
    TIMEOUT,
  );

  // @journey editor.open.link
  it(
    "HL-1448: opens a link on a string far down the file, or hidden by the link's filter",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      // Far more strings than the editor reads in its first page.
      const bigPath = "locales/big-quick.json";
      const big = plainStrings("big", 150);
      await seedManyPlainStrings(project, bigPath, big);
      await openEditor(page, project, file.sourcePath);

      const far = big[139]!;
      await page.goto(editorUrlWith(project, bigPath, { segment: far.key }), {
        waitUntil: "domcontentloaded",
      });
      await vi.waitFor(async () => {
        expect(await focusedRow(page).textContent()).toContain(far.sourceText);
      }, SAVED);
      await focusedRow(page).waitFor({ state: "visible" });

      // The link's filter is Reviewed; the string is untranslated, and still opens.
      const untranslated = stringAt(seed, 4);
      expect(expectedQuickKeys(seed, "reviewed")).not.toContain(untranslated.key);
      await page.goto(
        editorUrlWith(project, file.sourcePath, {
          queueFilter: "reviewed",
          segment: untranslated.key,
        }),
        { waitUntil: "domcontentloaded" },
      );
      await vi.waitFor(async () => {
        expect(await focusedRow(page).textContent()).toContain(untranslated.sourceText);
      }, SAVED);
      // The editor cleared the filter that hid it, and says so.
      await page
        .getByText(uiText(workspaceMessages.linkedStringFilterCleared), { exact: true })
        .waitFor({ timeout: UI_TIMEOUT });
      expect(new URL(page.url()).searchParams.has("queueFilter")).toBe(false);

      // A link to a string the file does not have says so, and leaves every string listed.
      await page.goto(
        editorUrlWith(project, file.sourcePath, { segment: "quick.no-such-string" }),
        { waitUntil: "domcontentloaded" },
      );
      await page
        .getByText(uiText(workspaceMessages.linkedStringNotFound), { exact: true })
        .waitFor({ timeout: UI_TIMEOUT });
      await expectLoadedCount(page, seed.length);
    },
    TIMEOUT,
  );

  // @journey editor.open.last
  it(
    "opens a file on the string that was open last, and at the top when a filter hides it",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      const bigPath = "locales/big-quick.json";
      const big = plainStrings("big", 150);
      await seedManyPlainStrings(project, bigPath, big);
      const expectOpen = (sourceText: string) =>
        vi.waitFor(async () => {
          expect(await focusedRow(page).textContent()).toContain(sourceText);
        }, SAVED);
      const reload = () => page.reload({ waitUntil: "domcontentloaded" });

      // The file opens at its first string until the person has been somewhere else in it.
      await openEditor(page, project, file.sourcePath);
      await expectOpen(stringAt(seed, 1).sourceText);
      const untranslated = stringAt(seed, 4);
      await openRow(editorRow(page, untranslated.sourceText));
      await reload();
      await expectOpen(untranslated.sourceText);

      // A string on a later page: a link opens it, then the file opens there without the link.
      const far = big[139]!;
      await page.goto(editorUrlWith(project, bigPath, { segment: far.key }), {
        waitUntil: "domcontentloaded",
      });
      await expectOpen(far.sourceText);
      await page.goto(editorUrlWith(project, bigPath, {}), { waitUntil: "domcontentloaded" });
      await expectOpen(far.sourceText);
      await focusedRow(page).waitFor({ state: "visible" });
      expect(await searchBox(page).inputValue()).toBe("");
      await expectLoadedCount(page, big.length);

      // The other file still opens on its own string.
      await page.goto(editorUrlWith(project, file.sourcePath, {}), {
        waitUntil: "domcontentloaded",
      });
      await expectOpen(untranslated.sourceText);

      // The filter wins over the string: it stays on, and its first string is open.
      const reviewed = expectedQuickKeys(seed, "reviewed");
      expect(reviewed).not.toContain(untranslated.key);
      const filtered = waitForQueue(page, { queueFilter: "reviewed" });
      await page.goto(editorUrlWith(project, file.sourcePath, { queueFilter: "reviewed" }), {
        waitUntil: "domcontentloaded",
      });
      await expectShown(page, await filtered, reviewed);
      expect(new URL(page.url()).searchParams.get("queueFilter")).toBe("reviewed");
      await expectOpen(seed.find((string) => string.key === reviewed[0])!.sourceText);
    },
    TIMEOUT,
  );

  // @journey editor.find.export
  it(
    "downloads exactly the filtered strings, names the filter, and Select all loaded takes only them",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath);

      const expected = expectedQuickKeys(seed, "reviewed");
      await expectShown(
        page,
        await applyQuickFilter(page, statusPick(filterNameMessages.filterReviewed), {
          queueFilter: "reviewed",
        }),
        expected,
      );

      await page
        .getByRole("button", { name: uiText(contentEditorOverflowMenuMessages.triggerAria) })
        .click();
      await page
        .getByRole("menuitem", {
          name: uiText(contentEditorOverflowMenuMessages.downloadFilteredView),
        })
        .click();
      const dialog = page.getByRole("dialog", {
        name: uiText(contentEditorExportDialogMessages.title),
      });
      await dialog.waitFor({ timeout: UI_TIMEOUT });
      expect(await dialog.textContent()).toContain(uiText(filterNameMessages.filterReviewed));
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
      const downloaded = [...new Set(csv.match(/quick\.k\d+/g) ?? [])].sort();
      expect(downloaded).toEqual([...expected].sort());

      // Select all loaded ticks the filtered rows and no other.
      const select = page.getByRole("button", {
        name: uiText(contentEditorBulkBarMessages.select),
        exact: true,
      });
      if ((await select.getAttribute("aria-pressed")) === "false") await select.click();
      await page
        .getByRole("button", {
          name: uiText(contentEditorBulkBarMessages.selectAllVisible, { count: expected.length }),
        })
        .click();
      await page
        .getByText(uiText(contentEditorBulkBarMessages.selectedCount, { count: expected.length }), {
          exact: true,
        })
        .waitFor();
      const ticked = rows(page).filter({ has: page.getByRole("checkbox", { checked: true }) });
      expect(await ticked.count()).toBe(expected.length);
      for (const text of sourcesOf(seed, expected)) {
        expect(await editorRow(page, text).getByRole("checkbox").isChecked()).toBe(true);
      }
    },
    TIMEOUT,
  );

  // @journey editor.find.none
  it(
    "shows an empty list for a filter with no strings, and picking the filter again brings them back",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath, GERMAN);

      // No German translation has a QA finding.
      expect(expectedQuickKeys(seed, "qa_issues", GERMAN)).toEqual([]);
      const pick: MenuPick = {
        category: contentEditorAdvancedFilterMessages.qaIssues,
        option: ANY_OPTION,
      };
      await expectShown(
        page,
        await applyQuickFilter(page, pick, { queueFilter: "qa_issues", locale: GERMAN }),
        [],
      );
      await page.getByText(uiText(nothingFoundFilterTitles.strings), { exact: true }).waitFor();
      expect(await page.getByLabel(uiText(stringListMessages.loadingSegmentsAria)).count()).toBe(0);

      await clearQuickFilter(page, pick);
      await expectShownOnPage(page, expectedQuickKeys(seed, "all", GERMAN));
    },
    TIMEOUT,
  );

  // @journey editor.find.none
  it(
    "HL-1449: names the filter in the empty state, and its Reset brings the rows back",
    async () => {
      const { page, identity } = await signIn();
      const { project, file, seed } = await provisionQuickFilterFixture(identity);
      await openEditor(page, project, file.sourcePath, GERMAN);

      // No German translation has a QA finding, so the filter leaves no string.
      expect(expectedQuickKeys(seed, "qa_issues", GERMAN)).toEqual([]);
      const pick: MenuPick = {
        category: contentEditorAdvancedFilterMessages.qaIssues,
        option: ANY_OPTION,
      };
      await expectShown(
        page,
        await applyQuickFilter(page, pick, { queueFilter: "qa_issues", locale: GERMAN }),
        [],
      );
      // A search on top of it, which the empty state names too.
      const searched = waitForQueue(page, {
        queueFilter: "qa_issues",
        locale: GERMAN,
        search: SOURCE_WORD,
      });
      await searchBox(page).fill(SOURCE_WORD);
      await expectShown(page, await searched, []);

      const empty = page.getByTestId("content-editor-queue-empty");
      const named = empty.getByRole("list", { name: uiText(emptyStateMessages.activeFiltersAria) });
      await named
        .getByText(
          uiText(emptyStateMessages.activeFilter, {
            filter: uiText(filterNameMessages.filterQaIssues),
          }),
          { exact: true },
        )
        .waitFor({ timeout: UI_TIMEOUT });
      await empty
        .getByText(uiText(nothingFoundTitles.strings, { query: SOURCE_WORD }), { exact: true })
        .waitFor({ timeout: UI_TIMEOUT });

      // The search and the filter are cleared on their own. Without both, every string is back, and
      // the address carries neither. The unfiltered list may come from the editor's cache.
      await empty.getByRole("button", { name: uiText(nothingFoundMessages.clearSearch) }).click();
      await empty
        .getByText(uiText(nothingFoundFilterTitles.strings), { exact: true })
        .waitFor({ timeout: UI_TIMEOUT });
      await empty.getByRole("button", { name: uiText(nothingFoundMessages.clearFilters) }).click();
      await expectShownOnPage(page, expectedQuickKeys(seed, "all", GERMAN));
      expect(await searchBox(page).inputValue()).toBe("");
      const params = new URL(page.url()).searchParams;
      expect(params.has("queueFilter")).toBe(false);
      expect(params.has("search")).toBe(false);
      expect(await page.getByTestId("content-editor-queue-empty").count()).toBe(0);
    },
    TIMEOUT,
  );
});
