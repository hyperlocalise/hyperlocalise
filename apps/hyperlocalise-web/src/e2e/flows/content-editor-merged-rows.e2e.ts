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
import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { importFiltersDialogMessages as importMessages } from "@/packages/files/changing-files/import-filters-dialog.messages";
import { projectContentEditorBehaviorMessages as behaviorMessages } from "@/packages/projects/setting-editor-behavior/editor-behavior-settings.messages";
import { groupingOptionMessages } from "../../packages/content-editor/using-toolbar/view-menu.messages";
import { copyNotesMessages } from "../../packages/content-editor/translating-identical-strings/copy-notes.messages";
import { differentTranslationsMessages } from "../../packages/content-editor/translating-identical-strings/different-translations.messages";
import { contentEditorQaSaveOverrideDialogMessages } from "@/components/content-editor/project-file/content-editor-qa-save-override-dialog.messages";
import { projectFileCatWorkspaceMessages } from "@/components/content-editor/project-file/project-file-content-editor-workspace.messages";
import { characterMeterMessages } from "../../packages/strings/describing-strings/character-meter.messages";
import { contentEditorRowSizeMessages } from "@/components/content-editor/workspace/content-editor-row-size.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import { db, schema } from "@/lib/database/client";
import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";

import { waitForDone } from "../helpers/done-mark";
import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { openSecondBrowser } from "../helpers/access-fixture";
import {
  chooseDisplayOption,
  contentEditorUrl,
  mergeIdenticalStrings,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  readUploadedFile,
  saveDraft,
  SAVED,
  seedTranslations,
  type SeededString,
  typeTranslation,
  waitForMergedRow,
} from "../helpers/content-editor-fixture";
import {
  openPanel,
  qaOverrideDialog,
  saveAndExpectMustFix,
  saveAndKeepEditing,
  saveOpenRow,
  waitForBlockingFinding,
} from "../helpers/editor-actions";
import { openFileSetting, readVisibleSourceTexts, saveFileSetting } from "../helpers/file-settings";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { seedMyJobs } from "../helpers/my-jobs-fixture";
import { downloadTranslations, openFilesPage, uploadFileInBrowser } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { addTeammate } from "../helpers/job-template-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 240_000;

/** Eleven characters: too long for the tightest copy below, short enough for the first one. */
const LONG_TEXT = "Enregistrer";
const SHORT_TEXT = "Sauver";

/**
 * One text in places with different room. The row stands on the first copy, whose limit is not the
 * tightest one a save writes to. The locked copy is never written, so its limit does not count.
 */
const COPIES_WITH_LIMITS: SeededString[] = [
  { key: "nav.save", sourceText: "Save", text: "Garder", maxLength: 14 },
  { key: "button.save", sourceText: "Save", text: "Garder", maxLength: 8 },
  { key: "footer.save", sourceText: "Save", text: "Garder" },
  { key: "badge.save", sourceText: "Save", text: "Garder", maxLength: 4, locked: true },
];

async function signIn() {
  const page = getE2ePage();
  await page.context().clearCookies();
  return { page, identity: await loginAsAdmin(page) };
}

/** Signs in as an admin and opens a new file with these strings in the editor. */
async function openEditor(strings: SeededString[]) {
  const { page, identity } = await signIn();
  const { project, file } = await provisionEditorFixture(identity, strings);
  await openContentEditor(page, project, file.sourcePath);
  return { page, project, file };
}

