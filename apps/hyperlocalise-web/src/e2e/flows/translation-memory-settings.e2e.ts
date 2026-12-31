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

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { memoryHeaderMessages } from "@/packages/memories/viewing-memories/memory-header.messages";
import { translationMemoriesPageViewMessages as memoriesPageMessages } from "@/packages/memories/browsing-memories/translation-memories-page-view.messages";
import { memorySettingsMessages as messages } from "@/packages/memories/setting-suggestions/memory-settings.messages";
import { contentEditorSideBySidePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { tmMatchesMessages } from "../../packages/content-editor/reusing-translations/tm-matches.messages";
import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import {
  approveButton,
  editorRow,
  openContentEditor,
  openRow,
  readTranslations,
  SAVED,
  seedSourceFile,
  signInMember,
} from "../helpers/content-editor-fixture";
import {
  matchPercent,
  openEditorTool,
  SHOWN,
  targetBox,
  targetText,
  tmMatch,
  toolPanel,
  waitForTmMatch,
} from "../helpers/editor-glossary-tm-fixture";
import { callGoSvc, failNextGoSvcRequest, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { expectAsksBeforeLeaving } from "../helpers/leave-guard";
import { chooseMenuItem, seedMemory } from "../helpers/library-fixture";
import { attachMemoryWithRole } from "../helpers/memory-role-fixture";
import {
  chooseLocale,
  memoryMenuButton,
  memoryPath,
  openMemoryPage,
  seedEntries,
  snapshotEntries,
} from "../helpers/translation-memory-fixture";
import { textSettingButton } from "../helpers/text-setting";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const STRING_KEY = "settings.greeting";

/** A project from English to French with one string, and a memory it uses. */
async function provisionWorld(role: "localization_manager" | "translator") {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const suffix = randomUUID().slice(0, 8);
  const project = await provisionNativeProjectFixture(owner, "Translation memory settings");
  const sourceText = `Welcome aboard the ${suffix} ferry`;
  const file = await seedSourceFile(project, `locales/settings-${suffix}.json`, [
    { key: STRING_KEY, sourceText },
  ]);
  const memory = await seedMemory(project.organizationId, `Settings memory ${suffix}`);
  await attachMemoryWithRole(project, memory.id, "working", { priority: 0 });
  await signInMember(page, owner, role);
  return {
    page,
    owner,
    slug: project.organizationSlug,
    suffix,
    project,
    sourceText,
    file,
    memory,
  };
}

async function readSettings(memoryId: string) {
  const [settings] = await db
    .select({
      suggestionMinScore: schema.memories.suggestionMinScore,
      draftPenalty: schema.memories.draftPenalty,
      autoAddFromProjects: schema.memories.autoAddFromProjects,
      provenanceVisibility: schema.memories.provenanceVisibility,
      localeFallbacks: schema.memories.localeFallbacks,
    })
    .from(schema.memories)
    .where(eq(schema.memories.id, memoryId));
  return settings;
}

const STARTING_SETTINGS = {
  suggestionMinScore: 50,
  draftPenalty: 0,
  autoAddFromProjects: true,
  provenanceVisibility: "workspace",
  localeFallbacks: [],
};

/** Opens the settings from the memory's menu. */
async function openSettings(page: Page, slug: string, memoryId: string) {
  const auth = await openMemoryPage(page, slug, memoryId);
  await chooseMenuItem(page, memoryMenuButton(page), uiText(memoryHeaderMessages.settingsAction));
  const settings = page.getByTestId("page-translation-memory-settings");
  await minScoreBox(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return { auth, settings };
}

function minScoreBox(page: Page) {
  return page.getByRole("textbox", { name: uiText(messages.minScore), exact: true });
}

function draftPenaltyBox(page: Page) {
  return page.getByRole("textbox", { name: uiText(messages.draftPenalty), exact: true });
}

function autoAddSwitch(page: Page) {
  return page.getByRole("switch", { name: uiText(messages.autoAdd), exact: true });
}

function saveButton(page: Page, label: typeof messages.minScore) {
  return textSettingButton(page, "save", uiText(label));
}

async function expectToast(page: Page, text: string) {
  await page
    .getByText(text, { exact: true })
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

async function savePercent(page: Page, label: typeof messages.minScore) {
  await saveButton(page, label).click();
  await waitForDone(page, doneMarkMessages.saved);
}

/** Opens the project's string in the editor, with the TM tab showing. */
async function openStringWithTm(
  page: Page,
  project: NativeProjectFixture,
  sourcePath: string,
  sourceText: string,
) {
  await openContentEditor(page, project, sourcePath);
  const row = editorRow(page, sourceText);
  await openRow(row);
  await openEditorTool(page, "tm");
  return row;
}

async function expectNoTmMatch(page: Page) {
  await toolPanel(page, "tm")
    .getByText(uiText(contentEditorSideBySidePanelMessages.noTmMatches), { exact: true })
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

describe("translation memory settings", () => {
  useE2eBrowser();

  // @journey tm.settings
  // @journey editor.suggest.memory.related
  it(
    "HL-1641: borrows a match from a related language once a rule says so, and changes no entry",
    async () => {
      const { page, slug, suffix, project, sourceText, file, memory } =
        await provisionWorld("localization_manager");
      const canadian = `Bienvenue sur le traversier ${suffix}`;
      await seedEntries(memory.id, [
        { sourceText, targetText: canadian, targetLocale: "fr-CA", reviewStatus: "approved" },
      ]);
      const entries = await snapshotEntries(memory.id);
      await openStringWithTm(page, project, file.sourcePath, sourceText);
      await expectNoTmMatch(page);

      const { settings } = await openSettings(page, slug, memory.id);
      await settings
        .getByRole("button", { name: uiText(messages.fallbackAdd), exact: true })
        .click();
      const locales = settings.getByRole("combobox", {
        name: uiText(messages.fallbackLocales),
        exact: true,
      });
      await locales.fill("fr-FR");
      await page.getByRole("option").filter({ hasText: "fr-FR" }).click();
      await page.keyboard.press("Escape");
      await chooseLocale(settings, uiText(messages.fallbackSource), "fr-CA");
      await waitForDone(page, doneMarkMessages.saved);
      const saved = {
        ...STARTING_SETTINGS,
        localeFallbacks: [{ locales: ["fr-FR"], fallbackLocale: "fr-CA", enabled: true }],
      };
      expect(await readSettings(memory.id)).toEqual(saved);
      expect(await snapshotEntries(memory.id)).toEqual(entries);

      await openStringWithTm(page, project, file.sourcePath, sourceText);
      const borrowed = await waitForTmMatch(page, canadian);
      await borrowed
        .getByText(
          uiText(tmMatchesMessages.matchLocale, {
            language: "French (Canada)",
          }),
          { exact: true },
        )
        .waitFor({ state: "visible" });

      // A draft in the string's own language is a match, so nothing is borrowed any more.
      const own = `Bienvenue à bord du ferry ${suffix}`;
      await seedEntries(memory.id, [{ sourceText, targetText: own, reviewStatus: "pending" }]);
      await openStringWithTm(page, project, file.sourcePath, sourceText);
      await waitForTmMatch(page, own);
      expect(await tmMatch(page, canadian).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.settings
  it(
    "HL-1641: lowers drafts, hides matches under the minimum, and keeps both after a reload",
    async () => {
      const { page, slug, suffix, project, sourceText, file, memory } =
        await provisionWorld("localization_manager");
      const draft = `Bienvenue à bord du ferry ${suffix}`;
      await seedEntries(memory.id, [{ sourceText, targetText: draft, reviewStatus: "pending" }]);
      const entries = await snapshotEntries(memory.id);

      await openSettings(page, slug, memory.id);
      await draftPenaltyBox(page).fill("10");
      await page
        .getByText(uiText(messages.draftPenaltyEffect, { score: 90 }), { exact: true })
        .waitFor({ state: "visible" });
      await savePercent(page, messages.draftPenalty);
      await openStringWithTm(page, project, file.sourcePath, sourceText);
      const match = await waitForTmMatch(page, draft);
      await matchPercent(match, 90).waitFor({ state: "visible" });

      await openSettings(page, slug, memory.id);
      expect(await draftPenaltyBox(page).inputValue()).toBe("10");
      await minScoreBox(page).fill("95");
      await page
        .getByText(uiText(messages.draftNeverSuggested, { score: 90 }), { exact: true })
        .waitFor({ state: "visible" });
      await savePercent(page, messages.minScore);
      expect(await readSettings(memory.id)).toEqual({
        ...STARTING_SETTINGS,
        suggestionMinScore: 95,
        draftPenalty: 10,
      });
      await openStringWithTm(page, project, file.sourcePath, sourceText);
      await expectNoTmMatch(page);
      expect(await snapshotEntries(memory.id)).toEqual(entries);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.settings.auto
  it(
    "HL-1641: adds approved translations only to the memory that takes them",
    async () => {
      const { page, slug, suffix, project, sourceText, file, memory } =
        await provisionWorld("localization_manager");
      const open = await seedMemory(project.organizationId, `Open memory ${suffix}`);
      await attachMemoryWithRole(project, open.id, "working", { priority: 1 });

      await openSettings(page, slug, memory.id);
      await autoAddSwitch(page).click();
      await waitForDone(page, doneMarkMessages.saved);
      expect(await readSettings(memory.id)).toEqual({
        ...STARTING_SETTINGS,
        autoAddFromProjects: false,
      });

      const translation = `Bienvenue à bord du ferry ${suffix}`;
      const row = await openStringWithTm(page, project, file.sourcePath, sourceText);
      await targetBox(row).click();
      await page.keyboard.type(translation);
      await vi.waitFor(async () => expect(await targetText(row)).toBe(translation), SHOWN);
      await approveButton(row).click();
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          [STRING_KEY]: { text: translation, status: "approved" },
        });
        const added = Object.values(await snapshotEntries(open.id));
        expect(added.map((entry) => entry.targetText)).toEqual([translation]);
      }, SAVED);
      expect(await snapshotEntries(memory.id)).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.settings.people
  // @journey editor.suggest.memory > editor.suggest.memory.provenance
  it(
    "shows a translator who approved a match and its project, until a manager hides them",
    async () => {
      const { page, owner, slug, suffix, project, sourceText, file, memory } =
        await provisionWorld("localization_manager");
      const { userId } = await signInMember(page, owner, "reviewer", {
        firstName: "Ada",
        lastName: `Lovelace ${suffix}`,
      });
      const translation = `Bienvenue à bord du ferry ${suffix}`;
      const [entryId] = await seedEntries(memory.id, [
        { sourceText, targetText: translation, projectId: project.projectId },
      ]);
      await db
        .update(schema.memoryEntries)
        .set({ provenance: "approved_job", reviewedByUserId: userId, reviewedAt: new Date() })
        .where(eq(schema.memoryEntries.id, entryId!));
      const approvedBy = uiText(tmMatchesMessages.matchApprovedBy, {
        name: `Ada Lovelace ${suffix}`,
      });
      const projectLabel = uiText(tmMatchesMessages.matchProject, { project: "" }).trim();

      await signInMember(page, owner, "translator");
      await openStringWithTm(page, project, file.sourcePath, sourceText);
      const named = await waitForTmMatch(page, translation);
      await named.getByText(approvedBy, { exact: true }).waitFor({ state: "visible" });
      expect(await named.innerText()).toContain(projectLabel);

      await signInMember(page, owner, "localization_manager");
      const { settings } = await openSettings(page, slug, memory.id);
      await settings
        .getByRole("radio", { name: uiText(messages.provenanceManagers), exact: true })
        .click();
      await waitForDone(page, doneMarkMessages.saved);
      expect(await readSettings(memory.id)).toEqual({
        ...STARTING_SETTINGS,
        provenanceVisibility: "managers",
      });

      await signInMember(page, owner, "translator");
      await openStringWithTm(page, project, file.sourcePath, sourceText);
      const text = await (await waitForTmMatch(page, translation)).innerText();
      expect(text).not.toContain("Lovelace");
      expect(text).not.toContain(projectLabel);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.settings.failed
  it(
    "HL-1641: keeps the changes when saving fails, and saves them on the next try",
    async () => {
      const { page, slug, suffix, memory } = await provisionWorld("localization_manager");
      await openSettings(page, slug, memory.id);
      await minScoreBox(page).fill("40");
      await saveButton(page, messages.minScore).click();
      await page
        .getByText(uiText(messages.minScoreError, { min: 50, max: 100 }), { exact: true })
        .waitFor({ state: "visible" });
      await minScoreBox(page).fill("80");

      const failure = `E2E settings failure ${suffix}`;
      const failSave = await failNextGoSvcRequest(
        page,
        "PATCH",
        `/v1/orgs/${slug}/translation-memories/${memory.id}/settings`,
        failure,
      );
      try {
        await saveButton(page, messages.minScore).click();
        await expectToast(page, failure);
        expect(failSave.wasFailed()).toBe(true);
      } finally {
        await failSave.stop();
      }
      expect(await readSettings(memory.id)).toEqual(STARTING_SETTINGS);
      expect(await minScoreBox(page).inputValue()).toBe("80");
      await savePercent(page, messages.minScore);
      expect(await readSettings(memory.id)).toEqual({
        ...STARTING_SETTINGS,
        suggestionMinScore: 80,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.settings.leave
  it(
    "asks before it is left with changes that are not saved",
    async () => {
      const { page, slug, memory } = await provisionWorld("localization_manager");
      await openSettings(page, slug, memory.id);
      const otherPage = () =>
        page
          .getByRole("link", { name: uiText(memoriesPageMessages.pageTitle), exact: true })
          .first();
      const memoryLink = () => page.getByRole("link", { name: memory.name, exact: true }).first();
      await minScoreBox(page).fill("75");
      await expectAsksBeforeLeaving(page, otherPage(), async () =>
        expect(await minScoreBox(page).inputValue()).toBe("75"),
      );
      await memoryLink().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readSettings(memory.id)).toEqual(STARTING_SETTINGS);

      // What was left behind is gone, and a page without changes is left at once.
      await openSettings(page, slug, memory.id);
      expect(await minScoreBox(page).inputValue()).toBe("50");
      await otherPage().click();
      await memoryLink().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey tm.settings.roles
  it(
    "HL-1641: a translator finds no settings, and the server refuses a change",
    async () => {
      const { page, slug, memory } = await provisionWorld("translator");
      const auth = await openMemoryPage(page, slug, memory.id);
      await memoryMenuButton(page).click();
      await page
        .getByRole("menuitem", { name: uiText(memoryHeaderMessages.exportAction), exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(
        await page
          .getByRole("menuitem", { name: uiText(memoryHeaderMessages.settingsAction) })
          .count(),
      ).toBe(0);

      await openPage(
        page,
        memoryPath(slug, `${memory.id}/settings`),
        "page-translation-memory-settings",
      );
      await page
        .getByText(uiText(messages.readOnlyTitle), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const response = await callGoSvc(
        auth,
        "PATCH",
        goSvcOrgUrl(auth, slug, "translation-memories", memory.id, "settings"),
        { suggestionMinScore: 90 },
      );
      expect(response.status, response.text).toBe(403);
      expect(await readSettings(memory.id)).toEqual(STARTING_SETTINGS);
    },
    TEST_TIMEOUT_MS,
  );
});
