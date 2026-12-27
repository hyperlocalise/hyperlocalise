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
import { and, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorFilesSidebarMessages } from "@/packages/content-editor/opening-files/files-sidebar.messages";
import { projectFileTreeContextMenuMessages } from "@/packages/files/browsing-files/project-file-tree-context-menu.messages";
import { multilingualMessages } from "@/packages/content-editor/translating-all-languages/all-languages.messages";
import { contentEditorTmSearchMessages } from "@/packages/content-editor/reusing-translations/tm-search.messages";
import { contentEditorViewMenuMessages } from "../../packages/content-editor/using-toolbar/view-menu.messages";
import { contentEditorWorkspaceMessages } from "@/components/content-editor/shared/content-editor.messages";
import { contentEditorTargetEditorMessages } from "../../packages/content-editor/writing-translations/translation-field.messages";
import { CONTENT_EDITOR_LAYOUT_PRESET_LABELS } from "@/packages/content-editor/arranging-panels/layout-labels";
import { contentEditorLayoutOnboardingMessages } from "@/components/content-editor/workspace/content-editor-layout-onboarding.messages";
import { contentEditorLayoutMessages } from "@/packages/content-editor/arranging-panels/layout.messages";
import { contentEditorRowSizeMessages } from "@/packages/content-editor/choosing-row-size/row-size.messages";
import { contentEditorWorkspaceCompassMessages } from "@/packages/content-editor/arranging-panels/docking-compass.messages";
import { CONTENT_EDITOR_WORKSPACE_ID } from "@/components/content-editor/workspace/content-editor-workspace-dom";
import type { ContentEditorLayoutPresetId } from "@/packages/content-editor/arranging-panels/starting-layouts";
import { contentEditorViewTitleMessages } from "@/packages/content-editor/arranging-panels/panels.messages";
import { onboardingMessages } from "@/packages/workspace/onboarding/onboarding.messages";
import { db, schema } from "@/lib/database/client";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import {
  getE2ePage,
  loginAsIdentity,
  loginWithRole,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  chooseFilesPanelAction,
  contentEditorUrl,
  editorRow,
  filesPanelRow,
  openContentEditor,
  provisionEditorFixture,
  readTranslations,
  SAVED,
  saveDraft,
  seedSourceFile,
  seedTranslations,
  type SeededString,
} from "../helpers/content-editor-fixture";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { selectionResult } from "../helpers/done-mark";
import {
  choosePreference,
  openPreferences,
  preferenceSelect,
  waitForPreferences,
} from "../helpers/preferences-fixture";
import { readFileHidden } from "../helpers/project-files";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const EDITOR_TIMEOUT_MS = 30_000;
/** Time for the layout to follow a click, a key or a drop. */
const SETTLED = { timeout: 10_000, interval: 200 };
/** Time for a layout or a preference to reach the person's account. */
const ACCOUNT_SAVED = { timeout: 30_000, interval: 500 };
/** Long enough for an offer to have shown, had there been one. */
const OFFER_DELAY_MS = 1_000;
const WORKSPACE = `#${CONTENT_EDITOR_WORKSPACE_ID}`;
/** The browser's size in every test that does not change it: Playwright's default. */
const DEFAULT_VIEWPORT = { width: 1280, height: 720 };

/** Enough strings to fill the grid, so row size changes how many fit. */
const STRINGS: SeededString[] = Array.from({ length: 40 }, (_, index) => ({
  key: `layout.row${index + 1}`,
  sourceText: `Layout source ${index + 1}`,
  text: `Mise en page ${index + 1}`,
}));

type ViewId = keyof typeof contentEditorViewTitleMessages;
type Slot = "left" | "right" | "top" | "bottom" | "center";
type PanelState = { slot: Slot; tabsetId: string; collapsed: boolean; selected: boolean };

/** The view id the editor gives a panel: its registry id. File preview's differs from its key. */
const VIEW_IDS: Partial<Record<ViewId, string>> = { filePreview: "file-preview" };

function viewId(view: ViewId) {
  return VIEW_IDS[view] ?? view;
}

function panelName(view: ViewId) {
  return uiText(contentEditorViewTitleMessages[view]);
}

const compassText = contentEditorWorkspaceCompassMessages;

function gridName() {
  return panelName("grid");
}

// ---------------------------------------------------------------------------------------------
// Reading the layout from the DOM
// ---------------------------------------------------------------------------------------------

/** A panel's tab in the main window's workspace. Rails and hidden strips keep their tabs. */
function workspaceTab(page: Page, view: ViewId) {
  return page.locator(`${WORKSPACE} [data-tab][data-tab-id="${viewId(view)}"]`);
}

/** Whether a panel shows a tab: one that doesn't apply to the file keeps its place but none. */
async function tabShown(page: Page, view: ViewId) {
  const tab = workspaceTab(page, view);
  if ((await tab.count()) === 0) {
    return false;
  }
  return tab.first().evaluate((element) => element.getClientRects().length > 0);
}

function tabset(page: Page, tabsetId: string) {
  return page.locator(`${WORKSPACE} [data-tabset-id="${tabsetId}"]`);
}

/**
 * Where a panel is: the place its tabset has around the centre (which holds the translation box),
 * whether that tabset is tucked away, and whether the panel is its open tab. Null when the panel
 * is hidden. Read from the DOM, not from the saved layout.
 */
async function panelState(page: Page, view: ViewId): Promise<PanelState | null> {
  return page.evaluate(
    ({ workspaceId, id }) => {
      const workspace = document.getElementById(workspaceId);
      const tab = Array.from(workspace?.querySelectorAll<HTMLElement>("[data-tab]") ?? []).find(
        (element) => element.dataset.tabId === id,
      );
      const owner = tab?.closest<HTMLElement>("[data-tabset-id]");
      const center = workspace?.querySelector<HTMLElement>('[data-tabset-id="center"]');
      if (!tab || !owner || !center) {
        return null;
      }
      const state = {
        tabsetId: owner.dataset.tabsetId ?? "",
        collapsed: owner.hasAttribute("data-tabset-collapsed"),
        selected: tab.hasAttribute("data-tab-selected"),
      };
      if (owner === center) {
        return { ...state, slot: "center" as const };
      }
      const box = owner.getBoundingClientRect();
      const middle = center.getBoundingClientRect();
      const slack = 2;
      const slot =
        box.right <= middle.left + slack
          ? ("left" as const)
          : box.left >= middle.right - slack
            ? ("right" as const)
            : box.bottom <= middle.top + slack
              ? ("top" as const)
              : ("bottom" as const);
      return { ...state, slot };
    },
    { workspaceId: CONTENT_EDITOR_WORKSPACE_ID, id: viewId(view) },
  );
}

/** Waits until every panel named is in the place given; `null` means hidden. */
async function expectPlaces(page: Page, places: Partial<Record<ViewId, Slot | null>>) {
  await vi.waitFor(async () => {
    const actual: Record<string, Slot | null> = {};
    for (const view of Object.keys(places) as ViewId[]) {
      actual[view] = (await panelState(page, view))?.slot ?? null;
    }
    expect(actual).toEqual(places);
  }, SETTLED);
}

async function expectState(page: Page, view: ViewId, state: Partial<PanelState>) {
  await vi.waitFor(async () => {
    expect(await panelState(page, view)).toMatchObject(state);
  }, SETTLED);
}

/** The translation box of the open row: what no layout may hide. */
function translationBox(page: Page) {
  return page
    .getByRole("textbox", { name: uiText(contentEditorTargetEditorMessages.targetTranslationAria) })
    .first();
}

/** The translation box is on screen and nothing is drawn over its middle. */
async function expectTranslationBoxUncovered(page: Page, box: Locator = translationBox(page)) {
  await box.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
  await box.scrollIntoViewIfNeeded();
  await vi.waitFor(async () => {
    expect(
      await box.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const inView =
          rect.width > 0 &&
          rect.height > 0 &&
          rect.left >= 0 &&
          rect.top >= 0 &&
          rect.right <= window.innerWidth &&
          rect.bottom <= window.innerHeight;
        const hit = document.elementFromPoint(
          rect.left + rect.width / 2,
          rect.top + rect.height / 2,
        );
        return inView && !!hit && (element === hit || element.contains(hit));
      }),
    ).toBe(true);
  }, SETTLED);
}

function toast(page: Page, text: string | RegExp) {
  return page.locator("[data-sonner-toast]").filter({ hasText: text });
}

async function expectToast(
  page: Page,
  message: MessageDescriptor,
  panelOrValues?: ViewId | Record<string, string | number>,
) {
  const values =
    typeof panelOrValues === "string" ? { panel: panelName(panelOrValues) } : panelOrValues;
  await toast(page, uiText(message, values))
    .first()
    .waitFor({ state: "visible", timeout: SETTLED.timeout });
}

/** The live region the panels library reads its keyboard moves out from. */
function announcement(page: Page, text: string | RegExp) {
  return page.locator(`${WORKSPACE} [data-workspace-announcer]`).filter({ hasText: text });
}