/** Presses the switch of Automatically merge identical strings, and returns what it asks. */
async function pressMergingSwitch(page: Page, project: NativeProjectFixture) {
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/settings?section=content-editor`,
    ),
    "page-project-settings",
  );
  // The switch does nothing before the page hydrates.
  await waitForSettledPage(page);
  await page
    .getByRole("switch", { name: uiText(behaviorMessages.settingLabel), exact: true })
    .click({ timeout: UI_TIMEOUT_MS });
  return page.getByRole("alertdialog");
}

async function confirmMerging(page: Page, answer: "confirmEnable" | "confirmDisable") {
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: uiText(behaviorMessages[answer]), exact: true })
    .click({ timeout: UI_TIMEOUT_MS });
  await waitForDone(page, doneMarkMessages.saved);
}

/** Turns on Automatically merge identical strings and checks the counts it asks to confirm. */
async function turnOnMerging(
  page: Page,
  project: NativeProjectFixture,
  counts: { occurrences: number; groups: number },
) {
  const dialog = await pressMergingSwitch(page, project);
  await dialog
    .getByText(uiText(behaviorMessages.enableDescription, counts), { exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await confirmMerging(page, "confirmEnable");
}

async function turnOffMerging(page: Page, project: NativeProjectFixture) {
  await pressMergingSwitch(page, project);
  await confirmMerging(page, "confirmDisable");
}

/** The part of an open merged row for the wording that this copy has. */
function wordingOf(row: Locator, key: string) {
  return row.getByRole("group").filter({ hasText: key });
}

/** Replaces one of the wordings of an open merged row, without saving. */
async function typeWording(page: Page, wording: Locator, text: string) {
  await wording.getByRole("textbox").click({ timeout: UI_TIMEOUT_MS });
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(text);
}

function wordingButton(wording: Locator, label: "saveDraft" | "applyToAll") {
  return wording.getByRole("button", {
    name: uiText(differentTranslationsMessages[label]),
    exact: true,
  });
}

/** The character meter of an open row, for a text of this length against this limit. */
function characterMeter(row: Locator, count: number, maxLength: number) {
  // The count and its bar have the same label.
  return row
    .getByLabel(uiText(characterMeterMessages.characterCountAria, { count, maxLength }))
    .first();
}

async function expectSaved(
  project: NativeProjectFixture,
  expected: Record<string, { text: string; status: string }>,
) {
  await vi.waitFor(async () => {
    expect(await readTranslations(project.projectId)).toEqual(expected);
  }, SAVED);
}

describe("merged rows", () => {
  useE2eBrowser();

  // @journey editor.merged.setting
  it(
    "counts what the project setting merges, and opens the editor with one row per text",
    async () => {
      const { page, identity } = await signIn();
      const project = await provisionNativeProjectFixture(identity, "Merged rows E2E");
      const sourcePath = "app.json";
      const kept = ["Save changes", "Save changes", "Save changes", "Close", "Close"];
      // One text to a reader, but not to the merge: other punctuation, capitals and spaces.
      const nearlyTheSame = ["Save changes.", "save changes", "Save  changes"];
      await uploadFileInBrowser(page, project, {
        name: sourcePath,
        mimeType: "application/json",
        content: JSON.stringify({
          header: { save: kept[0], close: kept[3] },
          footer: { save: kept[1], close: kept[4] },
          dialog: { save: kept[2] },
          near: {
            period: nearlyTheSame[0],
            lowercase: nearlyTheSame[1],
            spaces: nearlyTheSame[2],
          },
          internal: { save: "Save changes", close: "Close", twice: "Debug", again: "Debug" },
        }),
      });
      const waitForStrings = (texts: string[]) =>
        vi.waitFor(async () => {
          expect((await readVisibleSourceTexts(project.projectId, sourcePath)).sort()).toEqual(
            [...texts].sort(),
          );
        }, BACKGROUND_WORK);
      const excluded = ["Save changes", "Close", "Debug", "Debug"];
      await waitForStrings([...kept, ...nearlyTheSame, ...excluded]);
      const internalSave = { text: "Sauver (interne)", status: "needs_review" as const };
      await seedTranslations(project, "fr-FR", { "internal.save": internalSave });

      const filters = await openFileSetting(page, project, sourcePath, "importFilters");
      await filters
        .getByRole("textbox", { name: uiText(importMessages.excludeKeyPathsLabel), exact: true })
        .fill("internal.**");
      await saveFileSetting(filters, "importFilters");
      await waitForStrings([...kept, ...nearlyTheSame]);

      await turnOnMerging(page, project, { occurrences: 5, groups: 2 });
      await openContentEditor(page, project, sourcePath);
      const row = await waitForMergedRow(page, 3);
      await waitForMergedRow(page, 2);
      expect(await page.locator("[data-segment-row]").count()).toBe(2 + nearlyTheSame.length);
      // The excluded copy has a translation and the others have none. It is not a copy here.
      expect(
        await row.getByText(uiText(differentTranslationsMessages.differentTranslations)).count(),
      ).toBe(0);

      await saveDraft(page, row, "Enregistrer");
      const saved = { text: "Enregistrer", status: "draft" };
      await expectSaved(project, {
        "header.save": saved,
        "footer.save": saved,
        "dialog.save": saved,
        "internal.save": internalSave,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.merged.setting
  it(
    "saves a repeat that a translator types once to every copy, up to the download, also after a new upload",
    async () => {
      const { page, identity } = await signIn();
      const project = await provisionNativeProjectFixture(identity, "Merged rows E2E");
      const tess = await addTeammate(identity, project.organizationId, "translator", {
        firstName: "Tess",
        lastName: "Repeat",
      });
      const name = "app.json";
      const upload = async (content: Record<string, string>) => {
        await uploadFileInBrowser(page, project, {
          name,
          mimeType: "application/json",
          content: JSON.stringify(content),
        });
        await vi.waitFor(async () => {
          expect((await readVisibleSourceTexts(project.projectId, name)).sort()).toEqual(
            Object.values(content).sort(),
          );
        }, BACKGROUND_WORK);
      };
      const first = { header: "Save changes", footer: "Save changes", title: "Your account" };
      await upload(first);
      await turnOnMerging(page, project, { occurrences: 2, groups: 1 });
      await seedMyJobs(project, [
        {
          title: "Translate the app",
          status: "waiting_for_review",
          step: "edit",
          makerUserId: project.userId,
          ownerUserId: tess.userId,
          file: await readUploadedFile(project.projectId, name),
        },
      ]);

      const other = await openSecondBrowser(page);
      try {
        await loginAsIdentity(other.page, tess.identity);
        await openContentEditor(other.page, project, name);
        await saveDraft(other.page, await waitForMergedRow(other.page, 2), "Enregistrer");
        const title = other.page.locator("[data-segment-row]").filter({ hasText: first.title });
        await saveDraft(other.page, title, "Votre compte");
        const saved = { text: "Enregistrer", status: "draft" };
        const savedTitle = { text: "Votre compte", status: "draft" };
        await expectSaved(project, { header: saved, footer: saved, title: savedTitle });
        const download = async () => {
          await openFilesPage(page, project, name);
          const { content } = await downloadTranslations(page, name, "fr-FR");
          return JSON.parse(content.toString("utf8")) as unknown;
        };
        expect(await download()).toEqual({
          header: "Enregistrer",
          footer: "Enregistrer",
          title: "Votre compte",
        });

        // One more copy comes with the next version: it joins the row, and has no text yet.
        await upload({ ...first, dialog: "Save changes" });
        await openContentEditor(other.page, project, name);
        const row = await waitForMergedRow(other.page, 3);
        await openRow(row);
        const shared = wordingOf(row, "header");
        await typeWording(other.page, shared, "Sauvegarder");
        await wordingButton(shared, "applyToAll").click();
        const applied = { text: "Sauvegarder", status: "draft" };
        const allSaved = { header: applied, footer: applied, dialog: applied, title: savedTitle };
        await expectSaved(project, allSaved);
        const downloaded = {
          header: "Sauvegarder",
          footer: "Sauvegarder",
          dialog: "Sauvegarder",
          title: "Votre compte",
        };
        expect(await download()).toEqual(downloaded);

        // Off again: a row for each copy, and the texts stay.
        await turnOffMerging(page, project);
        await openContentEditor(other.page, project, name);
        await vi.waitFor(async () => {
          expect(await other.page.locator("[data-segment-row]").count()).toBe(4);
        }, SAVED);
        await expectSaved(project, allSaved);
        expect(await download()).toEqual(downloaded);
      } finally {
        await other.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.merged.setting
  it(
    "follows a person's own view over the project setting, until they go back to the default",
    async () => {
      const { page, identity } = await signIn();
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "header.join", sourceText: "Join the club", text: "Rejoindre" },
        { key: "footer.join", sourceText: "Join the club", text: "Rejoindre" },
      ]);
      await turnOnMerging(page, project, { occurrences: 2, groups: 1 });
      await openContentEditor(page, project, file.sourcePath);
      await waitForMergedRow(page, 2);
      const rows = page.locator("[data-segment-row]");
      // Not `openContentEditor`, which makes the browser forget the choice.
      const reopen = () =>
        page.goto(contentEditorUrl(project, file.sourcePath), {
          waitUntil: "domcontentloaded",
          timeout: 60_000,
        });

      await chooseDisplayOption(page, viewToolbarMessages.groupingLabel, "individual");
      await vi.waitFor(async () => expect(await rows.count()).toBe(2), SAVED);
      await reopen();
      await rows.first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await waitForSettledPage(page);
      expect(await rows.count()).toBe(2);

      await chooseDisplayOption(
        page,
        viewToolbarMessages.groupingLabel,
        uiText(groupingOptionMessages.projectDefault),
      );
      await waitForMergedRow(page, 2);
      await reopen();
      const row = await waitForMergedRow(page, 2);

      await saveDraft(page, row, "Devenir membre");
      const saved = { text: "Devenir membre", status: "draft" };
      await expectSaved(project, { "header.join": saved, "footer.join": saved });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.merged.differ
  it(
    "lists each wording with its keys, saves one of them, and applies one to all but a locked copy",
    async () => {
      const { page, project } = await openEditor([
        { key: "header.join", sourceText: "Join the club", text: "Rejoindre", status: "approved" },
        { key: "pricing.join", sourceText: "Join the club", text: "Adhérer" },
        { key: "footer.join", sourceText: "Join the club", text: "Rejoindre", status: "approved" },
        { key: "legal.join", sourceText: "Join the club", text: "Souscrire", locked: true },
      ]);
      // Compact, the default row size, shows this label only when the status dot is hovered.
      await chooseDisplayOption(page, contentEditorRowSizeMessages.rowSizeGroup, "comfortable");
      const row = await mergeIdenticalStrings(page, 4);
      await row
        .getByText(uiText(differentTranslationsMessages.differentTranslations), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // The editor opens the first row, which is this one.
      await row
        .getByText(uiText(differentTranslationsMessages.variantsHeading, { count: 3 }), {
          exact: true,
        })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const shared = wordingOf(row, "header.join");
      const pricing = wordingOf(row, "pricing.join");
      const locked = wordingOf(row, "legal.join");
      expect(await shared.getByRole("textbox").innerText()).toContain("Rejoindre");
      expect(await shared.innerText()).toContain("footer.join");
      expect(await shared.innerText()).not.toContain("pricing.join");
      expect(await pricing.getByRole("textbox").innerText()).toContain("Adhérer");
      expect(await locked.getByRole("textbox").innerText()).toContain("Souscrire");
      expect(await wordingButton(locked, "applyToAll").count()).toBe(0);

      const untouched = { text: "Rejoindre", status: "approved" };
      const lockedCopy = { text: "Souscrire", status: "needs_review" };
      await typeWording(page, pricing, "Devenir membre");
      await wordingButton(pricing, "saveDraft").click();
      await expectSaved(project, {
        "header.join": untouched,
        "footer.join": untouched,
        "pricing.join": { text: "Devenir membre", status: "draft" },
        "legal.join": lockedCopy,
      });

      await typeWording(page, shared, "Rejoindre le club");
      await wordingButton(shared, "applyToAll").click();
      const applied = { text: "Rejoindre le club", status: "draft" };
      await expectSaved(project, {
        "header.join": applied,
        "footer.join": applied,
        "pricing.join": applied,
        "legal.join": lockedCopy,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.merged.differ
  it(
    "shows the context note of each copy",
    async () => {
      const { page, project } = await openEditor([
        { key: "door.open", sourceText: "Open", context: "Opens the garage door" },
        { key: "store.open", sourceText: "Open", context: "The store is open now" },
        { key: "file.open", sourceText: "Open" },
      ]);
      const row = await mergeIdenticalStrings(page, 3);
      await openPanel(page, "key");
      await page
        .getByText(uiText(copyNotesMessages.copiesWithDifferentNotes, { count: 3 }), {
          exact: true,
        })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const copies = page.getByRole("list", {
        name: uiText(copyNotesMessages.copiesAria),
        exact: true,
      });
      for (const [note, key] of [
        ["Opens the garage door", "door.open"],
        ["The store is open now", "store.open"],
        [uiText(copyNotesMessages.noContextNote), "file.open"],
      ] as const) {
        const withNote = copies.getByRole("listitem").filter({ hasText: note });
        expect(await withNote.getByRole("listitem").count(), note).toBe(1);
        expect(await withNote.getByRole("listitem").innerText(), note).toContain(key);
      }

      await saveDraft(page, row, "Ouvrir");
      const saved = { text: "Ouvrir", status: "draft" };
      await expectSaved(project, { "door.open": saved, "store.open": saved, "file.open": saved });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.merged.limit
  it(
    "checks the tightest limit of the copies it saves to, and refuses a longer text for all of them",
    async () => {
      const { page, project } = await openEditor(COPIES_WITH_LIMITS);
      const before = await readTranslations(project.projectId);
      const row = await mergeIdenticalStrings(page, 4);

      await typeTranslation(page, row, LONG_TEXT);
      await characterMeter(row, LONG_TEXT.length, 8).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      await waitForBlockingFinding(row);
      await saveAndExpectMustFix(page, row);
      expect(await readTranslations(project.projectId)).toEqual(before);

      // Longer than the locked copy allows, but a save does not write to that one.
      await saveDraft(page, row, SHORT_TEXT);
      const saved = { text: SHORT_TEXT, status: "draft" };
      await expectSaved(project, {
        "nav.save": saved,
        "button.save": saved,
        "footer.save": saved,
        "badge.save": before["badge.save"]!,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.merged.limit
  it(
    "does not apply a wording to all when it is too long for a copy with another wording",
    async () => {
      const { page, project } = await openEditor([
        { key: "nav.save", sourceText: "Save", text: "Garder", maxLength: 14 },
        { key: "button.save", sourceText: "Save", text: "Valider", maxLength: 8 },
      ]);
      const before = await readTranslations(project.projectId);
      const row = await mergeIdenticalStrings(page, 2);
      const wording = wordingOf(row, "nav.save");

      await typeWording(page, wording, LONG_TEXT);
      await wordingButton(wording, "applyToAll").click();
      await wording
        .getByText(uiPattern(projectFileCatWorkspaceMessages.qaMustFixSave))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readTranslations(project.projectId)).toEqual(before);

      // It fits the copy it was typed for.
      await wordingButton(wording, "saveDraft").click();
      await expectSaved(project, {
        "nav.save": { text: LONG_TEXT, status: "draft" },
        "button.save": before["button.save"]!,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.merged.limit
  it(
    "saves a text that is too long to every copy with Save anyway, when the check allows it",
    async () => {
      const { page, identity } = await signIn();
      const { project, file } = await provisionEditorFixture(identity, COPIES_WITH_LIMITS);
      await db
        .update(schema.projects)
        .set({
          qaCheckPolicy: {
            ...DEFAULT_QA_POLICY,
            length: { enabled: true, severity: "error", dismissible: true },
          },
        })
        .where(eq(schema.projects.id, project.projectId));
      await openContentEditor(page, project, file.sourcePath);
      const before = await readTranslations(project.projectId);
      const row = await mergeIdenticalStrings(page, 4);

      await typeTranslation(page, row, LONG_TEXT);
      await waitForBlockingFinding(row);
      await saveAndKeepEditing(page, row);
      expect(await readTranslations(project.projectId)).toEqual(before);

      await saveOpenRow(page, row);
      await qaOverrideDialog(page)
        .getByRole("button", {
          name: uiText(contentEditorQaSaveOverrideDialogMessages.confirm),
          exact: true,
        })
        .click({ timeout: UI_TIMEOUT_MS });
      const saved = { text: LONG_TEXT, status: "draft" };
      await expectSaved(project, {
        "nav.save": saved,
        "button.save": saved,
        "footer.save": saved,
        "badge.save": before["badge.save"]!,
      });
    },
    TEST_TIMEOUT_MS,
  );
});
