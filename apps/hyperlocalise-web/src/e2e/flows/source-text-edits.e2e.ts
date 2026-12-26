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
import { and, desc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { projectContentEditorBehaviorMessages as behaviorMessages } from "@/packages/projects/setting-editor-behavior/editor-behavior-settings.messages";
import { db, schema } from "@/lib/database/client";

import { waitForDone } from "../helpers/done-mark";
import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  openRow,
  SAVED,
  seedTranslations,
} from "../helpers/content-editor-fixture";
import { editSourceText } from "../helpers/editor-actions";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  downloadApprovedTranslations,
  openFilesPage,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

/** Several uploads, and each import waits for background work. */
const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
const TARGET_LOCALE = "fr-FR";
const CART = "cart.json";

/** `open` has the typo that the tests fix in the app. */
const ORIGINAL = {
  title: "Your cart",
  open: "Open teh cart",
  pay: "Pay now",
};
const FIXED = "Open the cart";
const FRENCH = {
  title: "Votre panier",
  open: "Ouvrir le panier",
  pay: "Payer",
};

type SourceStrings = Partial<typeof ORIGINAL>;

/** Every string in a project with its French translation, by key, hidden strings included. */
async function readStrings(projectId: string) {
  const { projectTranslationKeys: keys, projectTranslations: translations } = schema;
  const rows = await db
    .select({
      key: keys.key,
      id: keys.id,
      sourceText: keys.sourceText,
      // The file's text at the last import: what the next upload is compared with.
      importedSourceText: keys.importedSourceText,
      isHidden: keys.isHidden,
      text: translations.text,
      status: translations.status,
      sourceOutdated: translations.sourceOutdated,
    })
    .from(keys)
    .leftJoin(
      translations,
      and(eq(translations.translationKeyId, keys.id), eq(translations.targetLocale, TARGET_LOCALE)),
    )
    .where(eq(keys.projectId, projectId));
  return Object.fromEntries(rows.map(({ key, ...string }) => [key, string]));
}

type Strings = Awaited<ReturnType<typeof readStrings>>;

/** These strings with some values of one of them changed. */
function withString(
  strings: Strings,
  key: keyof typeof ORIGINAL,
  values: Partial<Strings[string]>,
) {
  return { ...strings, [key]: { ...strings[key]!, ...values } };
}

/** The versions of the project's only file, newest first. */
async function readVersions(projectId: string) {
  const { repositorySourceFileVersions: versions } = schema;
  return db
    .select({ ingestState: versions.ingestState, syncReport: versions.syncReport })
    .from(versions)
    .where(eq(versions.projectId, projectId))
    .orderBy(desc(versions.createdAt), desc(versions.id));
}

/**
 * The clashes of the last upload. The app lists clashes for GitLab syncs only, so an upload's are
 * read where they are kept.
 */
async function readClashes(projectId: string) {
  return (await readVersions(projectId))[0]!.syncReport?.clashes ?? [];
}

/**
 * Uploads the file on the Files page and waits until that version is imported. The strings alone
 * would not show that an upload which changes nothing is done.
 */
async function uploadAndImport(page: Page, project: NativeProjectFixture, strings: SourceStrings) {
  const before = await readVersions(project.projectId);
  await uploadFileInBrowser(page, project, {
    name: CART,
    mimeType: "application/json",
    content: `${JSON.stringify(strings, null, 2)}\n`,
  });
  await vi.waitFor(async () => {
    const versions = await readVersions(project.projectId);
    expect(versions).toHaveLength(before.length + 1);
    expect(versions[0]!.ingestState).toBe("ingested");
  }, BACKGROUND_WORK);
}

