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
import { asc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { projectFileTreeContextMenuMessages as menuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { translationAsSourceSentMarkMessages as markMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/translation-as-source-sent-mark.messages";
import { formDialogMessages } from "@/components/ui/form-dialog.messages";
import { useTranslationAsSourceDialogMessages as dialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/use-translation-as-source-dialog.messages";
import { db, schema } from "@/lib/database/client";
import { ooxmlFixture } from "@/lib/translation/ooxml/ooxml.fixture";

import { e2eUrl } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  saveDraft,
  SAVED,
  seedSourceFile,
  seedTranslations,
} from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { createBranch, openBranchesPage, setBranchProtected } from "../helpers/project-branches";
import {
  chooseFileAction,
  fileMenuItem,
  fileRow,
  fileRowStatus,
  openFileMenu,
  openFilesPage,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { propertyField } from "../helpers/property-menu";
import { BACKGROUND_WORK, createApiKey, uploadSourceFile } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";
import { waitForDone } from "@/e2e/helpers/done-mark";
import { translationAsSourceSentMarkMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/translation-as-source-sent-mark.messages";

/** Several uploads and sends, and each import waits for background work. */
const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;

const CHINESE = "zh-CN";
const ENGLISH = "en-US";
const FRENCH = "fr-FR";

/** The Chinese file, and the path it is sent under, which names the language sent. */
const CHINESE_FILE = "zh-CN.json";
const ENGLISH_FILE = "en-US.json";

/** An empty string has nothing to translate: it needs no approval and is sent as it is. */
const CHINESE_STRINGS = { title: "欢迎", pay: "付款", note: "" };
const ENGLISH_STRINGS = { title: "Welcome", pay: "Pay now" };
const FRENCH_STRINGS = { title: "Bienvenue", pay: "Payer" };

const json = (strings: Record<string, string>) => `${JSON.stringify(strings, null, 2)}\n`;

/** Every string of a project with its translation, by key, hidden strings included. */
async function readStrings(projectId: string) {
  const { projectTranslationKeys: keys, projectTranslations: translations } = schema;
  const rows = await db
    .select({
      key: keys.key,
      sourceText: keys.sourceText,
      isHidden: keys.isHidden,
      text: translations.text,
      status: translations.status,
      sourceOutdated: translations.sourceOutdated,
    })
    .from(keys)
    // The projects here have one target language each.
    .leftJoin(translations, eq(translations.translationKeyId, keys.id))
    .where(eq(keys.projectId, projectId));
  return Object.fromEntries(rows.map(({ key, ...string }) => [key, string]));
}

/** A string as `readStrings` gives it, shown and with no translation unless told otherwise. */
const string = (sourceText: string, values: Record<string, unknown> = {}) => ({
  sourceText,
  isHidden: false,
  text: null,
  status: null,
  sourceOutdated: null,
  ...values,
});

/** The values of an approved translation that matches its source text. */
const approved = (text: string) => ({ text, status: "approved", sourceOutdated: false });

/** The file versions of a project, oldest first, with where each one came from. */
async function readVersions(projectId: string) {
  const { repositorySourceFileVersions: versions, storedFiles } = schema;
  return db
    .select({
      sourcePath: versions.sourcePath,
      uploadSurface: versions.uploadSurface,
      ingestState: versions.ingestState,
      metadata: storedFiles.metadata,
    })
    .from(versions)
    .innerJoin(storedFiles, eq(storedFiles.id, versions.storedFileId))
    .where(eq(versions.projectId, projectId))
    .orderBy(asc(versions.createdAt), asc(versions.id));
}

/** Everything a send could change in a project. */
async function readProject(projectId: string) {
  return { versions: await readVersions(projectId), strings: await readStrings(projectId) };
}

/** Runs `add`, which gives the project one more file version, and waits until that is imported. */
async function addVersion(project: NativeProjectFixture, add: () => Promise<unknown>) {
  const before = await readVersions(project.projectId);
  await add();
  await vi.waitFor(async () => {
    const versions = await readVersions(project.projectId);
    expect(versions).toHaveLength(before.length + 1);
    expect(versions.at(-1)!.ingestState).toBe("ingested");
  }, BACKGROUND_WORK);
}

/** Uploads a JSON file on a project's Files page, as a person does, and waits for its import. */
async function uploadByHand(
  page: Page,
  project: NativeProjectFixture,
  name: string,
  strings: Record<string, string>,
) {
  await addVersion(project, () =>
    uploadFileInBrowser(page, project, {
      name,
      mimeType: "application/json",
      content: json(strings),
    }),
  );
}

/** Seeds approved translations, by string key. */
async function seedApproved(
  project: NativeProjectFixture,
  locale: string,
  translations: Record<string, string>,
) {
  await seedTranslations(
    project,
    locale,
    Object.fromEntries(
      Object.entries(translations).map(([key, text]) => [key, { text, status: "approved" }]),
    ),
  );
}

/** Opens the Files page and the dialog that sends a file, and chooses where it goes. */
async function openSendDialog(
  page: Page,
  from: NativeProjectFixture,
  to: NativeProjectFixture,
  sourcePath: string,
) {
  await openFilesPage(page, from, sourcePath);
  await chooseFileAction(page, sourcePath, menuMessages.useTranslationAsSource);
  const dialog = page.getByRole("dialog", { name: uiText(dialogMessages.title), exact: true });
  await projectSelect(dialog).click({ timeout: UI_TIMEOUT_MS });
  await page.getByRole("option", { name: to.projectName }).click();
  await projectSelect(dialog).filter({ hasText: to.projectName }).waitFor({ state: "visible" });
  return dialog;
}

function projectSelect(dialog: Locator) {
  return propertyField(dialog, uiText(dialogMessages.projectLabel));
}

function sendButton(dialog: Locator) {
  return dialog.getByRole("button", { name: uiText(dialogMessages.send), exact: true });
}

/** The button that sends over a file the other project has from elsewhere. */
function replaceButton(dialog: Locator) {
  return dialog.getByRole("button", { name: uiText(dialogMessages.replace), exact: true });
}

/** Presses a send button of the open dialog, and waits until the other project has the file. */
async function confirmSend(page: Page, to: NativeProjectFixture, dialog: Locator, button: Locator) {
  await addVersion(to, async () => {
    // The button is off until the dialog knows what the other project has at that path.
    await button.click({ timeout: UI_TIMEOUT_MS });
    await waitForDone(page, translationAsSourceSentMarkMessages.sent);
    await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
  });
}

/** Sends a file to a project that has nothing there, or only this file's last send. */
async function sendFile(
  page: Page,
  from: NativeProjectFixture,
  to: NativeProjectFixture,
  sourcePath: string,
) {
  const dialog = await openSendDialog(page, from, to, sourcePath);
  await confirmSend(page, to, dialog, sendButton(dialog));
}

/** Asks the app to send a file without the dialog, and returns its answer. */
async function requestSend(
  page: Page,
  from: NativeProjectFixture,
  to: NativeProjectFixture,
  sourcePath: string,
) {
  const response = await page.request.post(
    e2eUrl(
      `/api/orgs/${from.organizationSlug}/projects/${from.projectId}/files/translation-source`,
    ),
    { data: { sourcePath, destinationProjectId: to.projectId } },
  );
  return { status: response.status(), body: (await response.json()) as unknown };
}

/** What a file's row says below its name on the open Files page. */
function rowMark(page: Page, sourcePath: string) {
  return fileRowStatus(fileRow(page, sourcePath));
}

/** Opens the Files page and waits until a file's row has this mark, with this in its tooltip. */
async function expectMark(
  page: Page,
  project: NativeProjectFixture,
  sourcePath: string,
  text: string,
  tooltip: RegExp,
) {
  await openFilesPage(page, project, sourcePath);
  const mark = rowMark(page, sourcePath);
  await vi.waitFor(
    async () => {
      expect(await mark.textContent()).toContain(text);
      expect(
        await fileRow(page, sourcePath).locator("[title]").first().getAttribute("title"),
      ).toMatch(tooltip);
    },
    { timeout: UI_TIMEOUT_MS, interval: 250 },
  );
}

describe("a translation as the source of another project", () => {
  useE2eBrowser();

  let page: Page;
  let identity: EmulatorIdentity;
  /** Chinese into English. */
  let first: NativeProjectFixture;
  /** English into French. Its name is short enough for a mark to show it whole. */
  let second: NativeProjectFixture;
  let apiKey: string;

  beforeEach(async () => {
    page = getE2ePage();
    await page.context().clearCookies();
    identity = await loginAsAdmin(page);
    first = await provisionNativeProjectFixture(identity, "First", {
      sourceLocale: CHINESE,
      targetLocales: [ENGLISH],
    });
    second = await provisionNativeProjectFixture(identity, "Second", {
      sourceLocale: ENGLISH,
      targetLocales: [FRENCH],
    });
    ({ secret: apiKey } = await createApiKey(page, identity));
  }, TEST_TIMEOUT_MS);

  /** Uploads a file to the first project and waits for its import. */
  async function uploadToFirst(sourcePath: string, content: string | Uint8Array<ArrayBuffer>) {
    await addVersion(first, () =>
      uploadSourceFile(apiKey, first.projectId, sourcePath, content, sourcePath.split("/").at(-1)),
    );
  }

  /** The Chinese file in the first project, with every string approved in English. */
  async function addApprovedFile() {
    await uploadToFirst(CHINESE_FILE, json(CHINESE_STRINGS));
    await seedApproved(first, ENGLISH, ENGLISH_STRINGS);
  }

  /** What the first project's row says while the second has what it last sent. */
  async function expectSentMark(sourcePath: string) {
    await expectMark(
      page,
      first,
      sourcePath,
      uiText(markMessages.sent),
      uiPattern(markMessages.sentTo, { project: second.projectName }),
    );
  }

  /** Changes the English of a string in the editor and approves it. */
  async function changeEnglish(sourcePath: string, key: string, sourceText: string, text: string) {
    await openContentEditor(page, first, sourcePath, undefined, ENGLISH);
    const row = editorRow(page, sourceText);
    const waitForStatus = (status: RegExp) =>
      vi.waitFor(async () => {
        const saved = (await readStrings(first.projectId))[key]!;
        expect(saved.text).toBe(text);
        expect(saved.status).toMatch(status);
      }, SAVED);
    await saveDraft(page, row, text);
    await waitForStatus(/./);
    await approveTranslation(row);
    await waitForStatus(/^approved$/);
  }

  // @journey files.source
  it(
    "sends approved English under its own path, and updates it after a change",
    async () => {
      const chinesePath = `locales/${CHINESE_FILE}`;
      const englishPath = `locales/${ENGLISH_FILE}`;
      await uploadToFirst(chinesePath, json(CHINESE_STRINGS));
      await seedTranslations(first, ENGLISH, {
        title: { text: ENGLISH_STRINGS.title, status: "needs_review" },
        pay: { text: ENGLISH_STRINGS.pay, status: "needs_review" },
      });
      await openContentEditor(page, first, chinesePath, undefined, ENGLISH);
      for (const key of ["title", "pay"] as const) {
        await approveTranslation(editorRow(page, CHINESE_STRINGS[key]));
        await vi.waitFor(
          async () =>
            expect((await readStrings(first.projectId))[key]).toMatchObject({
              text: ENGLISH_STRINGS[key],
              status: "approved",
            }),
          SAVED,
        );
      }
      const firstBefore = await readProject(first.projectId);

      await sendFile(page, first, second, chinesePath);

      expect(await readProject(second.projectId)).toEqual({
        versions: [
          {
            sourcePath: englishPath,
            uploadSurface: "translation_as_source",
            ingestState: "ingested",
            metadata: expect.objectContaining({
              translationSource: expect.objectContaining({
                projectId: first.projectId,
                locale: ENGLISH,
              }),
            }),
          },
        ],
        strings: {
          title: string(ENGLISH_STRINGS.title),
          pay: string(ENGLISH_STRINGS.pay),
          note: string(""),
        },
      });
      // A send reads the first project and changes nothing there.
      expect(await readProject(first.projectId)).toEqual(firstBefore);
      await expectSentMark(chinesePath);
      await expectMark(
        page,
        second,
        englishPath,
        uiText(markMessages.fromProject, { project: first.projectName }),
        uiPattern(markMessages.sentHereFrom, { project: first.projectName }),
      );

      // New projects are set to "Needs review" when source text changes.
      await seedApproved(second, FRENCH, FRENCH_STRINGS);
      const newPay = "Place the order";
      await changeEnglish(chinesePath, "pay", CHINESE_STRINGS.pay, newPay);
      await expectMark(
        page,
        first,
        chinesePath,
        uiText(markMessages.changedSinceSent),
        uiPattern(markMessages.sentToChanged, { project: second.projectName }),
      );
      const changed = await openSendDialog(page, first, second, chinesePath);
      await changed
        .getByText(uiPattern(dialogMessages.lastSentChanged))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await confirmSend(page, second, changed, sendButton(changed));
      const payInReview = string(newPay, {
        text: FRENCH_STRINGS.pay,
        status: "needs_review",
        sourceOutdated: true,
      });
      expect(await readStrings(second.projectId)).toEqual({
        title: string(ENGLISH_STRINGS.title, approved(FRENCH_STRINGS.title)),
        pay: payInReview,
        note: string(""),
      });
      await expectSentMark(chinesePath);

      // A project can keep them approved instead, and the dialog says so before the send.
      await db
        .update(schema.projects)
        .set({ approvedTranslationsOnSourceChange: "stay_approved" })
        .where(eq(schema.projects.id, second.projectId));
      const newTitle = "Welcome back";
      await changeEnglish(chinesePath, "title", CHINESE_STRINGS.title, newTitle);
      const keeping = await openSendDialog(page, first, second, chinesePath);
      await keeping
        .getByText(uiText(dialogMessages.keepsApprovedNote, { project: second.projectName }))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await confirmSend(page, second, keeping, sendButton(keeping));
      expect(await readStrings(second.projectId)).toEqual({
        title: string(newTitle, {
          text: FRENCH_STRINGS.title,
          status: "approved",
          sourceOutdated: true,
        }),
        pay: payInReview,
        note: string(""),
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.source
  it(
    "sends a Word file under the same path, with every string in its place",
    async () => {
      const path = "report.docx";
      await uploadToFirst(path, new Uint8Array(await ooxmlFixture("docx-basic")));
      const sources = Object.entries(await readStrings(first.projectId));
      expect(sources.length).toBeGreaterThan(1);
      // The text goes before the original, whose tags for bold text, links and images must stay.
      const english = Object.fromEntries(
        sources.map(([key, { sourceText }]) => [key, `English: ${sourceText}`]),
      );
      await seedApproved(first, ENGLISH, english);

      await sendFile(page, first, second, path);

      expect(await readVersions(second.projectId)).toEqual([
        expect.objectContaining({
          sourcePath: path,
          uploadSurface: "translation_as_source",
          ingestState: "ingested",
        }),
      ]);
      expect(await readStrings(second.projectId)).toEqual(
        Object.fromEntries(Object.entries(english).map(([key, text]) => [key, string(text)])),
      );
      await expectSentMark(path);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.source.refused
  it(
    "refuses to send while strings have no approved translation, and names them",
    async () => {
      await uploadToFirst(CHINESE_FILE, json({ ...CHINESE_STRINGS, about: "关于我们" }));
      await seedTranslations(first, ENGLISH, {
        title: { text: ENGLISH_STRINGS.title, status: "approved" },
        pay: { text: ENGLISH_STRINGS.pay, status: "needs_review" },
      });

      const dialog = await openSendDialog(page, first, second, CHINESE_FILE);
      await sendButton(dialog).click({ timeout: UI_TIMEOUT_MS });

      const refusal = dialog.getByRole("alert");
      await refusal
        .getByText(uiPattern(dialogMessages.notApproved, { missingCount: 2, totalCount: 3 }))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await refusal.getByRole("listitem").allTextContents()).toEqual([
        "关于我们",
        CHINESE_STRINGS.pay,
      ]);
      expect(await readProject(second.projectId)).toEqual({ versions: [], strings: {} });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.source.refused
  it(
    "does not offer a project in another English, and refuses a send to it",
    async () => {
      const british = await provisionNativeProjectFixture(identity, "British", {
        sourceLocale: "en-GB",
        targetLocales: [FRENCH],
      });
      await addApprovedFile();

      const dialog = await openSendDialog(page, first, second, CHINESE_FILE);
      await projectSelect(dialog).click();
      await page.getByRole("option", { name: second.projectName }).waitFor({ state: "visible" });
      expect(await page.getByRole("option", { name: british.projectName }).count()).toBe(0);

      expect(await requestSend(page, first, british, CHINESE_FILE)).toEqual({
        status: 400,
        body: expect.objectContaining({ error: "locale_not_a_target" }),
      });
      expect(await readProject(british.projectId)).toEqual({ versions: [], strings: {} });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.source.replaced
  it(
    "replaces a file the other project has from elsewhere only after the person agrees",
    async () => {
      await addApprovedFile();
      await uploadByHand(page, second, ENGLISH_FILE, { title: "Old title", legacy: "Old only" });
      const uploaded = await readProject(second.projectId);
      expect(uploaded.strings).toEqual({
        title: string("Old title"),
        legacy: string("Old only"),
      });

      const dialog = await openSendDialog(page, first, second, CHINESE_FILE);
      await dialog
        .getByText(
          uiPattern(dialogMessages.destinationUploadedBy, {
            project: second.projectName,
            file: ENGLISH_FILE,
          }),
        )
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await dialog
        .getByText(uiText(dialogMessages.destinationReplaceConsequence))
        .waitFor({ state: "visible" });
      expect(await sendButton(dialog).count()).toBe(0);
      await dialog
        .getByRole("button", { name: uiText(formDialogMessages.cancel), exact: true })
        .click();
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      // The server asks too, whatever the dialog did.
      expect(await requestSend(page, first, second, CHINESE_FILE)).toEqual({
        status: 409,
        body: expect.objectContaining({ error: "destination_file_replaced" }),
      });
      expect(await readProject(second.projectId)).toEqual(uploaded);

      const agreed = await openSendDialog(page, first, second, CHINESE_FILE);
      await confirmSend(page, second, agreed, replaceButton(agreed));
      expect(await readStrings(second.projectId)).toEqual({
        title: string(ENGLISH_STRINGS.title),
        pay: string(ENGLISH_STRINGS.pay),
        note: string(""),
        legacy: string("Old only", { isHidden: true }),
      });
      await expectMark(
        page,
        second,
        ENGLISH_FILE,
        uiText(markMessages.fromProject, { project: first.projectName }),
        uiPattern(markMessages.replacedUploadedBy),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.source.replaced
  it(
    "says in the first project that a direct upload replaced the file it sent",
    async () => {
      await addApprovedFile();
      await sendFile(page, first, second, CHINESE_FILE);
      await uploadByHand(page, second, ENGLISH_FILE, { title: "Uploaded title" });
      expect(await readStrings(second.projectId)).toEqual({
        title: string("Uploaded title"),
        pay: string(ENGLISH_STRINGS.pay, { isHidden: true }),
        note: string("", { isHidden: true }),
      });

      await expectMark(
        page,
        first,
        CHINESE_FILE,
        uiText(markMessages.replacedIn, { project: second.projectName }),
        uiPattern(markMessages.sentToReplaced, { project: second.projectName }),
      );
      // Sending again would write over that upload, so it asks first.
      const dialog = await openSendDialog(page, first, second, CHINESE_FILE);
      await replaceButton(dialog).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.source.removed
  it(
    "hides a string removed from the first project's file, and keeps its translation",
    async () => {
      await addApprovedFile();
      await sendFile(page, first, second, CHINESE_FILE);
      await seedApproved(second, FRENCH, FRENCH_STRINGS);

      const { pay: _pay, ...withoutPay } = CHINESE_STRINGS;
      await uploadToFirst(CHINESE_FILE, json(withoutPay));
      expect((await readStrings(first.projectId)).pay).toMatchObject({ isHidden: true });
      // Nothing changes in the second project before the file is sent again.
      const sent = {
        title: string(ENGLISH_STRINGS.title, approved(FRENCH_STRINGS.title)),
        pay: string(ENGLISH_STRINGS.pay, approved(FRENCH_STRINGS.pay)),
        note: string(""),
      };
      expect(await readStrings(second.projectId)).toEqual(sent);

      await sendFile(page, first, second, CHINESE_FILE);
      expect(await readStrings(second.projectId)).toEqual({
        ...sent,
        pay: { ...sent.pay, isHidden: true },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.source.refused
  it(
    "refuses to send to a project whose main branch is protected",
    async () => {
      await addApprovedFile();
      await setBranchProtected(await openBranchesPage(page, second), "main", true);

      const dialog = await openSendDialog(page, first, second, CHINESE_FILE);
      await sendButton(dialog).click({ timeout: UI_TIMEOUT_MS });
      await dialog
        .getByRole("alert")
        .filter({ hasText: uiText(dialogMessages.destinationBranchProtected) })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readProject(second.projectId)).toEqual({ versions: [], strings: {} });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.source.refused
  it(
    "offers the action on main only, and for supported formats only",
    async () => {
      const supported = ["a.docx", "b.xlsx", "c.xls", "d.json", "e.jsonc", "f.html"];
      const unsupported = ["g.md", "h.yaml", "i.po", "j.pptx"];
      for (const sourcePath of [...supported, ...unsupported]) {
        await seedSourceFile(first, sourcePath, [{ key: sourcePath, sourceText: "欢迎" }]);
      }
      /** Whether a file's menu on the open Files page has the action. */
      const isOffered = async (sourcePath: string) => {
        await openFileMenu(page, sourcePath);
        // Every file has this one, so the menu is complete once it shows.
        await fileMenuItem(page, menuMessages.download).waitFor({ state: "visible" });
        const count = await fileMenuItem(page, menuMessages.useTranslationAsSource).count();
        await page.keyboard.press("Escape");
        await page.getByRole("menu").first().waitFor({ state: "hidden" });
        return count === 1;
      };

      await openFilesPage(page, first, supported[0]!);
      for (const sourcePath of supported) {
        expect(await isOffered(sourcePath), sourcePath).toBe(true);
      }
      for (const sourcePath of unsupported) {
        expect(await isOffered(sourcePath), sourcePath).toBe(false);
      }

      const branch = "release";
      await createBranch(page, first, branch);
      await openFilesPage(page, first, "d.json", branch);
      expect(await isOffered("d.json")).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );
});