/** The caption the compass shows over the editor: where a dragged panel would go. */
function compassCaption(page: Page) {
  return page.locator("[data-content-editor-compass] [data-compass-caption]");
}

// ---------------------------------------------------------------------------------------------
// Menus
// ---------------------------------------------------------------------------------------------

function viewMenuTrigger(page: Page) {
  return page.getByRole("button", { name: uiText(contentEditorViewMenuMessages.triggerAria) });
}

/** The editor's display menu, once open: the popover that holds the Lock layout switch. */
function displayMenu(page: Page) {
  return page.locator('[data-slot="popover-content"]').filter({
    has: page.getByRole("switch", { name: uiText(contentEditorLayoutMessages.lockLayout) }),
  });
}

/** Opens the display menu: layouts, row size, display switches, panels and layout actions. */
async function openViewMenu(page: Page) {
  // Switching between two panel tabs several times offers to show them side by side. The offer
  // sits over the menu's lower items, so decline it.
  const notNow = toast(page, /./).getByRole("button", {
    name: uiText(contentEditorLayoutOnboardingMessages.nudgeDecline),
    exact: true,
  });
  if (await notNow.isVisible()) {
    await notNow.click();
    await notNow.waitFor({ state: "hidden", timeout: SETTLED.timeout });
  }
  if ((await displayMenu(page).count()) === 0) {
    await viewMenuTrigger(page).click({ timeout: EDITOR_TIMEOUT_MS });
  }
  await displayMenu(page).waitFor({ state: "visible", timeout: SETTLED.timeout });
}

/**
 * Closes every open menu: Escape closes a panel's ⋯ menu a level at a time, and the display menu
 * closes from its button, so Escape never reaches a tour or toast it started.
 */
async function closeMenus(page: Page) {
  const menus = page.getByRole("menu");
  await vi.waitFor(async () => {
    if ((await menus.count()) > 0) {
      await page.keyboard.press("Escape");
    } else if ((await viewMenuTrigger(page).getAttribute("aria-expanded")) === "true") {
      // Not again while the menu fades out: that would open it.
      await viewMenuTrigger(page).click();
    }
    expect(await menus.count()).toBe(0);
    expect(await displayMenu(page).count()).toBe(0);
  }, SETTLED);
}

/** One of the layout actions at the foot of the display menu: Undo, Reset, the tour… */
function layoutAction(page: Page, item: MessageDescriptor) {
  return displayMenu(page).getByRole("button", { name: uiText(item), exact: true });
}

/** Chooses a layout action of the display menu, then closes the menu. */
async function chooseArrangeItem(page: Page, item: MessageDescriptor) {
  await openViewMenu(page);
  await layoutAction(page, item).click();
  await closeMenus(page);
}

function presetName(preset: ContentEditorLayoutPresetId) {
  return uiText(CONTENT_EDITOR_LAYOUT_PRESET_LABELS[preset].name);
}

/** Picks a starting layout from the display menu's Layout choices. */
async function applyPreset(page: Page, preset: ContentEditorLayoutPresetId) {
  await openViewMenu(page);
  await displayMenu(page)
    .getByRole("radio", { name: presetName(preset), exact: true })
    .click();
  await closeMenus(page);
}

async function resetLayout(page: Page) {
  await chooseArrangeItem(page, contentEditorLayoutMessages.resetLayout);
}

/** Opens the display menu, whose Panels chips show and hide each panel. */
async function openPanelsChecklist(page: Page) {
  await openViewMenu(page);
}

/** A panel's chip in the display menu: pressed while the panel shows. */
function panelCheckbox(page: Page, view: ViewId) {
  return displayMenu(page).getByRole("button", { name: panelName(view), exact: true });
}

function lockSwitch(page: Page) {
  return displayMenu(page).getByRole("switch", {
    name: uiText(contentEditorLayoutMessages.lockLayout),
  });
}

async function setLayoutLocked(page: Page, locked: boolean) {
  await openViewMenu(page);
  expect(await lockSwitch(page).getAttribute("aria-checked")).toBe(String(!locked));
  await lockSwitch(page).click();
  await closeMenus(page);
}

/** Asks which starting layout to use. The question opens over the menu. */
async function openLayoutQuestion(page: Page) {
  await openViewMenu(page);
  await layoutAction(page, contentEditorLayoutMessages.changeStartingLayout).click();
}

/** The tour is a layout action of the display menu. */
async function chooseHelpItem(page: Page, item: MessageDescriptor) {
  await chooseArrangeItem(page, item);
}

/** Opens a panel's ⋯ menu. The panel must be the open tab of its place. */
async function openPanelMenu(page: Page, view: ViewId) {
  await page
    .getByRole("button", {
      name: uiText(contentEditorLayoutMessages.panelMenu, { panel: panelName(view) }),
    })
    .click({ timeout: EDITOR_TIMEOUT_MS });
}

const SLOT_LABELS = {
  left: contentEditorLayoutMessages.slotLeft,
  right: contentEditorLayoutMessages.slotRight,
  top: contentEditorLayoutMessages.slotTop,
  bottom: contentEditorLayoutMessages.slotBottom,
} as const;

const MOVED_TOASTS = {
  left: contentEditorLayoutMessages.changeMovedLeft,
  right: contentEditorLayoutMessages.changeMovedRight,
  top: contentEditorLayoutMessages.changeMovedTop,
  bottom: contentEditorLayoutMessages.changeMovedBottom,
} as const;

async function movePanelWithMenu(page: Page, view: ViewId, slot: keyof typeof SLOT_LABELS) {
  await openPanelMenu(page, view);
  await page.getByRole("menuitem", { name: uiText(contentEditorLayoutMessages.moveTo) }).click();
  await page.getByRole("menuitem", { name: uiText(SLOT_LABELS[slot]) }).click();
}

/** Opens a panel by its tab, which also brings a tucked-away sidebar out. */
async function showPanelTab(page: Page, view: ViewId) {
  const current = await panelState(page, view);
  if (current?.selected && !current.collapsed) {
    return;
  }
  await workspaceTab(page, view).click();
  await expectState(page, view, { selected: true, collapsed: false });
}

// ---------------------------------------------------------------------------------------------
// Dragging
// ---------------------------------------------------------------------------------------------

async function center(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) {
    throw new Error("The element has no box on screen");
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Picks a panel up by its tab and pulls it past the drag threshold. */
async function startDrag(page: Page, view: ViewId) {
  const from = await center(workspaceTab(page, view));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 24, from.y + 24, { steps: 6 });
}

/** The area under a tabset's tabs, where the compass draws its targets for that tabset. */
function tabPanels(page: Page, tabsetId: string) {
  return tabset(page, tabsetId).locator("[data-tab-panels]").first();
}

/**
 * Where a drag ends, with the compass caption that names the place:
 * - `compass`: one of the targets the compass draws once the pointer is over `over`, such as
 *   `bottom` (a region of that tabset) or `edge-top` (an edge of the editor);
 * - no `compass`: `over` itself, such as a rail's icons, which take the panel as a tab.
 */
type DropTarget = { over: Locator; compass?: string; caption: string };

/** The compass target below the grid. */
function belowGrid(page: Page): DropTarget {
  return {
    over: tabPanels(page, "center"),
    compass: "bottom",
    caption: uiText(compassText.below, { panel: gridName() }),
  };
}

/**
 * Drags a panel to a target and drops it there, as the editor's docking stories do: over the
 * grid first, so the compass opens, then onto the target once it is highlighted and the caption
 * names the place.
 */
async function dragPanel(page: Page, view: ViewId, target: DropTarget) {
  await startDrag(page, view);
  const grid = await center(tabPanels(page, "center"));
  await page.mouse.move(grid.x, grid.y, { steps: 10 });
  await page
    .locator("[data-content-editor-compass]")
    .waitFor({ state: "attached", timeout: SETTLED.timeout });
  const over = await center(target.over);
  await page.mouse.move(over.x, over.y, { steps: 10 });
  if (target.compass) {
    const pad = page
      .locator(`[data-content-editor-compass] [data-compass-target="${target.compass}"]`)
      .first();
    await pad.waitFor({ state: "attached", timeout: SETTLED.timeout });
    const drop = await center(pad);
    await page.mouse.move(drop.x, drop.y, { steps: 6 });
    await vi.waitFor(async () => {
      expect(await pad.getAttribute("data-active"), target.compass).not.toBeNull();
    }, SETTLED);
  }
  await compassCaption(page)
    .filter({ hasText: target.caption })
    .waitFor({ state: "visible", timeout: SETTLED.timeout });
  await page.mouse.up();
  await page
    .locator("[data-content-editor-compass]")
    .waitFor({ state: "detached", timeout: SETTLED.timeout });
}

// ---------------------------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------------------------

type EditorSession = {
  page: Page;
  project: NativeProjectFixture;
  sourcePath: string;
};