/** Opens the project settings where source text editing and approvals are set. */
async function openBehaviorSettings(page: Page, project: NativeProjectFixture) {
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/settings?section=content-editor`,
    ),
    "page-project-settings",
  );
  await waitForSettledPage(page);
}

async function waitForSavedBehavior(page: Page) {
  await waitForDone(page, doneMarkMessages.saved);
}

/** Turns "Allow source text editing" on or off in project settings. Turning it off asks first. */
async function setSourceTextEditing(page: Page, project: NativeProjectFixture, on: boolean) {
  await openBehaviorSettings(page, project);
  const setting = page.getByRole("switch", {
    name: uiText(behaviorMessages.sourceTextEditableLabel),
    exact: true,
  });
  await setting.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect(await setting.isChecked()).toBe(!on);
  await setting.click();
  if (!on) {
    await page
      .getByRole("alertdialog", { name: uiText(behaviorMessages.sourceTextEditableDisableTitle) })
      .getByRole("button", {
        name: uiText(behaviorMessages.confirmDisableSourceTextEditing),
        exact: true,
      })
      .click({ timeout: UI_TIMEOUT_MS });
  }
  await waitForSavedBehavior(page);
  const [saved] = await db
    .select({ sourceTextEditable: schema.projects.sourceTextEditable })
    .from(schema.projects)
    .where(eq(schema.projects.id, project.projectId));
  expect(saved).toEqual({ sourceTextEditable: on });
}

/** Sets "When source text changes" to "Stays approved" in project settings. */
async function chooseStaysApproved(page: Page, project: NativeProjectFixture) {
  await openBehaviorSettings(page, project);
  await page
    .getByRole("combobox", { name: uiText(behaviorMessages.sourceChangeLabel), exact: true })
    .click({ timeout: UI_TIMEOUT_MS });
  await page
    .getByRole("option", { name: uiText(behaviorMessages.sourceChangeStayApproved), exact: true })
    .click();
  await waitForSavedBehavior(page);
}

describe("source text edited in the app and the next upload", () => {
  useE2eBrowser();

  let project: NativeProjectFixture;
  let original: Strings;

  /** A project that allows source text editing, with one file whose strings are all approved. */
  beforeEach(async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginAsAdmin(page);
    project = await provisionNativeProjectFixture(identity, "Source text edits E2E");
    await setSourceTextEditing(page, project, true);
    // Only a file from a real upload can have its source text edited.
    await uploadAndImport(page, project, ORIGINAL);
    await seedTranslations(
      project,
      TARGET_LOCALE,
      Object.fromEntries(
        Object.entries(FRENCH).map(([key, text]) => [key, { text, status: "approved" }]),
      ),
    );
    original = await readStrings(project.projectId);
    expect(original).toEqual(
      Object.fromEntries(
        Object.entries(ORIGINAL).map(([key, sourceText]) => [
          key,
          {
            id: expect.any(String),
            sourceText,
            importedSourceText: sourceText,
            isHidden: false,
            text: FRENCH[key as keyof typeof FRENCH],
            status: "approved",
            sourceOutdated: false,
          },
        ]),
      ),
    );
  }, TEST_TIMEOUT_MS);

  /** Fixes the typo in the editor, which sends the translation to review, and returns the strings. */
  async function fixTypo(page: Page) {
    await openContentEditor(page, project, CART);
    await openRow(editorRow(page, ORIGINAL.open));
    await editSourceText(page, FIXED);
    const edited = withString(original, "open", {
      sourceText: FIXED,
      status: "needs_review",
      sourceOutdated: true,
    });
    await vi.waitFor(
      async () => expect(await readStrings(project.projectId)).toEqual(edited),
      SAVED,
    );
    return edited;
  }

  /**
   * Fixes the typo and approves the translation again. An upload that took the edit for a change
   * would send it back to review.
   */
  async function fixTypoAndApprove(page: Page) {
    await fixTypo(page);
    await approveTranslation(editorRow(page, FIXED));
    const approved = withString(original, "open", { sourceText: FIXED });
    await vi.waitFor(
      async () => expect(await readStrings(project.projectId)).toEqual(approved),
      SAVED,
    );
    return approved;
  }

  // @journey files.edit
  it(
    "keeps the edit when the original file or a change to another string is uploaded",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const edited = await fixTypoAndApprove(page);

      await uploadAndImport(page, project, ORIGINAL);
      expect(await readStrings(projectId)).toEqual(edited);
      expect(await readClashes(projectId)).toEqual([]);

      // New projects are set to "Needs review", which covers the string the file changed only.
      const newPay = { ...ORIGINAL, pay: "Place the order" };
      await uploadAndImport(page, project, newPay);
      const withPay = withString(edited, "pay", {
        sourceText: newPay.pay,
        importedSourceText: newPay.pay,
        status: "needs_review",
        sourceOutdated: true,
      });
      expect(await readStrings(projectId)).toEqual(withPay);
      expect(await readClashes(projectId)).toEqual([]);

      await chooseStaysApproved(page, project);
      const newTitle = { ...newPay, title: "Your basket" };
      await uploadAndImport(page, project, newTitle);
      expect(await readStrings(projectId)).toEqual(
        withString(withPay, "title", {
          sourceText: newTitle.title,
          importedSourceText: newTitle.title,
          sourceOutdated: true,
        }),
      );
      expect(await readClashes(projectId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.edit.typo
  it(
    "keeps the approval when a typo is fixed as a small fix, for that edit only",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      await openContentEditor(page, project, CART);
      await openRow(editorRow(page, ORIGINAL.open));
      await editSourceText(page, FIXED, { keepApproved: true });
      // Same French text, still approved, and not marked as out of date.
      const fixed = withString(original, "open", { sourceText: FIXED });
      await vi.waitFor(async () => expect(await readStrings(projectId)).toEqual(fixed), SAVED);

      await openFilesPage(page, project, CART);
      const { content } = await downloadApprovedTranslations(page, CART, TARGET_LOCALE);
      expect(JSON.parse(content.toString("utf8"))).toEqual(FRENCH);

      // The file still has the typo. Uploading it again changes nothing.
      await uploadAndImport(page, project, ORIGINAL);
      expect(await readStrings(projectId)).toEqual(fixed);

      // The next edit starts without the small fix, so its translation goes to review.
      await openContentEditor(page, project, CART);
      await openRow(editorRow(page, FIXED));
      const reworded = "Show what is in the cart";
      await editSourceText(page, reworded);
      await vi.waitFor(
        async () =>
          expect(await readStrings(projectId)).toEqual(
            withString(original, "open", {
              sourceText: reworded,
              status: "needs_review",
              sourceOutdated: true,
            }),
          ),
        SAVED,
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.edit.same
  it(
    "takes the same change in the app and in the file as one, with no clash",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const edited = await fixTypoAndApprove(page);

      await uploadAndImport(page, project, { ...ORIGINAL, open: FIXED });
      expect(await readStrings(projectId)).toEqual(
        withString(edited, "open", { importedSourceText: FIXED }),
      );
      expect(await readClashes(projectId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.edit.clash
  it(
    "keeps the project's text on a clash, and reports it until the file gives way",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const edited = await fixTypoAndApprove(page);

      const inFile = "Show the cart";
      // The second upload has the same clash: keeping the project's text does not settle it.
      for (let upload = 0; upload < 2; upload += 1) {
        await uploadAndImport(page, project, { ...ORIGINAL, open: inFile });
        expect(await readStrings(projectId)).toEqual(edited);
        expect(await readClashes(projectId)).toEqual([{ key: "open", fileText: inFile }]);
      }

      await uploadAndImport(page, project, { ...ORIGINAL, open: FIXED });
      expect(await readStrings(projectId)).toEqual(
        withString(edited, "open", { importedSourceText: FIXED }),
      );
      expect(await readClashes(projectId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.edit.clash
  it(
    "replaces the edit with the file's text once the setting is off",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const edited = await fixTypoAndApprove(page);

      await setSourceTextEditing(page, project, false);
      // The edit stays until the next upload.
      expect(await readStrings(projectId)).toEqual(edited);

      await uploadAndImport(page, project, ORIGINAL);
      // Losing the edit is a source change, so the approval goes to review.
      expect(await readStrings(projectId)).toEqual(
        withString(original, "open", { status: "needs_review", sourceOutdated: true }),
      );
      expect(await readClashes(projectId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.edit.gone
  it(
    "hides an edited string the file no longer has, and brings it back with the edit",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const edited = await fixTypoAndApprove(page);

      const { open: _open, ...withoutOpen } = ORIGINAL;
      await uploadAndImport(page, project, withoutOpen);
      expect(await readStrings(projectId)).toEqual(withString(edited, "open", { isHidden: true }));
      expect(await readClashes(projectId)).toEqual([]);

      await uploadAndImport(page, project, ORIGINAL);
      expect(await readStrings(projectId)).toEqual(edited);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.edit.download
  it(
    "downloads the edited text for a string with no approved translation",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const edited = await fixTypo(page);
      // The Files page downloads target languages only. A string left out of one has source text.
      const downloadFrench = async () => {
        await openFilesPage(page, project, CART);
        const { content } = await downloadApprovedTranslations(page, CART, TARGET_LOCALE);
        return JSON.parse(content.toString("utf8")) as unknown;
      };
      expect(await downloadFrench()).toEqual({ ...FRENCH, open: FIXED });

      await uploadAndImport(page, project, ORIGINAL);
      expect(await readStrings(projectId)).toEqual(edited);
      expect(await downloadFrench()).toEqual({ ...FRENCH, open: FIXED });
    },
    TEST_TIMEOUT_MS,
  );
});
