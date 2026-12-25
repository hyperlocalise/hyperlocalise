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
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { waitForDone } from "../helpers/done-mark";
import { randomUUID } from "node:crypto";

import { desc, eq } from "drizzle-orm";
import type { Dialog, Page, Response, Route } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { unsavedChangesLeaveGuardMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/unsaved-changes-leave-guard.messages";
import { glossaryHeaderMessages } from "@/packages/glossaries/editing-glossaries/glossary-header.messages";
import { glossaryDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-detail-page-content.messages";
import { glossaryImportMessages } from "@/packages/glossaries/exchanging-terms/glossary-import.messages";
import { glossaryActivityMessages as activityMessages } from "@/packages/glossaries/tracking-glossary-changes/glossary-changes.messages";
import { glossaryHistoryPageMessages as historyMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/glossaries/[glossaryId]/_components/glossary-history-page.messages";
import { glossaryActivityFeedMessages } from "@/packages/glossaries/tracking-glossary-changes/glossary-activity-feed.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import { loadErrorMessages } from "@/components/ui/load-error.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsIdentity,
  openPage,
  provisionWorkspaceIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import type { EmulatorIdentity, PersonName } from "../helpers/emulator-identity";
import { readTermIds } from "../helpers/glossary-bulk-fixture";
import { importCsvInApp } from "../helpers/glossary-interchange-fixture";
import { localIds, seedGlossary, waitForPathId } from "../helpers/library-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;
/** The Activity tab loads this many events at a time. */
const HISTORY_PAGE_SIZE = 50;
/** Enough events to need Load more once. */
const SEEDED_EVENT_COUNT = 60;
const SEEDED_EVENT_TYPES = ["created", "updated", "deleted"] as const;
const UUID_PATH = /\/concepts\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const IMPORT_ROWS = ["conceptId,locale,term", "c1,en-US,harbor", "c1,fr-FR,port"];

type HistoryEvent = {
  id: string;
  conceptId: string | null;
  eventType: string;
  actorUserId: string | null;
  changedFields: string[];
  resourceKind: unknown;
};

type Manager = { identity: EmulatorIdentity; name: PersonName; userId: string };

function displayName(name: PersonName) {
  return `${name.firstName} ${name.lastName}`;
}

/** A workspace with no one signed in yet, and a manager of it with this first name. */
async function provisionManager(owner: EmulatorIdentity, firstName: string) {
  const name = { firstName, lastName: `Glossary${randomUUID().slice(0, 6)}` };
  const identity = await provisionWorkspaceMember(owner, "localization_manager", name);
  return { identity, name };
}

/** Signs in as a manager, from a signed-out browser, and returns their user row. */
async function signIn(
  page: Page,
  manager: { identity: EmulatorIdentity; name: PersonName },
): Promise<Manager & { organizationId: string }> {
  await page.context().clearCookies();
  await loginAsIdentity(page, manager.identity);
  const { organizationId, userId } = await localIds(manager.identity);
  return { ...manager, userId, organizationId };
}

function glossaryPath(identity: EmulatorIdentity, glossaryId: string, suffix = "") {
  return organizationPath(identity.organizationSlug, `/glossaries/${glossaryId}${suffix}`);
}

/** The glossary's history, newest first, as the Activity tab orders it. */
async function readHistory(glossaryId: string): Promise<HistoryEvent[]> {
  const rows = await db
    .select({
      id: schema.glossaryHistoryEvents.id,
      conceptId: schema.glossaryHistoryEvents.conceptId,
      eventType: schema.glossaryHistoryEvents.eventType,
      actorUserId: schema.glossaryHistoryEvents.actorUserId,
      changedFields: schema.glossaryHistoryEvents.changedFields,
      attributes: schema.glossaryHistoryEvents.attributes,
    })
    .from(schema.glossaryHistoryEvents)
    .where(eq(schema.glossaryHistoryEvents.glossaryId, glossaryId))
    .orderBy(desc(schema.glossaryHistoryEvents.occurredAt), desc(schema.glossaryHistoryEvents.id));
  // The tab leaves out events that only accompany another one, such as a deleted concept's terms.
  return rows
    .filter(({ attributes }) => !attributes.cascade)
    .map(({ attributes, ...row }) => ({ ...row, resourceKind: attributes.resourceKind }));
}

/**
 * Adds concept events one minute apart, newest first, rotating through created, updated and
 * deleted. Each changes the definition to `after <index>`, or to `marker` at `markerIndex`.
 */
async function seedHistoryEvents(
  input: { organizationId: string; glossaryId: string; actorUserId: string },
  count: number,
  marker?: { index: number; text: string },
) {
  const newest = Date.now() - 60_000;
  await db.insert(schema.glossaryHistoryEvents).values(
    Array.from({ length: count }, (_, index) => ({
      organizationId: input.organizationId,
      glossaryId: input.glossaryId,
      conceptId: randomUUID(),
      eventType: SEEDED_EVENT_TYPES[index % SEEDED_EVENT_TYPES.length]!,
      actorKind: "user",
      actorUserId: input.actorUserId,
      changedFields: ["definition"],
      changes: [
        {
          field: "definition",
          before: `before ${index}`,
          after: marker?.index === index ? marker.text : `after ${index}`,
        },
      ],
      attributes: { resourceKind: "concept" },
      occurredAt: new Date(newest - index * 60_000),
    })),
  );
}

/** The concept's stored definition. */
async function readDefinition(conceptId: string) {
  const [concept] = await db
    .select({ definition: schema.glossaryConcepts.definition })
    .from(schema.glossaryConcepts)
    .where(eq(schema.glossaryConcepts.id, conceptId));
  return concept?.definition;
}

function isHistoryUrl(url: URL, glossaryId: string) {
  return url.pathname.endsWith(`/glossaries/${glossaryId}/concepts/history`);
}

/** Records the history pages the Activity tab receives from now on. */
function recordHistoryPages(page: Page, glossaryId: string) {
  const pages: Promise<{ query: URLSearchParams; ids: string[] }>[] = [];
  const onResponse = (response: Response) => {
    const url = new URL(response.url());
    if (response.request().method() !== "GET" || !response.ok() || !isHistoryUrl(url, glossaryId)) {
      return;
    }
    pages.push(
      response.json().then((body: { events: { id: string }[] }) => ({
        query: url.searchParams,
        ids: body.events.map((event) => event.id),
      })),
    );
  };
  page.on("response", onResponse);
  return {
    /** The ids of the unfiltered first page, then of each Load more, in order. */
    async unfilteredIds() {
      const received = (await Promise.all(pages)).filter(
        ({ query }) => !query.has("search") && !query.has("category"),
      );
      const first = received.filter(({ query }) => !query.has("cursor")).at(-1);
      const more = received.filter(({ query }) => query.has("cursor"));
      return [...(first?.ids ?? []), ...more.flatMap(({ ids }) => ids)];
    },
    async allIds() {
      return (await Promise.all(pages)).flatMap(({ ids }) => ids);
    },
    stop: () => page.off("response", onResponse),
  };
}

/** Expects these ids once each, in this order: no duplicates and no gaps. */
function expectSameIds(received: string[], stored: HistoryEvent[]) {
  expect(new Set(received).size).toBe(received.length);
  expect(received).toEqual(stored.map((event) => event.id));
}

function historyEvents(page: Page) {
  return page.getByRole("article");
}

async function waitForEventCount(page: Page, count: number) {
  await vi.waitFor(async () => expect(await historyEvents(page).count()).toBe(count), {
    timeout: UI_TIMEOUT_MS,
    interval: 250,
  });
}

/** Opens a glossary's Activity tab by its link. */
async function openFromActivityTab(page: Page, identity: EmulatorIdentity, glossaryId: string) {
  await openPage(page, glossaryPath(identity, glossaryId), "page-glossary");
  await page.getByRole("link", { name: uiText(glossaryHeaderMessages.activityTab) }).click();
  await page.waitForURL((url) => url.searchParams.get("tab") === "activity", {
    timeout: UI_TIMEOUT_MS,
  });
  await page.getByTestId("glossary-activity").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Opens a glossary's activity on its own page. */
async function openActivity(page: Page, identity: EmulatorIdentity, glossaryId: string) {
  await page.goto(e2eUrl(glossaryPath(identity, glossaryId, "/history")), {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  await historyHeading(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

function historyHeading(page: Page) {
  return page.getByRole("heading", { name: uiText(historyMessages.title) });
}

/** Picks an event type in the Activity filter. */
async function filterByEventType(page: Page, type: MessageDescriptor) {
  await page
    .getByTestId("glossary-activity")
    .getByRole("button", { name: uiText(viewToolbarMessages.filterAriaLabel) })
    .click();
  await page.getByRole("menuitem", { name: uiText(activityMessages.filterType) }).click();
  await page.getByRole("menuitemcheckbox", { name: uiText(type), exact: true }).click();
  await page.keyboard.press("Escape");
}

function searchBox(page: Page) {
  return page.getByLabel(uiText(glossaryActivityFeedMessages.searchLabel));
}

function emptyHistory(page: Page) {
  return page.getByText(uiText(activityMessages.noMatches), { exact: true });
}

/** The Definition field of the concept page. */
function definitionField(page: Page) {
  return page.getByRole("textbox", {
    name: uiText(detailMessages.definitionLabel),
    exact: true,
  });
}

/** Opens a concept and waits for its definition to load. */
async function openConcept(page: Page, path: string, definition: string) {
  await page.goto(e2eUrl(path), { waitUntil: "domcontentloaded", timeout: 60_000 });
  await definitionField(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await vi.waitFor(async () => expect(await definitionField(page).inputValue()).toBe(definition), {
    timeout: UI_TIMEOUT_MS,
  });
  await waitForSettledPage(page);
}

/** Clicks a button once it can be clicked. */
async function clickWhenEnabled(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  await vi.waitFor(async () => expect(await button.isEnabled()).toBe(true), {
    timeout: UI_TIMEOUT_MS,
  });
  await button.click();
}

/** Accepts every browser dialog (leaving with unsaved changes) until stopped. */
function acceptDialogs(page: Page) {
  const accept = (dialog: Dialog) => void dialog.accept();
  page.on("dialog", accept);
  return () => page.off("dialog", accept);
}

/** Imports a CSV with Merge from the glossary page, and waits for the import to end. */
async function importWithMerge(page: Page, rows: readonly string[]) {
  const { run } = await importCsvInApp(
    page,
    glossaryImportMessages.importModeMerge,
    rows,
    "activity.csv",
  );
  return run;
}

/** Another glossary of the workspace, with one event whose detail is `marker`. */
async function seedOtherGlossary(manager: Manager & { organizationId: string }, marker: string) {
  const other = await seedGlossary(manager.organizationId);
  await seedHistoryEvents(
    { organizationId: manager.organizationId, glossaryId: other.id, actorUserId: manager.userId },
    1,
    { index: 0, text: marker },
  );
  return { glossary: other, events: await readHistory(other.id) };
}

describe("glossary activity", () => {
  useE2eBrowser();

  // @journey term.history
  it(
    "HL-1398: shows who created, changed and deleted a concept, with the changed fields, after it is gone",
    async () => {
      const page = getE2ePage();
      const owner = await provisionWorkspaceIdentity();
      const creatorAccount = await provisionManager(owner, "Creator");
      const editorAccount = await provisionManager(owner, "Editor");
      const sourceTerm = `orbit ${randomUUID().slice(0, 6)}`;
      const definition = `Path around a star ${randomUUID().slice(0, 6)}`;
      const otherMarker = `other-glossary-${randomUUID()}`;

      const creator = await signIn(page, creatorAccount);
      const glossary = await seedGlossary(creator.organizationId);
      const other = await seedOtherGlossary(creator, otherMarker);

      // The first manager adds a concept.
      await page.goto(e2eUrl(glossaryPath(owner, glossary.id, "/concepts/new")), {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      const term = page.getByPlaceholder(uiText(detailMessages.termLabel)).first();
      await term.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await waitForSettledPage(page);
      await term.fill(sourceTerm);
      await clickWhenEnabled(page, uiText(detailMessages.saveTerm));
      const conceptId = await waitForPathId(page, UUID_PATH);

      // The second manager changes its definition, deletes it and imports a file.
      const editor = await signIn(page, editorAccount);
      const conceptPath = glossaryPath(owner, glossary.id, `/concepts/${conceptId}`);
      await openConcept(page, conceptPath, "");
      await definitionField(page).fill(definition);
      await clickWhenEnabled(page, uiText(detailMessages.saveChanges));
      await waitForDone(page, doneMarkMessages.saved);
      await vi.waitFor(async () => expect(await readDefinition(conceptId)).toBe(definition), {
        timeout: UI_TIMEOUT_MS,
      });

      const stopAccepting = acceptDialogs(page);
      try {
        await page
          .getByRole("button", { name: uiText(detailMessages.deleteConcept), exact: true })
          .click();
        await page
          .getByRole("alertdialog", { name: uiPattern(detailMessages.confirmDeleteConceptTitle) })
          .getByRole("button", { name: uiText(detailMessages.deleteConcept), exact: true })
          .click();
        await page.waitForURL((url) => url.pathname.endsWith(`/glossaries/${glossary.id}`), {
          timeout: UI_TIMEOUT_MS,
        });
      } finally {
        stopAccepting();
      }
      expect(await readDefinition(conceptId)).toBeUndefined();

      await openPage(page, glossaryPath(owner, glossary.id), "page-glossary");
      const run = await importWithMerge(page, IMPORT_ROWS);
      // The import's own report is on its job page, not on the Activity tab.
      expect(run).toMatchObject({ status: "completed", mode: "merge" });

      // Reopen Activity.
      const history = recordHistoryPages(page, glossary.id);
      try {
        await openFromActivityTab(page, owner, glossary.id);
        const stored = await readHistory(glossary.id);
        expect(stored).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              conceptId,
              eventType: "created",
              resourceKind: "concept",
              actorUserId: creator.userId,
            }),
            expect.objectContaining({
              conceptId,
              eventType: "updated",
              resourceKind: "concept",
              actorUserId: editor.userId,
              changedFields: ["definition"],
            }),
            expect.objectContaining({
              conceptId,
              eventType: "deleted",
              resourceKind: "concept",
              actorUserId: editor.userId,
            }),
          ]),
        );
        // Every change to the concept is someone's: the creator made it, the editor did the rest.
        for (const event of stored.filter((event) => event.conceptId === conceptId)) {
          expect(event.actorUserId).toBe(
            event.eventType === "created" ? creator.userId : editor.userId,
          );
        }

        await waitForEventCount(page, stored.length);
        const actors = new Map([
          [creator.userId, displayName(creator.name)],
          [editor.userId, displayName(editor.name)],
        ]);
        for (const [index, event] of stored.entries()) {
          const card = historyEvents(page).nth(index);
          expect(await card.innerText()).toContain(actors.get(event.actorUserId ?? "") ?? "");
        }
        const row = (message: MessageDescriptor, values: Record<string, string>) =>
          historyEvents(page).filter({ hasText: uiText(message, values) });
        // Earlier changes stay, by name, after the concept is deleted.
        for (const event of [
          row(activityMessages.conceptCreated, { concept: sourceTerm }),
          row(activityMessages.conceptDeleted, { concept: sourceTerm }),
          historyEvents(page).filter({ hasText: "activity.csv" }),
        ]) {
          expect(await event.count()).toBe(1);
        }
        // The definition change names the field, and its details show the new value.
        const update = row(activityMessages.conceptUpdated, {
          fields: uiText(activityMessages.fieldDefinition),
          concept: sourceTerm,
        });
        expect(await update.innerText()).toContain(displayName(editor.name));
        await update
          .getByRole("button", { name: uiText(activityMessages.showDetails), exact: true })
          .click();
        await update.getByText(definition).waitFor({ state: "visible" });

        // No duplicates or gaps, and nothing from the other glossary.
        expectSameIds(await history.unfilteredIds(), stored);
        const otherIds = new Set(other.events.map((event) => event.id));
        expect((await history.allIds()).filter((id) => otherIds.has(id))).toEqual([]);
        expect(await page.locator("body").innerText()).not.toContain(otherMarker);
      } finally {
        history.stop();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.history
  it(
    "HL-1398: filters by event type, finds an event by its detail, and loads more past the first page",
    async () => {
      const page = getE2ePage();
      const owner = await provisionWorkspaceIdentity();
      const manager = await signIn(page, await provisionManager(owner, "Filter"));
      const glossary = await seedGlossary(manager.organizationId);
      const marker = `zephyr-${randomUUID()}`;
      const otherMarker = `other-glossary-${randomUUID()}`;
      // Past the first page, so only the search can show it before Load more.
      await seedHistoryEvents(
        {
          organizationId: manager.organizationId,
          glossaryId: glossary.id,
          actorUserId: manager.userId,
        },
        SEEDED_EVENT_COUNT,
        { index: SEEDED_EVENT_COUNT - 3, text: marker },
      );
      const other = await seedOtherGlossary(manager, otherMarker);
      const stored = await readHistory(glossary.id);
      expect(stored).toHaveLength(SEEDED_EVENT_COUNT);

      const history = recordHistoryPages(page, glossary.id);
      try {
        await openActivity(page, owner, glossary.id);
        await waitForEventCount(page, HISTORY_PAGE_SIZE);
        const loadMore = page.getByRole("button", {
          name: uiText(glossaryActivityFeedMessages.loadMore),
        });
        await loadMore.waitFor({ state: "visible" });
        await waitForSettledPage(page);

        // By event type.
        await filterByEventType(page, activityMessages.filterDeletes);
        const deleted = stored.filter((event) => event.eventType === "deleted");
        await waitForEventCount(page, deleted.length);
        for (const card of await historyEvents(page).all()) {
          expect((await card.innerText()).toLowerCase()).toContain("deleted");
        }
        expect(await loadMore.isVisible()).toBe(false);
        await page
          .getByRole("button", { name: uiText(viewToolbarMessages.clearFilters), exact: true })
          .click();
        await waitForEventCount(page, HISTORY_PAGE_SIZE);

        // By a distinctive detail.
        await searchBox(page).fill(marker);
        await waitForEventCount(page, 1);
        await historyEvents(page)
          .getByRole("button", { name: uiText(activityMessages.showDetails), exact: true })
          .click();
        await historyEvents(page).filter({ hasText: marker }).waitFor({ state: "visible" });
        // Another glossary's event is not found here.
        await searchBox(page).fill(otherMarker);
        await emptyHistory(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await searchBox(page).fill("");
        await waitForEventCount(page, HISTORY_PAGE_SIZE);

        // Past the page boundary.
        await loadMore.click();
        await waitForEventCount(page, SEEDED_EVENT_COUNT);
        await loadMore.waitFor({ state: "hidden" });

        expectSameIds(await history.unfilteredIds(), stored);
        const otherIds = new Set(other.events.map((event) => event.id));
        expect((await history.allIds()).filter((id) => otherIds.has(id))).toEqual([]);
      } finally {
        history.stop();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.history.none
  it(
    "HL-1398: records no update for a cancelled edit or a save the server rejects",
    async () => {
      const page = getE2ePage();
      const owner = await provisionWorkspaceIdentity();
      const manager = await signIn(page, await provisionManager(owner, "Cancel"));
      const original = `A sheltered port ${randomUUID().slice(0, 6)}`;
      const glossary = await seedGlossary(manager.organizationId, {
        concepts: { harbor: { "en-US": "harbor", "fr-FR": "port" } },
      });
      await db
        .update(schema.glossaryConcepts)
        .set({ definition: original })
        .where(eq(schema.glossaryConcepts.glossaryId, glossary.id));
      const conceptId = (await readTermIds(glossary.id)).harbor!.conceptId;
      const conceptPath = glossaryPath(owner, glossary.id, `/concepts/${conceptId}`);
      const stopAccepting = acceptDialogs(page);
      try {
        // Cancel an edit.
        await openConcept(page, conceptPath, original);
        await definitionField(page).fill(`Cancelled ${randomUUID().slice(0, 6)}`);
        await page
          .getByRole("button", { name: uiText(detailMessages.cancelTermAction), exact: true })
          .click();
        const leave = page.getByRole("button", {
          name: uiText(unsavedChangesLeaveGuardMessages.leave),
        });
        try {
          await leave.waitFor({ state: "visible", timeout: 5_000 });
          await leave.click();
        } catch {
          // Cancel left without asking.
        }
        await page.waitForURL((url) => url.pathname.endsWith(`/glossaries/${glossary.id}`), {
          timeout: UI_TIMEOUT_MS,
        });
        expect(await readDefinition(conceptId)).toBe(original);

        // The server rejects a save.
        await openConcept(page, conceptPath, original);
        const rejected = `Rejected ${randomUUID().slice(0, 6)}`;
        await definitionField(page).fill(rejected);
        const isConceptSave = (url: URL) =>
          url.pathname.endsWith(`/glossaries/${glossary.id}/concepts/${conceptId}`);
        const reject = async (route: Route) => {
          if (route.request().method() !== "PATCH") return route.fallback();
          await route.fulfill({
            status: 500,
            headers: { "access-control-allow-origin": "*" },
            json: { error: "internal_error" },
          });
        };
        await page.route(isConceptSave, reject);
        try {
          const [response] = await Promise.all([
            page.waitForResponse(
              (candidate) =>
                candidate.request().method() === "PATCH" && isConceptSave(new URL(candidate.url())),
              { timeout: UI_TIMEOUT_MS },
            ),
            clickWhenEnabled(page, uiText(detailMessages.saveChanges)),
          ]);
          expect(response.status()).toBe(500);
          await page
            .getByRole("button", { name: uiText(doneMarkMessages.saved), exact: true })
            .waitFor({ state: "hidden", timeout: 5_000 });
          // The draft stays so the person can try again.
          expect(await definitionField(page).inputValue()).toBe(rejected);
        } finally {
          await page.unroute(isConceptSave, reject);
        }
        expect(await readDefinition(conceptId)).toBe(original);

        // Neither left an update in the history.
        expect((await readHistory(glossary.id)).filter((e) => e.eventType === "updated")).toEqual(
          [],
        );
        await openActivity(page, owner, glossary.id);
        await waitForSettledPage(page);
        await filterByEventType(page, activityMessages.filterConcepts);
        await emptyHistory(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      } finally {
        stopAccepting();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey term.history
  it(
    "HL-1398: shows nothing for a search with no match, and recovers with Retry after a failed load",
    async () => {
      const page = getE2ePage();
      const owner = await provisionWorkspaceIdentity();
      const manager = await signIn(page, await provisionManager(owner, "Retry"));
      const glossary = await seedGlossary(manager.organizationId);
      const eventCount = 3;
      await seedHistoryEvents(
        {
          organizationId: manager.organizationId,
          glossaryId: glossary.id,
          actorUserId: manager.userId,
        },
        eventCount,
      );
      const stored = await readHistory(glossary.id);

      await openActivity(page, owner, glossary.id);
      await waitForEventCount(page, eventCount);
      await waitForSettledPage(page);

      await searchBox(page).fill(`no-such-event-${randomUUID()}`);
      await emptyHistory(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await historyEvents(page).count()).toBe(0);
      await searchBox(page).fill("");
      await waitForEventCount(page, eventCount);

      // The page retries a failed load a few times before it shows the error, so the history
      // fails until the error shows.
      let failing = true;
      const fail = async (route: Route) => {
        if (!failing || route.request().method() !== "GET") return route.fallback();
        await route.fulfill({
          status: 500,
          headers: { "access-control-allow-origin": "*" },
          json: { error: "internal_error" },
        });
      };
      const historyUrl = (url: URL) => isHistoryUrl(url, glossary.id);
      await page.route(historyUrl, fail);
      try {
        await openActivity(page, owner, glossary.id);
        await page
          .getByText(uiText(glossaryActivityFeedMessages.errorTitle), { exact: true })
          .waitFor({ state: "visible", timeout: 60_000 });
        expect(await historyEvents(page).count()).toBe(0);
        failing = false;

        const history = recordHistoryPages(page, glossary.id);
        try {
          await page
            .getByRole("button", { name: uiText(loadErrorMessages.retry), exact: true })
            .click();
          await waitForEventCount(page, eventCount);
          expectSameIds(await history.unfilteredIds(), stored);
        } finally {
          history.stop();
        }
      } finally {
        await page.unroute(historyUrl, fail);
      }
    },
    TEST_TIMEOUT_MS,
  );
});