/** Signs a new admin in and opens a new file in the editor, past its layout question and tour. */
async function openEditorAsNewPerson(): Promise<EditorSession> {
  const page = getE2ePage();
  await page.setViewportSize(DEFAULT_VIEWPORT);
  await page.context().clearCookies();
  const identity = await loginWithRole(page, "admin");
  const { project, file } = await provisionEditorFixture(identity, STRINGS);
  await openContentEditor(page, project, file.sourcePath);
  return { page, project, sourcePath: file.sourcePath };
}

function showHiddenFilesItem(page: Page) {
  return displayMenu(page).getByRole("switch", {
    name: uiText(contentEditorViewMenuMessages.showHiddenFiles),
  });
}

/** Turns View → Show hidden files on or off. */
async function setShowHiddenFiles(page: Page, shown: boolean) {
  await openViewMenu(page);
  const item = showHiddenFilesItem(page);
  if ((await item.getAttribute("aria-checked")) !== String(shown)) {
    await item.click();
  }
  await closeMenus(page);
}

async function reloadEditor(page: Page) {
  await page.reload({ waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.locator(WORKSPACE).waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
}

/**
 * Sets a person's row size, and makes their account forget the tips it has seen. The app saves a new
 * account's settings when its first page opens, so this waits for them: saved later, they would
 * replace this row size.
 */
async function setAccountDensity(userId: string, editorDensity: "comfortable" | "compact") {
  await vi.waitFor(async () => {
    const changed = await db
      .update(schema.userPreferences)
      .set({ editorDensity, editorTipsSeen: [] })
      .where(eq(schema.userPreferences.userId, userId))
      .returning({ userId: schema.userPreferences.userId });
    expect(changed).toHaveLength(1);
  }, ACCOUNT_SAVED);
}

async function readAccountDensity(userId: string) {
  const [row] = await db
    .select({ editorDensity: schema.userPreferences.editorDensity })
    .from(schema.userPreferences)
    .where(eq(schema.userPreferences.userId, userId));
  return row?.editorDensity ?? null;
}

/** Makes one person's account and browser forget the editor tips they have seen. */
async function forgetTips(page: Page, userId: string) {
  await db
    .update(schema.userPreferences)
    .set({ editorTipsSeen: [] })
    .where(eq(schema.userPreferences.userId, userId));
  await page.evaluate(() => localStorage.clear());
}

/** How many rows fit whole inside the centre, the grid's place. */
async function rowsInView(page: Page) {
  return page.evaluate((workspaceId) => {
    const center = document
      .getElementById(workspaceId)
      ?.querySelector('[data-tabset-id="center"]')
      ?.getBoundingClientRect();
    if (!center) {
      return 0;
    }
    return Array.from(document.querySelectorAll("[data-segment-row]")).filter((row) => {
      const rect = row.getBoundingClientRect();
      return rect.height > 0 && rect.top >= center.top && rect.bottom <= center.bottom;
    }).length;
  }, CONTENT_EDITOR_WORKSPACE_ID);
}

function rowSizeSelect(page: Page) {
  return displayMenu(page).getByRole("combobox", {
    name: uiText(contentEditorRowSizeMessages.rowSizeGroup),
  });
}

async function chooseRowSize(page: Page, size: MessageDescriptor) {
  await openViewMenu(page);
  await rowSizeSelect(page).selectOption({ label: uiText(size) });
  await closeMenus(page);
}

/** The text size control of the display menu: smaller, the size itself, larger. */
function textSizeStepper(page: Page) {
  return displayMenu(page).getByRole("group", {
    name: uiText(contentEditorRowSizeMessages.textSize),
    exact: true,
  });
}

/** Height of this text's letters on screen, in CSS pixels. */
async function fontSizeOf(text: Locator) {
  return text.evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
}

/** How an element's text is set: sizes in pixels, and the way it runs. */
function textStyleOf(text: Locator) {
  return text.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      fontSize: Number.parseFloat(style.fontSize),
      lineHeight: Number.parseFloat(style.lineHeight),
      direction: style.direction,
    };
  });
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ---------------------------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------------------------

/** Where each starting layout puts its panels, for the strings of a JSON file. */
const STARTING_LAYOUTS: {
  preset: ContentEditorLayoutPresetId;
  places: Partial<Record<ViewId, Slot>>;
}[] = [
  { preset: "sidebars", places: { files: "left", grid: "center", tm: "right", qa: "right" } },
  {
    preset: "grid-context",
    places: { key: "top", grid: "center", tm: "right", qa: "right", comments: "right" },
  },
  { preset: "review", places: { grid: "center", qa: "bottom", comments: "bottom", tm: "right" } },
  { preset: "visual", places: { filePreview: "center", grid: "center", segment: "right" } },
  {
    preset: "all-languages",
    places: { multilingual: "center", tm: "bottom", comments: "bottom", qa: "right" },
  },
];

