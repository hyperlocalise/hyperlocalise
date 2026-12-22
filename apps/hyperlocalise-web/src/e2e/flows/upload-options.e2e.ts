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
import type { MessageDescriptor } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { projectFileImportSettingsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-import-settings-dialog.messages";
import { projectFilesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-page-content.messages";
import { projectContentEditorBehaviorMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-content-editor-behavior-settings.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { openFileSetting, saveFileSetting } from "../helpers/file-settings";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { createBranch } from "../helpers/project-branches";
import {
  pickUploadFile,
  pickUploadFileInBrowser,
  uploadButton,
  uploadPickedFile,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

/** Several uploads, and each import waits for background work. */
const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
const SETTLE_MS = 1_000;
const TARGET_LOCALE = "fr-FR";
const CART = "cart.json";
const FOOTER = "footer.json";
const BRANCH = "release";

const FIRST_VERSION = {
  title: "Your cart",
  open: "Open the cart",
  pay: "Pay now",
  promo: "Add a code",
  gift: "Wrap as a gift",
  help: "Need a hand?",
};
const { help: _help, ...WITHOUT_HELP } = FIRST_VERSION;
/** Changes every string but `title` and `help`. */
const SECOND_VERSION = {
  ...FIRST_VERSION,
  open: "View the cart",
  pay: "Pay for the order",
  promo: "Use a code",
  gift: "Make it a gift",
};
const THIRD_VERSION = {
  ...FIRST_VERSION,
  open: "Show the cart",
  pay: "Place the order",
  promo: "Enter a code",
  gift: "Send it as a gift",
};
/** The French each string starts with, for the strings of every file that has the key. */
const FRENCH = {
  title: { text: "Votre panier", status: "approved" },
  open: { text: "Ouvrir le panier", status: "approved" },
  pay: { text: "Payer", status: "draft" },
  promo: { text: "Ajouter un code", status: "needs_review" },
  gift: { text: "Emballage cadeau", status: "rejected" },
  help: { text: "Besoin d'aide ?", status: "approved" },
} as const;

type SourceStrings = Partial<Record<keyof typeof FRENCH, string>>;

type UploadOptions = {
  keepApproved?: boolean;
  deleteMissing?: boolean;
  /** The version branch to upload to. `main` if left out. */
  branch?: string;
};

const sourceFile = (name: string, strings: SourceStrings) => ({
  name,
  mimeType: "application/json",
  content: `${JSON.stringify(strings, null, 2)}\n`,
});

/** The name `readStrings` gives a string: the same key can be in many files and branches. */
const at = (key: keyof typeof FRENCH, path = CART, branch = "main") => `${branch}:${path}:${key}`;

/** Every string in a project with its French translation, hidden strings included. */
async function readStrings(projectId: string) {
  const { projectTranslationKeys: keys, projectTranslations: translations } = schema;
  const rows = await db
    .select({
      branch: keys.branchName,
      path: schema.repositorySourceFiles.sourcePath,
      key: keys.key,
      id: keys.id,
      sourceText: keys.sourceText,
      isHidden: keys.isHidden,
      translationId: translations.id,
      text: translations.text,
      status: translations.status,
      sourceOutdated: translations.sourceOutdated,
    })
    .from(keys)
    .innerJoin(
      schema.repositorySourceFiles,
      eq(schema.repositorySourceFiles.id, keys.repositorySourceFileId),
    )
    .leftJoin(
      translations,
      and(eq(translations.translationKeyId, keys.id), eq(translations.targetLocale, TARGET_LOCALE)),
    )
    .where(eq(keys.projectId, projectId));
  return Object.fromEntries(
    rows.map(({ branch, path, key, ...string }) => [`${branch}:${path}:${key}`, string]),
  );
}

type Strings = Awaited<ReturnType<typeof readStrings>>;

function without(strings: Strings, name: string): Strings {
  return Object.fromEntries(Object.entries(strings).filter(([other]) => other !== name));
}

/** How many of these strings and translations the database still has, whatever they belong to. */
async function countStored(string: Strings[string]) {
  const { projectTranslationKeys: keys, projectTranslations: translations } = schema;
  return {
    strings: await db.$count(keys, eq(keys.id, string.id)),
    translations: await db.$count(translations, eq(translations.id, string.translationId!)),
  };
}

/** The versions of a file, newest first. */
async function readVersions(projectId: string, path: string, branch = "main") {
  const { repositorySourceFiles: files, repositorySourceFileVersions: versions } = schema;
  return db
    .select({ id: versions.id, ingestState: versions.ingestState })
    .from(versions)
    .innerJoin(files, eq(files.id, versions.repositorySourceFileId))
    .where(
      and(eq(files.projectId, projectId), eq(files.sourcePath, path), eq(files.branchName, branch)),
    )
    .orderBy(desc(versions.createdAt), desc(versions.id));
}

/**
 * Runs `upload` and waits until the version it adds is imported. The strings alone would not show
 * that an upload which changes nothing is done.
 */
async function waitForImport(
  projectId: string,
  path: string,
  branch: string | undefined,
  upload: () => Promise<void>,
) {
  const before = await readVersions(projectId, path, branch);
  await upload();
  await vi.waitFor(async () => {
    const versions = await readVersions(projectId, path, branch);
    expect(versions).toHaveLength(before.length + 1);
    expect(versions[0]!.ingestState).toBe("ingested");
  }, BACKGROUND_WORK);
}

function uploadOption(page: Page, label: MessageDescriptor) {
  return page.getByRole("checkbox", { name: uiText(label), exact: true });
}

const keepApprovedOption = (page: Page) =>
  uploadOption(page, projectFilesPageContentMessages.keepApprovedTranslations);
const deleteMissingOption = (page: Page) =>
  uploadOption(page, projectFilesPageContentMessages.deleteMissingKeys);

/** Both upload options are there and unticked. */
async function expectOptionsUnticked(page: Page) {
  for (const option of [keepApprovedOption(page), deleteMissingOption(page)]) {
    await option.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    expect(await option.isChecked()).toBe(false);
  }
}

/** Uploads a file on the Files page with these options ticked, and waits for its import. */
async function uploadAndImport(
  page: Page,
  project: NativeProjectFixture,
  file: ReturnType<typeof sourceFile>,
  { keepApproved = false, deleteMissing = false, branch }: UploadOptions = {},
) {
  await waitForImport(project.projectId, file.name, branch, async () => {
    await pickUploadFileInBrowser(page, project, file, branch);
    if (keepApproved) {
      await keepApprovedOption(page).check({ timeout: UI_TIMEOUT_MS });
    }
    if (deleteMissing) {
      await deleteMissingOption(page).check({ timeout: UI_TIMEOUT_MS });
    }
    await uploadPickedFile(page, file.name);
  });
}

/** Gives every string of the project its French translation from `FRENCH`. */
async function translateAll({ organizationId, projectId }: NativeProjectFixture) {
  const strings = Object.entries(await readStrings(projectId));
  await db.insert(schema.projectTranslations).values(
    strings.map(([name, { id }]) => ({
      organizationId,
      projectId,
      translationKeyId: id,
      targetLocale: TARGET_LOCALE,
      ...FRENCH[name.split(":").at(-1) as keyof typeof FRENCH],
    })),
  );
}

/** Chooses, on the project's settings page, what a changed source does to approved translations. */
async function chooseSourceChangeSetting(
  page: Page,
  project: NativeProjectFixture,
  choice: "stay_approved" | "needs_review",
) {
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/settings?section=content-editor`,
    ),
    "page-project-settings",
  );
  await waitForSettledPage(page);
  await page
    .getByRole("combobox", {
      name: uiText(projectContentEditorBehaviorMessages.sourceChangeLabel),
      exact: true,
    })
    .click({ timeout: UI_TIMEOUT_MS });
  const label =
    choice === "stay_approved"
      ? projectContentEditorBehaviorMessages.sourceChangeStayApproved
      : projectContentEditorBehaviorMessages.sourceChangeNeedsReview;
  await page.getByRole("option", { name: uiText(label), exact: true }).click();
  await page
    .locator("[data-sonner-toast]")
    .filter({ hasText: uiText(projectContentEditorBehaviorMessages.saved) })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect(await readSourceChangeSetting(project.projectId)).toBe(choice);
}

async function readSourceChangeSetting(projectId: string) {
  const [project] = await db
    .select({ setting: schema.projects.approvedTranslationsOnSourceChange })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId));
  return project!.setting;
}

describe("upload options for approvals and missing strings", () => {
  useE2eBrowser();

  let project: NativeProjectFixture;
  let before: Strings;

  /** A project set to "Needs review", with one translated file. */
  beforeEach(async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginAsAdmin(page);
    project = await provisionNativeProjectFixture(identity, "Upload options E2E");
    expect(await readSourceChangeSetting(project.projectId)).toBe("needs_review");
    await uploadAndImport(page, project, sourceFile(CART, FIRST_VERSION));
    await translateAll(project);
    before = await readStrings(project.projectId);
    expect(Object.keys(before)).toHaveLength(Object.keys(FIRST_VERSION).length);
  }, TEST_TIMEOUT_MS);

  /** `before` with the source texts of another version of the file, and these other changes. */
  function withSource(strings: typeof FIRST_VERSION, changes: Partial<Strings[string]>): Strings {
    return Object.fromEntries(
      Object.entries(before).map(([name, string]) => {
        const sourceText = strings[name.split(":").at(-1) as keyof typeof FIRST_VERSION];
        return [
          name,
          sourceText === string.sourceText ? string : { ...string, sourceText, ...changes },
        ];
      }),
    );
  }

  it(
    "keeps the translations of changed strings approved when asked, for that upload only",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;

      await uploadAndImport(page, project, sourceFile(CART, SECOND_VERSION), {
        keepApproved: true,
      });
      // The option says the translations still fit, so none is marked as outdated either.
      expect(await readStrings(projectId)).toEqual(withSource(SECOND_VERSION, {}));

      await uploadAndImport(page, project, sourceFile(CART, THIRD_VERSION));
      const outdated = withSource(THIRD_VERSION, { sourceOutdated: true });
      expect(await readStrings(projectId)).toEqual({
        ...outdated,
        [at("open")]: { ...outdated[at("open")]!, status: "needs_review" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "follows the project setting for approved translations, and leaves the others' status alone",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;

      await chooseSourceChangeSetting(page, project, "stay_approved");
      await waitForImport(projectId, CART, undefined, async () => {
        // The page reads the setting once a file is picked, and offers nothing before that.
        const [settingRead] = await Promise.all([
          page.waitForResponse(
            (response) =>
              response.request().method() === "GET" &&
              new URL(response.url()).pathname.endsWith("/content-editor-behavior"),
            { timeout: UI_TIMEOUT_MS },
          ),
          pickUploadFileInBrowser(page, project, sourceFile(CART, SECOND_VERSION)),
        ]);
        expect(await settingRead.json()).toMatchObject({
          contentEditorBehavior: { approvedTranslationsOnSourceChange: "stay_approved" },
        });
        await deleteMissingOption(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        // Time for the page to show what it read, or the check could pass too early.
        await page.waitForTimeout(SETTLE_MS);
        expect(await keepApprovedOption(page).count()).toBe(0);
        await uploadPickedFile(page, CART);
      });
      // Every status is as it was; the editor marks the changed strings as outdated.
      expect(await readStrings(projectId)).toEqual(
        withSource(SECOND_VERSION, { sourceOutdated: true }),
      );

      await chooseSourceChangeSetting(page, project, "needs_review");
      await waitForImport(projectId, CART, undefined, async () => {
        await pickUploadFileInBrowser(page, project, sourceFile(CART, THIRD_VERSION));
        await expectOptionsUnticked(page);
        await uploadPickedFile(page, CART);
      });
      // Only the approved translation changes: draft, in review and rejected end as above.
      const outdated = withSource(THIRD_VERSION, { sourceOutdated: true });
      expect(await readStrings(projectId)).toEqual({
        ...outdated,
        [at("open")]: { ...outdated[at("open")]!, status: "needs_review" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "deletes a missing string for good when asked, only in that file and on that branch",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      // Another file with the same keys, and a branch with a copy of both files.
      await uploadAndImport(page, project, sourceFile(FOOTER, { help: FIRST_VERSION.help }));
      await db.insert(schema.projectTranslations).values({
        organizationId: project.organizationId,
        projectId,
        translationKeyId: (await readStrings(projectId))[at("help", FOOTER)]!.id,
        targetLocale: TARGET_LOCALE,
        ...FRENCH.help,
      });
      await createBranch(page, project, BRANCH);
      const start = await readStrings(projectId);
      expect(Object.keys(start)).toHaveLength(2 * (Object.keys(FIRST_VERSION).length + 1));
      const onMain = start[at("help")]!;
      const onBranch = start[at("help", CART, BRANCH)]!;
      expect(onBranch).toMatchObject(FRENCH.help);

      await uploadAndImport(page, project, sourceFile(CART, WITHOUT_HELP), {
        deleteMissing: true,
      });
      expect(await readStrings(projectId)).toEqual(without(start, at("help")));
      expect(await countStored(onMain)).toEqual({ strings: 0, translations: 0 });

      // Unlike a hidden string, it comes back as a new one, without its translation.
      await uploadAndImport(page, project, sourceFile(CART, FIRST_VERSION));
      const restored = await readStrings(projectId);
      const { [at("help")]: help } = restored;
      expect(help).toEqual({
        id: expect.any(String),
        sourceText: FIRST_VERSION.help,
        isHidden: false,
        translationId: null,
        text: null,
        status: null,
        sourceOutdated: null,
      });
      expect(help!.id).not.toBe(onMain.id);
      expect(restored).toEqual({ ...start, [at("help")]: help });

      await uploadAndImport(page, project, sourceFile(CART, WITHOUT_HELP), {
        deleteMissing: true,
        branch: BRANCH,
      });
      expect(await readStrings(projectId)).toEqual(without(restored, at("help", CART, BRANCH)));
      expect(await countStored(onBranch)).toEqual({ strings: 0, translations: 0 });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "deletes nothing when the file is the same, nor when its import filters change afterwards",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;

      await uploadAndImport(page, project, sourceFile(CART, FIRST_VERSION), {
        deleteMissing: true,
      });
      expect(await readStrings(projectId)).toEqual(before);

      // Saving the filters reads the same upload again, and the uploaded file still has `help`.
      const dialog = await openFileSetting(page, project, CART, "importFilters");
      await dialog
        .getByLabel(uiText(projectFileImportSettingsDialogMessages.excludeKeyPathsLabel), {
          exact: true,
        })
        .fill("help");
      await saveFileSetting(dialog, "importFilters");
      await vi.waitFor(async () => {
        expect(await readStrings(projectId)).toEqual({
          ...before,
          [at("help")]: { ...before[at("help")]!, isHidden: true },
        });
      }, BACKGROUND_WORK);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "starts each upload with both options unticked",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const tickBoth = async () => {
        await keepApprovedOption(page).check();
        await deleteMissingOption(page).check();
      };

      await pickUploadFileInBrowser(page, project, sourceFile(CART, FIRST_VERSION));
      await expectOptionsUnticked(page);
      await tickBoth();
      await page
        .getByRole("button", { name: uiText(projectFilesPageContentMessages.remove), exact: true })
        .click();
      await deleteMissingOption(page).waitFor({ state: "detached", timeout: UI_TIMEOUT_MS });

      await pickUploadFile(page, sourceFile(CART, FIRST_VERSION));
      await expectOptionsUnticked(page);
      await tickBoth();
      await waitForImport(projectId, CART, undefined, () => uploadPickedFile(page, CART));
      await deleteMissingOption(page).waitFor({ state: "detached", timeout: UI_TIMEOUT_MS });

      // Still the same page, so options kept from the last upload would show here.
      await pickUploadFile(page, sourceFile(CART, { ...WITHOUT_HELP, open: SECOND_VERSION.open }));
      await expectOptionsUnticked(page);
      // Not `uploadPickedFile`: the last upload's message may still show.
      await waitForImport(projectId, CART, undefined, () => uploadButton(page).click());
      expect(await readStrings(projectId)).toEqual({
        ...before,
        [at("open")]: {
          ...before[at("open")]!,
          sourceText: SECOND_VERSION.open,
          status: "needs_review",
          sourceOutdated: true,
        },
        [at("help")]: { ...before[at("help")]!, isHidden: true },
      });
    },
    TEST_TIMEOUT_MS,
  );
});