describe("content editor layout", () => {
  useE2eBrowser();

  describe("starting layout", () => {
    // @journey editor.layout
    // @journey editor.layout.familiar
    it.each(STARTING_LAYOUTS)(
      "opens the $preset starting layout with its panels in place",
      async ({ preset, places }) => {
        const { page } = await openEditorAsNewPerson();
        await openLayoutQuestion(page);

        await page
          .getByText(uiText(contentEditorLayoutOnboardingMessages.pickerTitle))
          .waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
        const labels = CONTENT_EDITOR_LAYOUT_PRESET_LABELS[preset];
        await page
          .getByRole("button", {
            name: `${uiText(labels.name)} ${uiText(labels.hint)}`,
          })
          .click();
        // The tour follows the choice.
        await page
          .getByRole("button", {
            name: uiText(contentEditorLayoutOnboardingMessages.skipTour),
            exact: true,
          })
          .click({ timeout: EDITOR_TIMEOUT_MS });

        await expectPlaces(page, places);
        if (preset === "all-languages") {
          await page.locator(WORKSPACE).getByText("Mise en page 1", { exact: true }).click();
          // The cell opens the same editor as the grid: a text box, not a `<textarea>`.
          await expectTranslationBoxUncovered(
            page,
            page.locator(`${WORKSPACE} [role='textbox'][contenteditable='true']`).first(),
          );
        } else {
          await expectTranslationBoxUncovered(page);
        }
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.layout
    it(
      "steps through the tour, and a skipped tour does not come back",
      async () => {
        const { page } = await openEditorAsNewPerson();
        await openLayoutQuestion(page);
        await page
          .getByRole("button", { name: uiText(onboardingMessages.skip), exact: true })
          .click({ timeout: EDITOR_TIMEOUT_MS });

        // Skipping the layout question starts the tour.
        const steps = [
          contentEditorLayoutOnboardingMessages.tourCenterTitle,
          contentEditorLayoutOnboardingMessages.tourPanelsTitle,
          contentEditorLayoutOnboardingMessages.tourLayoutTitle,
        ];
        for (const [index, title] of steps.entries()) {
          await page
            .getByText(uiText(title))
            .waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
          const last = index === steps.length - 1;
          await page
            .getByRole("button", {
              name: uiText(last ? onboardingMessages.done : onboardingMessages.next),
              exact: true,
            })
            .click();
        }
        await page
          .getByText(uiText(steps.at(-1)!))
          .waitFor({ state: "hidden", timeout: SETTLED.timeout });

        await chooseHelpItem(page, contentEditorLayoutMessages.takeTour);
        await page
          .getByText(uiText(steps[0]!))
          .waitFor({ state: "visible", timeout: SETTLED.timeout });
        await page
          .getByRole("button", {
            name: uiText(contentEditorLayoutOnboardingMessages.skipTour),
            exact: true,
          })
          .click();
        await page.getByText(uiText(steps[0]!)).waitFor({ state: "hidden" });

        await reloadEditor(page);
        await translationBox(page).waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
        // Give the guidance time to open, if it were going to.
        await page.waitForTimeout(2_000);
        expect(
          await page.getByText(uiText(contentEditorLayoutOnboardingMessages.pickerTitle)).count(),
        ).toBe(0);
        expect(await page.getByText(uiText(steps[0]!)).count()).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );
  });

  describe("panels", () => {
    // @journey editor.layout.panels
    it(
      "hides a panel from its menu and from View, and shows it again",
      async () => {
        const { page } = await openEditorAsNewPerson();
        await expectPlaces(page, { tm: "right", key: "right" });

        await openPanelMenu(page, "tm");
        await page
          .getByRole("menuitem", { name: uiText(contentEditorLayoutMessages.hide) })
          .click();
        await expectToast(page, contentEditorLayoutMessages.changeHidden, "tm");
        await expectPlaces(page, { tm: null });

        await openPanelsChecklist(page);
        await expect(panelCheckbox(page, "tm").getAttribute("aria-pressed")).resolves.toBe("false");
        await panelCheckbox(page, "tm").click();
        await closeMenus(page);
        await expectToast(page, contentEditorLayoutMessages.changeShown, "tm");
        await expectPlaces(page, { tm: "right" });

        await openPanelsChecklist(page);
        await panelCheckbox(page, "key").click();
        await closeMenus(page);
        await expectToast(page, contentEditorLayoutMessages.changeHidden, "key");
        await expectPlaces(page, { key: null, tm: "right" });
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.layout.panels
    it(
      "collapses a panel into its rail and expands it from its tab",
      async () => {
        const { page } = await openEditorAsNewPerson();
        await showPanelTab(page, "tm");

        await openPanelMenu(page, "tm");
        await page
          .getByRole("menuitem", { name: uiText(contentEditorLayoutMessages.collapse) })
          .click();
        await expectState(page, "tm", { slot: "right", collapsed: true });
        await expectTranslationBoxUncovered(page);

        await workspaceTab(page, "tm").click();
        await expectState(page, "tm", { slot: "right", collapsed: false, selected: true });
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.layout.panels
    it(
      "moves a panel to each place with Move to, and the toast names the place",
      async () => {
        const { page } = await openEditorAsNewPerson();
        await showPanelTab(page, "tm");

        for (const slot of ["bottom", "top", "left", "right"] as const) {
          await movePanelWithMenu(page, "tm", slot);
          await expectToast(page, MOVED_TOASTS[slot], "tm");
          await expectState(page, "tm", { slot });
          await showPanelTab(page, "tm");
        }
        await expectTranslationBoxUncovered(page);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.layout.panels
    it(
      "keeps each panel's state when two panels share a place as tabs",
      async () => {
        const { page } = await openEditorAsNewPerson();
        await showPanelTab(page, "tm");
        const tm = await panelState(page, "tm");
        const key = await panelState(page, "key");
        // The right sidebar holds them both, one tab each.
        expect(key?.tabsetId).toBe(tm?.tabsetId);

        const search = page
          .getByTestId("content-editor-panel-tm")
          .getByRole("searchbox", { name: uiText(contentEditorTmSearchMessages.inputLabel) });
        await search.fill("Layout source");

        await showPanelTab(page, "key");
        await expectState(page, "tm", { selected: false });
        await showPanelTab(page, "tm");
        await expect(search.inputValue()).resolves.toBe("Layout source");
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.layout.panels
    it(
      "shows, hides and resizes the files panel",
      async () => {
        const { page } = await openEditorAsNewPerson();
        await showPanelTab(page, "files");
        const files = await panelState(page, "files");
        expect(files?.slot).toBe("left");

        // Resize by dragging the line between the files and the strings.
        const sidebar = tabset(page, files!.tabsetId);
        const before = (await sidebar.boundingBox())!.width;
        const separator = page.locator(`${WORKSPACE} [role="separator"]`).first();
        const grip = await center(separator);
        await page.mouse.move(grip.x, grip.y);
        await page.mouse.down();
        await page.mouse.move(grip.x + 120, grip.y, { steps: 10 });
        await page.mouse.up();
        await vi.waitFor(async () => {
          expect((await sidebar.boundingBox())!.width).toBeGreaterThan(before + 60);
        }, SETTLED);

        for (const collapsed of [true, false]) {
          await openViewMenu(page);
          // The label ends with the panel's shortcut.
          await displayMenu(page)
            .getByRole("switch", {
              name: new RegExp(
                `^${escapeRegExp(uiText(contentEditorViewMenuMessages.filesPanel))}`,
              ),
            })
            .click();
          await closeMenus(page);
          await expectState(page, "files", { slot: "left", collapsed });
        }
      },
      TEST_TIMEOUT_MS,
    );

    // @journey files.hide
    it(
      "lets a manager hide a file for everyone, and shows it again from View",
      async () => {
        // A localization manager is the least a person needs to be to hide a file.
        const page = getE2ePage();
        await page.setViewportSize(DEFAULT_VIEWPORT);
        await page.context().clearCookies();
        const owner = await loginWithRole(page, "localization_manager");
        const { project, file } = await provisionEditorFixture(owner, STRINGS);
        const other = await seedSourceFile(project, "locales/other-hidden.json", [
          { key: "other.title", sourceText: "Other file title", text: "Titre de l'autre fichier" },
        ]);
        await openContentEditor(page, project, file.sourcePath);
        await showPanelTab(page, "files");
        await filesPanelRow(page, other.sourcePath).waitFor({ timeout: EDITOR_TIMEOUT_MS });

        // No file is hidden yet, so View has nothing to show.
        await openViewMenu(page);
        expect(await showHiddenFilesItem(page).count()).toBe(0);
        await closeMenus(page);

        await chooseFilesPanelAction(
          page,
          other.sourcePath,
          projectFileTreeContextMenuMessages.hideFile,
        );
        await selectionResult(
          page,
          uiText(contentEditorFilesSidebarMessages.fileHidden, { filename: "other-hidden.json" }),
        )
          .first()
          .waitFor({ state: "visible", timeout: SETTLED.timeout });
        await vi.waitFor(async () => {
          expect(await readFileHidden(project.projectId, other.sourcePath)).toBe(true);
        }, SETTLED);

        // Hidden files show until View says otherwise.
        await openViewMenu(page);
        expect(await showHiddenFilesItem(page).getAttribute("aria-checked")).toBe("true");
        await closeMenus(page);
        await setShowHiddenFiles(page, false);
        await filesPanelRow(page, other.sourcePath).waitFor({
          state: "detached",
          timeout: SETTLED.timeout,
        });
        expect(await filesPanelRow(page, file.sourcePath).count()).toBe(1);

        // The open file stays in the list even when it is hidden.
        await chooseFilesPanelAction(
          page,
          file.sourcePath,
          projectFileTreeContextMenuMessages.hideFile,
        );
        await vi.waitFor(async () => {
          expect(await readFileHidden(project.projectId, file.sourcePath)).toBe(true);
        }, SETTLED);
        await reloadEditor(page);
        await showPanelTab(page, "files");
        await filesPanelRow(page, file.sourcePath).waitFor({ timeout: EDITOR_TIMEOUT_MS });
        expect(await filesPanelRow(page, other.sourcePath).count()).toBe(0);

        // A teammate sees the same files hidden: the choice is for the whole project.
        const teammate = await provisionWorkspaceMember(owner, "translator");
        const [teammateUser] = await db
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(eq(schema.users.workosUserId, teammate.workosUserId));
        await ensureDefaultWorkspaceTeamMembership({
          organizationId: project.organizationId,
          userId: teammateUser!.id,
        });
        await page.context().clearCookies();
        await loginAsIdentity(page, teammate);
        await openContentEditor(page, project, file.sourcePath);
        await showPanelTab(page, "files");
        // Show hidden files is kept in this browser, so set it both ways.
        await setShowHiddenFiles(page, true);
        await filesPanelRow(page, other.sourcePath).waitFor({ timeout: EDITOR_TIMEOUT_MS });
        await setShowHiddenFiles(page, false);
        await filesPanelRow(page, other.sourcePath).waitFor({
          state: "detached",
          timeout: SETTLED.timeout,
        });
        expect(await filesPanelRow(page, file.sourcePath).count()).toBe(1);
        // A translator has no file menu to bring them back.
        await filesPanelRow(page, file.sourcePath).hover();
        expect(await page.getByRole("button", { name: "Options", exact: true }).count()).toBe(0);

        // Back as the manager, bring both files back.
        await page.context().clearCookies();
        await loginAsIdentity(page, owner);
        await openContentEditor(page, project, file.sourcePath);
        await showPanelTab(page, "files");
        await setShowHiddenFiles(page, true);
        for (const sourcePath of [other.sourcePath, file.sourcePath]) {
          await chooseFilesPanelAction(
            page,
            sourcePath,
            projectFileTreeContextMenuMessages.showFile,
          );
          await vi.waitFor(async () => {
            expect(await readFileHidden(project.projectId, sourcePath)).toBe(false);
          }, SETTLED);
        }
        await reloadEditor(page);
        await openViewMenu(page);
        expect(await showHiddenFilesItem(page).count()).toBe(0);
        await closeMenus(page);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey files.hide
    it.each(["developer", "reviewer", "translator"] as const)(
      "never lets a %s hide a file",
      async (role) => {
        const page = getE2ePage();
        await page.setViewportSize(DEFAULT_VIEWPORT);
        await page.context().clearCookies();
        const owner = await loginWithRole(page, "admin");
        const { project, file } = await provisionEditorFixture(owner, STRINGS);
        const other = await seedSourceFile(project, "locales/other-visible.json", [
          { key: "other.title", sourceText: "Other file title", text: "Titre de l'autre fichier" },
        ]);

        const person = await provisionWorkspaceMember(owner, role);
        const [personUser] = await db
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(eq(schema.users.workosUserId, person.workosUserId));
        await ensureDefaultWorkspaceTeamMembership({
          organizationId: project.organizationId,
          userId: personUser!.id,
        });
        await page.context().clearCookies();
        await loginAsIdentity(page, person);
        // Reuse the editor's own bearer token for a direct call.
        const [request] = await Promise.all([
          page.waitForRequest(
            (r) =>
              r.method() === "GET" && new URL(r.url()).pathname.endsWith("/files/detail/cat/queue"),
          ),
          openContentEditor(page, project, file.sourcePath),
        ]);
        const authorization = await request.headerValue("authorization");
        await showPanelTab(page, "files");

        // Their files panel has no file menu.
        await filesPanelRow(page, other.sourcePath).hover({ timeout: EDITOR_TIMEOUT_MS });
        expect(await page.getByRole("button", { name: "Options", exact: true }).count()).toBe(0);

        // go-svc refuses the write too.
        const base = request.url().split("/files/detail/cat/queue")[0]!;
        const response = await page.request.put(`${base}/files/hidden`, {
          headers: { authorization: authorization! },
          data: { sourcePath: other.sourcePath, isHidden: true },
        });
        expect(response.status()).toBe(403);
        expect(await readFileHidden(project.projectId, other.sourcePath)).toBe(false);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.layout.panels
    it(
      "moves focus and the panels with the panel shortcuts",
      async () => {
        const { page } = await openEditorAsNewPerson();
        await showPanelTab(page, "tm");
        // Panel shortcuts don't fire from a text field.
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

        const focusedTab = () =>
          page.evaluate(
            (workspaceId) =>
              document.activeElement?.closest("[data-tab]") &&
              document.getElementById(workspaceId)?.contains(document.activeElement)
                ? (document.activeElement.closest<HTMLElement>("[data-tab]")?.dataset.tabId ?? null)
                : null,
            CONTENT_EDITOR_WORKSPACE_ID,
          );
        await page.keyboard.press("ControlOrMeta+Alt+Digit1");
        await vi.waitFor(async () => expect(await focusedTab()).not.toBeNull(), SETTLED);
        const first = await focusedTab();
        await page.keyboard.press("ControlOrMeta+Alt+Digit2");
        await vi.waitFor(async () => {
          const second = await focusedTab();
          expect(second).not.toBeNull();
          expect(second).not.toBe(first);
        }, SETTLED);

        // The panels library draws a maximized panel in an overlay inside the workspace.
        const maximized = page.locator(`${WORKSPACE} [data-workspace-maximized]`);
        await page.keyboard.press("ControlOrMeta+Alt+Enter");
        await vi.waitFor(async () => {
          expect(await maximized.count()).toBe(1);
        }, SETTLED);
        await expectTranslationBoxUncovered(page);
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.keyboard.press("ControlOrMeta+Alt+Enter");
        await vi.waitFor(async () => {
          expect(await maximized.count()).toBe(0);
        }, SETTLED);

        // Details: the right sidebar.
        await page.keyboard.press("ControlOrMeta+Alt+KeyB");
        await expectState(page, "tm", { slot: "right", collapsed: true });
        await page.keyboard.press("ControlOrMeta+Alt+KeyB");
        await expectState(page, "tm", { slot: "right", collapsed: false });

        // Files: the left sidebar.
        const filesCollapsed = (await panelState(page, "files"))!.collapsed;
        await page.keyboard.press("ControlOrMeta+KeyB");
        await expectState(page, "files", { slot: "left", collapsed: !filesCollapsed });
        await page.keyboard.press("ControlOrMeta+KeyB");
        await expectState(page, "files", { slot: "left", collapsed: filesCollapsed });

        // Bottom: once a panel is there.
        await movePanelWithMenu(page, "tm", "bottom");
        await expectState(page, "tm", { slot: "bottom", collapsed: false });
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.keyboard.press("ControlOrMeta+KeyJ");
        await expectState(page, "tm", { slot: "bottom", collapsed: true });
        await page.keyboard.press("ControlOrMeta+KeyJ");
        await expectState(page, "tm", { slot: "bottom", collapsed: false });
      },
      TEST_TIMEOUT_MS,
    );
  });

  describe("row size", () => {
    // @journey editor.layout.rows
    it(
      "fits more rows in Compact, and the row size prompt stops after Keep current or Try it",
      async () => {
        const page = getE2ePage();
        await page.setViewportSize(DEFAULT_VIEWPORT);
        await page.context().clearCookies();
        const identity = await loginWithRole(page, "admin");
        const { project, file } = await provisionEditorFixture(identity, STRINGS);
        // New accounts start Compact; the prompt is for people still on Comfortable.
        await setAccountDensity(project.userId, "comfortable");
        await openContentEditor(page, project, file.sourcePath);

        const prompt = page.getByRole("region", {
          name: uiText(contentEditorRowSizeMessages.promptTitle),
        });
        await prompt.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
        await prompt
          .getByRole("button", { name: uiText(contentEditorRowSizeMessages.promptKeep) })
          .click();
        await prompt.waitFor({ state: "hidden" });
        await reloadEditor(page);
        await translationBox(page).waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
        expect(await prompt.count()).toBe(0);

        // Comfortable against Compact, in the same window.
        await editorRow(page, "Layout source 1").first().waitFor({ state: "visible" });
        await chooseRowSize(page, contentEditorRowSizeMessages.comfortable);
        const comfortable = await rowsInView(page);
        await chooseRowSize(page, contentEditorRowSizeMessages.compact);
        await vi.waitFor(async () => {
          expect(await rowsInView(page)).toBeGreaterThan(comfortable);
        }, SETTLED);

        // Compact is saved before the account is set back, or it would land on top.
        await vi.waitFor(async () => {
          expect(await readAccountDensity(project.userId)).toBe("compact");
        }, ACCOUNT_SAVED);

        // Asked again, Try it changes the row size and stops the prompt too.
        await setAccountDensity(project.userId, "comfortable");
        await forgetTips(page, project.userId);
        await reloadEditor(page);
        await prompt.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
        await prompt
          .getByRole("button", { name: uiText(contentEditorRowSizeMessages.promptTry) })
          .click();
        await prompt.waitFor({ state: "hidden" });
        await vi.waitFor(async () => {
          expect(await readAccountDensity(project.userId)).toBe("compact");
        }, ACCOUNT_SAVED);
        await openViewMenu(page);
        await expect(rowSizeSelect(page).inputValue()).resolves.toBe("compact");
        await closeMenus(page);
        await reloadEditor(page);
        await translationBox(page).waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
        expect(await prompt.count()).toBe(0);
      },
      TEST_TIMEOUT_MS,
    );
  });

  describe("scripts", () => {
    // @journey home.language.scripts
    it(
      "gives Thai, Arabic and Japanese larger letters and taller lines than French",
      async () => {
        const page = getE2ePage();
        await page.setViewportSize(DEFAULT_VIEWPORT);
        await page.context().clearCookies();
        const identity = await loginWithRole(page, "admin");
        const translations = {
          "th-TH": "บันทึกการเปลี่ยนแปลงของคุณ",
          ar: "احفظ تغييراتك",
          "ja-JP": "変更を保存してください",
        };
        // The editor opens the first row by itself, and the other one keeps its plain text.
        const { project, file } = await provisionEditorFixture(
          identity,
          [
            { key: "first", sourceText: "Open the settings", text: "Ouvrez les réglages" },
            {
              key: "second",
              sourceText: "Save your changes",
              text: "Enregistrez vos modifications",
            },
          ],
          { targetLocales: ["fr-FR", ...Object.keys(translations)] },
        );
        for (const [locale, text] of Object.entries(translations)) {
          await seedTranslations(project, locale, { second: { text, status: "needs_review" } });
        }
        /** The source and the translation of the closed row, in one language. */
        const readRow = async (locale: string, translation: string) => {
          await openContentEditor(page, project, file.sourcePath, undefined, locale);
          const row = editorRow(page, "Save your changes");
          const texts = row.locator('[data-slot="segment-text"]');
          const target = texts.filter({ hasText: translation });
          await target.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
          return {
            source: await textStyleOf(texts.filter({ hasText: "Save your changes" })),
            translation: await textStyleOf(target),
          };
        };

        const french = await readRow("fr-FR", "Enregistrez vos modifications");
        expect(french.translation).toEqual(french.source);
        for (const [locale, text] of Object.entries(translations)) {
          const row = await readRow(locale, text);
          expect(row.translation, locale).toEqual({
            fontSize: french.translation.fontSize + 1,
            lineHeight: french.translation.lineHeight + 2,
            direction: locale === "ar" ? "rtl" : "ltr",
          });
          // The English beside it keeps its size, and the lines of both stay side by side.
          expect(row.source, locale).toEqual({
            ...french.source,
            lineHeight: row.translation.lineHeight,
          });
        }
      },
      TEST_TIMEOUT_MS,
    );
  });

  describe("text size", () => {
    // @journey editor.layout.text-size
    it(
      "enlarges sources and translations from the menu, the keyboard and Preferences, for the account",
      async () => {
        const page = getE2ePage();
        await page.setViewportSize(DEFAULT_VIEWPORT);
        await page.context().clearCookies();
        const identity = await loginWithRole(page, "admin");
        const { project, file } = await provisionEditorFixture(identity, STRINGS);
        await openContentEditor(page, project, file.sourcePath);
        await waitForPreferences(project.userId, { editorTextSize: 100 });

        const source = editorRow(page, "Layout source 1")
          .first()
          .getByText("Layout source 1", { exact: true })
          .first();
        const translation = editorRow(page, "Layout source 3")
          .first()
          .getByText("Mise en page 3", { exact: true })
          .first();
        await source.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
        const normal = {
          source: await fontSizeOf(source),
          translation: await fontSizeOf(translation),
          box: await fontSizeOf(translationBox(page)),
          rows: await rowsInView(page),
        };
        /** The text follows the size, and the account keeps it. */
        const expectTextSize = async (percent: number) => {
          await vi.waitFor(async () => {
            const scale = percent / 100;
            expect(await fontSizeOf(source)).toBeCloseTo(normal.source * scale, 1);
            expect(await fontSizeOf(translation)).toBeCloseTo(normal.translation * scale, 1);
            expect(await fontSizeOf(translationBox(page))).toBeCloseTo(normal.box * scale, 1);
          }, SETTLED);
          await waitForPreferences(project.userId, { editorTextSize: percent });
        };

        // The menu stays open between two steps, and the size in the middle goes back to normal.
        await openViewMenu(page);
        const larger = textSizeStepper(page).getByRole("button", {
          name: uiText(contentEditorRowSizeMessages.largerText),
          exact: true,
        });
        const smaller = textSizeStepper(page).getByRole("button", {
          name: uiText(contentEditorRowSizeMessages.smallerText),
          exact: true,
        });
        expect(await smaller.isDisabled()).toBe(true);
        await larger.click();
        await larger.click();
        await expectTextSize(125);
        await textSizeStepper(page)
          .getByRole("button", {
            name: uiText(contentEditorRowSizeMessages.resetTextSize, { size: 1.25 }),
            exact: true,
          })
          .click();
        await expectTextSize(100);
        await closeMenus(page);

        // From the keyboard while writing, up to 200% and no further. Nothing is typed.
        const box = translationBox(page);
        await box.click();
        const written = await box.innerText();
        for (const size of [110, 125, 150, 175, 200, 200]) {
          await page.keyboard.press("ControlOrMeta+Shift+Period");
          await expectTextSize(size);
        }
        expect(await box.innerText()).toBe(written);
        expect(await rowsInView(page)).toBeLessThan(normal.rows);
        await page.keyboard.press("ControlOrMeta+Shift+Comma");
        await expectTextSize(175);

        // The account decides, not what this browser remembers of the editor.
        await page.evaluate(() => localStorage.clear());
        await reloadEditor(page);
        await expectTextSize(175);

        // The same setting in Preferences.
        await openPreferences(page, project.organizationSlug);
        const setting = preferenceSelect(page, "textSizeLabel");
        await expect(setting.innerText()).resolves.toContain("175%");
        await choosePreference(page, "textSizeLabel", "110%");
        await waitForPreferences(project.userId, { editorTextSize: 110 });
        await openContentEditor(page, project, file.sourcePath);
        await expectTextSize(110);
      },
      TEST_TIMEOUT_MS,
    );
  });

  describe("dragging and keyboard moves", () => {
    /**
     * Each kind of drop target, from TM's place in the right sidebar. The sidebars' rails line
     * the left and right edges, so those edges have no target of their own: a drop there goes
     * into the rail.
     */
    const DROPS: {
      name: string;
      target: (page: Page) => DropTarget;
      slot: Slot;
      /** The panel it joins as a tab, when it joins one. */
      joins?: ViewId;
    }[] = [
      {
        name: "below the grid",
        target: (page) => ({
          over: tabPanels(page, "center"),
          compass: "bottom",
          caption: uiText(compassText.below, { panel: gridName() }),
        }),
        slot: "bottom",
      },
      {
        name: "above the grid",
        target: (page) => ({
          over: tabPanels(page, "center"),
          compass: "top",
          caption: uiText(compassText.above, { panel: gridName() }),
        }),
        slot: "top",
      },
      {
        name: "left of the grid",
        target: (page) => ({
          over: tabPanels(page, "center"),
          compass: "left",
          caption: uiText(compassText.leftOf, { panel: gridName() }),
        }),
        slot: "left",
      },
      {
        name: "as a tab next to the files",
        target: (page) => ({
          over: tabPanels(page, "left"),
          compass: "center",
          caption: uiText(compassText.addAsTab, { panel: panelName("files") }),
        }),
        slot: "left",
        joins: "files",
      },
      {
        name: "into the left rail",
        target: (page) => ({
          over: tabset(page, "left").locator("[data-tab-list]").first(),
          caption: uiText(compassText.intoLeftRail),
        }),
        slot: "left",
        joins: "files",
      },
      {
        name: "along the top edge",
        target: (page) => ({
          over: tabPanels(page, "center"),
          compass: "edge-top",
          caption: uiText(compassText.alongTop),
        }),
        slot: "top",
      },
      {
        name: "along the bottom edge",
        target: (page) => ({
          over: tabPanels(page, "center"),
          compass: "edge-bottom",
          caption: uiText(compassText.alongBottom),
        }),
        slot: "bottom",
      },
    ];

    // @journey editor.layout.panels
    it(
      "drops a panel on each kind of target, where the compass shows it",
      async () => {
        const { page } = await openEditorAsNewPerson();
        await showPanelTab(page, "files");

        for (const drop of DROPS) {
          await resetLayout(page);
          await expectPlaces(page, { tm: "right", files: "left" });
          await showPanelTab(page, "files");

          await dragPanel(page, "tm", drop.target(page));

          const moved = await vi.waitFor(async () => {
            const state = await panelState(page, "tm");
            expect(state?.slot, drop.name).toBe(drop.slot);
            return state!;
          }, SETTLED);
          const files = await panelState(page, "files");
          if (drop.joins) {
            expect(moved.tabsetId, drop.name).toBe(files?.tabsetId);
          } else {
            expect(moved.tabsetId, drop.name).not.toBe(files?.tabsetId);
          }
          await expectTranslationBoxUncovered(page);
        }
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.layout.panels
    it(
      "leaves a panel where it was when it is dropped outside any target",
      async () => {
        const { page } = await openEditorAsNewPerson();
        await showPanelTab(page, "tm");
        const before = await panelState(page, "tm");

        await startDrag(page, "tm");
        const grid = await center(tabPanels(page, "center"));
        await page.mouse.move(grid.x, grid.y, { steps: 10 });
        await page
          .locator("[data-content-editor-compass]")
          .waitFor({ state: "attached", timeout: SETTLED.timeout });
        // Above the editor: the page header, outside the workspace.
        const workspace = (await page.locator(WORKSPACE).boundingBox())!;
        await page.mouse.move(workspace.x + workspace.width / 2, Math.max(workspace.y - 20, 2), {
          steps: 10,
        });
        await page.mouse.up();

        await page
          .locator("[data-content-editor-compass]")
          .waitFor({ state: "detached", timeout: SETTLED.timeout });
        expect(await panelState(page, "tm")).toMatchObject({
          slot: before!.slot,
          tabsetId: before!.tabsetId,
        });
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.layout.panels
    // @journey editor.layout.keyboard
    it(
      "moves a panel with the keyboard, and Esc leaves it where it was",
      async () => {
        const { page } = await openEditorAsNewPerson();
        await showPanelTab(page, "tm");
        const before = (await panelState(page, "tm"))!;
        const tm = panelName("tm");

        // Esc: the panel stays.
        await workspaceTab(page, "tm").focus();
        await page.keyboard.press("Control+KeyM");
        await announcement(page, uiText(compassText.keyboardMoveStart, { panel: tm }))
          .first()
          .waitFor({ state: "attached", timeout: SETTLED.timeout });
        await page.keyboard.press("ArrowDown");
        await announcement(page, uiPattern(compassText.keyboardMoveTarget))
          .first()
          .waitFor({ state: "attached", timeout: SETTLED.timeout });
        await page.keyboard.press("Escape");
        await announcement(page, uiText(compassText.keyboardMoveCancel, { panel: tm }))
          .first()
          .waitFor({ state: "attached", timeout: SETTLED.timeout });
        expect(await panelState(page, "tm")).toMatchObject({
          slot: before.slot,
          tabsetId: before.tabsetId,
        });

        // Enter: step through the places until "Below Grid", which the caption shows too.
        const below = uiText(compassText.below, { panel: gridName() });
        await workspaceTab(page, "tm").focus();
        await page.keyboard.press("Control+KeyM");
        let found = false;
        for (let step = 0; step < 40 && !found; step += 1) {
          await page.keyboard.press("ArrowDown");
          await compassCaption(page)
            .first()
            .waitFor({ state: "visible", timeout: SETTLED.timeout });
          found = (await compassCaption(page).first().innerText()).includes(below);
        }
        expect(found, "the keyboard reaches Below Grid").toBe(true);
        await announcement(page, uiPattern(compassText.keyboardMoveTarget, { place: below }))
          .first()
          .waitFor({ state: "attached", timeout: SETTLED.timeout });
        await page.keyboard.press("Enter");
        await announcement(page, uiText(compassText.keyboardMoveDrop, { panel: tm, place: below }))
          .first()
          .waitFor({ state: "attached", timeout: SETTLED.timeout });
        await expectState(page, "tm", { slot: "bottom" });
        await expectTranslationBoxUncovered(page);
      },
      TEST_TIMEOUT_MS,
    );

    // The panels library can float a panel or open it in a new window, but the editor has no
    // control for either yet (HL-1047), so a person cannot get there.
    it.todo(
      "floats a panel, opens one in a new window that follows the focused row, and docks it back",
    );
  });

  describe("lock, undo and reset", () => {
    // @journey editor.layout.lock
    it(
      "refuses drags and Move to while the layout is locked, and Unlock allows them again",
      async () => {
        const { page } = await openEditorAsNewPerson();
        await showPanelTab(page, "tm");
        await setLayoutLocked(page, true);

        await dragPanel(page, "tm", belowGrid(page));
        await expectToast(page, contentEditorLayoutMessages.lockedToast);
        await expectState(page, "tm", { slot: "right" });

        // Move to from the panel's menu is refused too. The toast closes first, so it shows again.
        const locked = toast(page, uiText(contentEditorLayoutMessages.lockedToast));
        await locked.first().waitFor({ state: "hidden", timeout: 15_000 });
        await movePanelWithMenu(page, "tm", "bottom");
        await locked.first().waitFor({ state: "visible", timeout: SETTLED.timeout });
        await expectState(page, "tm", { slot: "right" });

        await toast(page, uiText(contentEditorLayoutMessages.lockedToast))
          .getByRole("button", { name: uiText(contentEditorLayoutMessages.unlock) })
          .click();
        await dragPanel(page, "tm", belowGrid(page));
        await expectState(page, "tm", { slot: "bottom" });

        // The lock is off in the menu too.
        await openViewMenu(page);
        await expect(lockSwitch(page).getAttribute("aria-checked")).resolves.toBe("false");
        await closeMenus(page);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.layout.lock
    it(
      "undoes three changes one at a time",
      async () => {
        const { page } = await openEditorAsNewPerson();
        await showPanelTab(page, "tm");
        const start = { tm: "right", qa: "right", key: "right" } as const;
        await expectPlaces(page, start);

        await movePanelWithMenu(page, "tm", "bottom");
        await expectPlaces(page, { ...start, tm: "bottom" });
        await showPanelTab(page, "qa");
        await movePanelWithMenu(page, "qa", "top");
        await expectPlaces(page, { ...start, tm: "bottom", qa: "top" });
        await showPanelTab(page, "key");
        await openPanelMenu(page, "key");
        await page
          .getByRole("menuitem", { name: uiText(contentEditorLayoutMessages.hide) })
          .click();
        await expectPlaces(page, { tm: "bottom", qa: "top", key: null });

        await chooseArrangeItem(page, contentEditorLayoutMessages.undoLayoutChange);
        await expectPlaces(page, { tm: "bottom", qa: "top", key: "right" });
        await chooseArrangeItem(page, contentEditorLayoutMessages.undoLayoutChange);
        await expectPlaces(page, { tm: "bottom", qa: "right", key: "right" });
        await chooseArrangeItem(page, contentEditorLayoutMessages.undoLayoutChange);
        await expectPlaces(page, start);

        // Nothing left to undo.
        await openViewMenu(page);
        expect(await layoutAction(page, contentEditorLayoutMessages.undoLayoutChange).count()).toBe(
          0,
        );
        await closeMenus(page);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.layout.lock
    it(
      "resets to the starting layout, and a new starting layout keeps nothing from the old one",
      async () => {
        const { page } = await openEditorAsNewPerson();
        const review = { grid: "center", qa: "bottom", comments: "bottom", tm: "right" } as const;

        await applyPreset(page, "review");
        await expectToast(page, contentEditorLayoutMessages.changePreset, {
          preset: presetName("review"),
        });
        await expectPlaces(page, review);
        await showPanelTab(page, "tm");
        await movePanelWithMenu(page, "tm", "top");
        await expectPlaces(page, { ...review, tm: "top" });

        await resetLayout(page);
        await expectToast(page, contentEditorLayoutMessages.changeReset);
        await expectPlaces(page, review);

        await showPanelTab(page, "tm");
        await movePanelWithMenu(page, "tm", "top");
        // The question opens over the menu, whose button cannot be clicked until it is answered.
        await openViewMenu(page);
        await layoutAction(page, contentEditorLayoutMessages.changeStartingLayout).click();
        const gridContext = CONTENT_EDITOR_LAYOUT_PRESET_LABELS["grid-context"];
        await page
          .getByRole("button", {
            name: `${uiText(gridContext.name)} ${uiText(gridContext.hint)}`,
          })
          .click({ timeout: EDITOR_TIMEOUT_MS });
        await page
          .getByRole("button", {
            name: uiText(contentEditorLayoutOnboardingMessages.skipTour),
            exact: true,
          })
          .click({ timeout: SETTLED.timeout })
          .catch(() => {
            // The tour runs once; a replayed layout question may not start it again.
          });
        await closeMenus(page);
        await expectPlaces(page, {
          key: "top",
          grid: "center",
          tm: "right",
          qa: "right",
          comments: "right",
        });
      },
      TEST_TIMEOUT_MS,
    );
  });

  describe("kept per person", () => {
    // @journey editor.layout.own
    it(
      "keeps a person's layout after a reload, and another person has their own",
      async () => {
        const page = getE2ePage();
        await page.setViewportSize(DEFAULT_VIEWPORT);
        await page.context().clearCookies();
        const owner = await loginWithRole(page, "admin");
        const { project, file } = await provisionEditorFixture(owner, STRINGS);
        await openContentEditor(page, project, file.sourcePath);
        await showPanelTab(page, "tm");
        await movePanelWithMenu(page, "tm", "bottom");
        await expectState(page, "tm", { slot: "bottom" });

        await reloadEditor(page);
        await expectState(page, "tm", { slot: "bottom" });
        // It follows them to other browsers.
        await vi.waitFor(async () => {
          const [saved] = await db
            .select({ family: schema.userEditorLayouts.family })
            .from(schema.userEditorLayouts)
            .where(
              and(
                eq(schema.userEditorLayouts.userId, project.userId),
                eq(schema.userEditorLayouts.family, "strings"),
              ),
            );
          expect(saved?.family).toBe("strings");
        }, ACCOUNT_SAVED);

        const teammate = await provisionWorkspaceMember(owner, "admin");
        const [teammateUser] = await db
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(eq(schema.users.workosUserId, teammate.workosUserId));
        await ensureDefaultWorkspaceTeamMembership({
          organizationId: project.organizationId,
          userId: teammateUser!.id,
        });
        await page.context().clearCookies();
        await loginAsIdentity(page, teammate);
        await openContentEditor(page, project, file.sourcePath);
        await expectPlaces(page, { tm: "right", files: "left", grid: "center" });
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.layout.safe
    it(
      "hides the tab of a panel that does not apply to the file, and keeps its place",
      async () => {
        const { page, project } = await openEditorAsNewPerson();
        // A Markdown file and an image share the Visual layout; Glossary applies only to text.
        const document = await seedSourceFile(project, "docs/welcome.md", [
          { key: "welcome.title", sourceText: "Welcome home", text: "Bienvenue" },
        ]);
        const image = await seedSourceFile(project, "screens/home-hero.png", [
          { key: "hero.title", sourceText: "Welcome home", text: "Bienvenue" },
        ]);
        const openFile = async (sourcePath: string) => {
          await page.goto(contentEditorUrl(project, sourcePath), {
            waitUntil: "domcontentloaded",
            timeout: 60_000,
          });
          await page.locator(WORKSPACE).waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
        };

        await openFile(document.sourcePath);
        await showPanelTab(page, "glossary");
        await movePanelWithMenu(page, "glossary", "bottom");
        await expectState(page, "glossary", { slot: "bottom" });
        const bottomArea = (await panelState(page, "glossary"))!.tabsetId;
        await showPanelTab(page, "tm");

        await openFile(image.sourcePath);
        // No tab to pick on an image: it would only ever say the panel doesn't apply. Its
        // area holds nothing else, so the area is tucked away too.
        await vi.waitFor(async () => {
          expect(await tabShown(page, "glossary")).toBe(false);
          expect(await tabShown(page, "tm")).toBe(true);
          expect(await tabset(page, bottomArea).isVisible()).toBe(false);
        }, SETTLED);
        // The rest of the layout is as it was.
        await expectState(page, "tm", { slot: "right" });

        // Back on a text file, Glossary is where it was put.
        await openFile(document.sourcePath);
        await vi.waitFor(async () => expect(await tabShown(page, "glossary")).toBe(true), SETTLED);
        await expectState(page, "glossary", { slot: "bottom", collapsed: false });
      },
      TEST_TIMEOUT_MS,
    );
  });

  describe("bad paths", () => {
    // @journey editor.layout.safe
    it(
      "never lets the translation box be hidden or moved out of the centre",
      async () => {
        const { page } = await openEditorAsNewPerson();

        // The centre has no ⋯ menu, and its last surface can't be unchecked.
        expect(
          await page
            .getByRole("button", {
              name: uiText(contentEditorLayoutMessages.panelMenu, { panel: panelName("grid") }),
            })
            .count(),
        ).toBe(0);
        await openPanelsChecklist(page);
        await expect(panelCheckbox(page, "grid").getAttribute("aria-pressed")).resolves.toBe(
          "true",
        );
        await expect(panelCheckbox(page, "grid").isDisabled()).resolves.toBe(true);
        await closeMenus(page);

        // Nor in All languages, where the centre is every language's translations.
        await applyPreset(page, "all-languages");
        await expectPlaces(page, { multilingual: "center" });
        await openPanelsChecklist(page);
        await expect(panelCheckbox(page, "multilingual").isDisabled()).resolves.toBe(true);
        await closeMenus(page);
        // Its cells open a translation box on click, named by the string's key and language.
        const cell = page
          .locator(WORKSPACE)
          .getByRole("button", { name: uiPattern(multilingualMessages.open) })
          .first();
        await cell.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
        // The translation follows the label in the cell, but not in the name of the box.
        const cellLabel = (await cell.locator("[data-slot=visually-hidden]").innerText()).trim();
        await cell.click();
        await expectTranslationBoxUncovered(
          page,
          page.locator(WORKSPACE).getByRole("textbox", { name: cellLabel, exact: true }),
        );
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.layout.suggest
    it(
      "offers two panels side by side to someone who keeps switching, once for each pair",
      async () => {
        const { page } = await openEditorAsNewPerson();
        const offer = (from: ViewId, to: ViewId) =>
          toast(
            page,
            uiText(contentEditorLayoutOnboardingMessages.nudge, {
              first: panelName(from),
              second: panelName(to),
            }),
          );
        const answer = (from: ViewId, to: ViewId, message: MessageDescriptor) =>
          offer(from, to).getByRole("button", { name: uiText(message), exact: true });

        await showPanelTab(page, "tm");
        for (const view of ["key", "tm", "key"] as const) await showPanelTab(page, view);
        await page.waitForTimeout(OFFER_DELAY_MS);
        expect(await offer("tm", "key").count(), "three switches are too few").toBe(0);

        await showPanelTab(page, "tm");
        await answer("key", "tm", contentEditorLayoutOnboardingMessages.nudgeAccept).click({
          timeout: SETTLED.timeout,
        });
        const expectBothOpen = async () => {
          await expectState(page, "tm", { selected: true, collapsed: false });
          await expectState(page, "key", { selected: true, collapsed: false });
          expect((await panelState(page, "tm"))!.tabsetId).not.toBe(
            (await panelState(page, "key"))!.tabsetId,
          );
        };
        await expectBothOpen();

        // Another pair has its own offer. Saying no leaves the panels where they are.
        await showPanelTab(page, "qa");
        for (const view of ["comments", "qa", "comments", "qa"] as const) {
          await showPanelTab(page, view);
        }
        await answer("comments", "qa", contentEditorLayoutOnboardingMessages.nudgeDecline).click({
          timeout: SETTLED.timeout,
        });
        await offer("comments", "qa").waitFor({ state: "hidden", timeout: SETTLED.timeout });
        const together = (await panelState(page, "qa"))!.tabsetId;
        await expectState(page, "comments", { tabsetId: together, selected: false });

        // The answer lasts: the same pair is not offered again on the next visit.
        await reloadEditor(page);
        await showPanelTab(page, "qa");
        for (const view of ["comments", "qa", "comments", "qa", "comments"] as const) {
          await showPanelTab(page, view);
        }
        await page.waitForTimeout(OFFER_DELAY_MS);
        expect(await toast(page, panelName("qa")).count()).toBe(0);
        await showPanelTab(page, "tm");
        await expectBothOpen();
      },
      TEST_TIMEOUT_MS,
    );

    // @journey home.devices > editor.layout.safe
    it(
      "keeps panels off the translation box in a small window",
      async () => {
        const { page } = await openEditorAsNewPerson();
        await applyPreset(page, "review");
        await showPanelTab(page, "tm");
        try {
          // A small laptop: the panels stay docked, beside the translation box.
          await page.setViewportSize({ width: 1024, height: 700 });
          await page.locator(WORKSPACE).waitFor({ state: "visible", timeout: SETTLED.timeout });
          await expectTranslationBoxUncovered(page);
          await reloadEditor(page);
          await expectPlaces(page, { grid: "center", qa: "bottom", tm: "right" });
          await expectTranslationBoxUncovered(page);

          // A phone: no docked panels. The editor shows tabs, and opens on Edit.
          await page.setViewportSize({ width: 375, height: 812 });
          await page.locator(WORKSPACE).waitFor({ state: "detached", timeout: SETTLED.timeout });
          for (const reload of [false, true]) {
            if (reload) {
              await page.reload({ waitUntil: "domcontentloaded", timeout: 60_000 });
            }
            const edit = page.getByRole("tab", {
              name: uiText(contentEditorWorkspaceMessages.tabEdit),
              exact: true,
            });
            await edit.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
            expect(await edit.getAttribute("aria-selected")).toBe("true");
            await expectTranslationBoxUncovered(page);
          }
        } finally {
          await page.setViewportSize(DEFAULT_VIEWPORT);
        }
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.layout.own
    it(
      "opens the default layout when the saved layout is broken or from another version",
      async () => {
        const { page, project } = await openEditorAsNewPerson();
        const defaults = { files: "left", grid: "center", tm: "right" } as const;
        const later = new Date(Date.now() + 60 * 60 * 1000).toISOString();

        for (const saved of [
          "{not json",
          JSON.stringify({ version: 99, root: { type: "tabset", id: "center", tabs: [] } }),
          JSON.stringify({ version: 1, root: "nothing" }),
        ]) {
          await page.evaluate(
            ({ layout, updatedAt }) => {
              localStorage.setItem("content-editor-layout:v1:strings", layout);
              localStorage.setItem("content-editor-layout-updated-at:v1:strings", updatedAt);
            },
            { layout: saved, updatedAt: later },
          );
          await reloadEditor(page);
          await expectPlaces(page, defaults);
          await expectTranslationBoxUncovered(page);
        }

        // The account's copy is read the same way.
        await db
          .insert(schema.userEditorLayouts)
          .values({
            userId: project.userId,
            family: "strings",
            model: { version: 99, root: { type: "split", children: "nothing" } },
            hiddenViews: ["grid", "not-a-panel"],
            updatedAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
          })
          .onConflictDoUpdate({
            target: [schema.userEditorLayouts.userId, schema.userEditorLayouts.family],
            set: {
              model: { version: 99, root: { type: "split", children: "nothing" } },
              hiddenViews: ["grid", "not-a-panel"],
              updatedAt: new Date(Date.now() + 2 * 60 * 60 * 1000),
            },
          });
        // Only the layout: the browser still remembers the tips, so no question covers the editor.
        await page.evaluate(() => {
          for (const key of Object.keys(localStorage)) {
            if (key.startsWith("content-editor-layout")) {
              localStorage.removeItem(key);
            }
          }
        });
        await reloadEditor(page);
        await expectPlaces(page, defaults);
        await expectTranslationBoxUncovered(page);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey editor.layout.safe
    it(
      "shows a panel's error in that panel only, and editing and saving still work",
      async () => {
        const { page, project } = await openEditorAsNewPerson();
        // TM searches fail; nothing else does.
        await page.route("**/concordance-search", (route) =>
          route.fulfill({
            status: 500,
            contentType: "application/json",
            body: JSON.stringify({ error: "internal_error" }),
          }),
        );
        try {
          await showPanelTab(page, "tm");
          const tm = page.getByTestId("content-editor-panel-tm");
          const search = tm.getByRole("searchbox", {
            name: uiText(contentEditorTmSearchMessages.inputLabel),
          });
          await search.fill("Layout source");
          await search.press("Enter");
          await tm
            .getByRole("alert")
            .filter({ hasText: uiText(contentEditorTmSearchMessages.failed) })
            .waitFor({ state: "visible", timeout: SETTLED.timeout });
          // The error stays in the TM panel.
          expect(
            await page
              .getByRole("alert")
              .filter({ hasText: uiText(contentEditorTmSearchMessages.failed) })
              .count(),
          ).toBe(1);

          await saveDraft(page, editorRow(page, "Layout source 2"), "Mise en page modifiée");
          await vi.waitFor(async () => {
            const saved = await readTranslations(project.projectId);
            expect(saved["layout.row2"]).toEqual({
              text: "Mise en page modifiée",
              status: "draft",
            });
          }, SAVED);
        } finally {
          await page.unroute("**/concordance-search");
        }
      },
      TEST_TIMEOUT_MS,
    );
  });
});
