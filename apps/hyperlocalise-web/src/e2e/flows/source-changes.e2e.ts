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
 * What a manager does after a release changed the source text: see on the project's overview what
 * is new or changed, open exactly those strings, and have AI translate only them.
 *
 * The changes are those of the last upload, and files sent one by one within a minute of each other
 * are one upload. A test's first import would join the update after it, so `makeOlder` moves it back.
 */
import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { projectOverviewFocusMessages as focusMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-focus.messages";
import { projectOverviewLanguagesMessages as languagesMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-languages.messages";
import { projectOverviewPanelsMessages as panelsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-overview-panels.messages";
import { contentEditorQueueFilterCategoryMessages } from "@/components/content-editor/queue/content-editor-queue-filter-categories.messages";
import { contentEditorQueuePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { db, schema } from "@/lib/database/client";

import { E2E_DEFAULT_LOCALE, e2eUrl } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import {
  approveButton,
  editorRow,
  filterQueue,
  forgetEditorTips,
  lockString,
  openContentEditor,
  readTranslations,
  SAVED,
  seedTranslations,
  signInMember,
  skipEditorIntroduction,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { expectToast } from "../helpers/job-page-fixture";
import {
  gotoFilesPage,
  pickUploadFiles,
  readVersions,
  uploadPickedFiles,
  waitForImport,
} from "../helpers/project-files";
import {
  expectNextStep,
  expectNoOverviewButtons,
  languageName,
  openOverview,
  overviewButton,
} from "../helpers/project-overview";
import { BACKGROUND_WORK, createApiKey, uploadSourceFile } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

/** Several uploads and a job, which all wait for background work. */
const TEST_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
const PAGE_TIMEOUT_MS = 60_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const JAPANESE = "ja-JP";
const CART = "cart.json";
const FOOTER = "footer.json";
const ABOUT = "about.json";

type Strings = Record<string, string>;

/** A text no other test has, because the AI mock is asked for its requests by text. */
const unique = (text: string) => `${text} ${randomUUID().slice(0, 8)} now`;
/** What the AI mock answers for a text. */
const fromAi = (locale: string, text: string) => ({
  text: `[${locale}] ${text}`,
  status: "needs_review",
});
const approved = (text: string) => ({ text, status: "approved" as const });

const contentOf = (strings: Strings, indent = 2) => `${JSON.stringify(strings, null, indent)}\n`;

/** Runs `upload` and waits until each of these files has its new version imported. */
async function waitForImports(
  projectId: string,
  names: string[],
  upload: () => Promise<void>,
): Promise<void> {
  const [name, ...others] = names;
  if (!name) return upload();
  await waitForImport(projectId, name, undefined, () => waitForImports(projectId, others, upload));
}

/** Uploads these files together on the Files page, and waits until each is imported. */
async function uploadTogether(
  page: Page,
  project: NativeProjectFixture,
  files: Record<string, Strings>,
  indent?: number,
) {
  const names = Object.keys(files);
  await waitForImports(project.projectId, names, async () => {
    await gotoFilesPage(page, project);
    await pickUploadFiles(
      page,
      names.map((name) => ({
        name,
        mimeType: "application/json",
        content: contentOf(files[name]!, indent),
      })),
    );
    await uploadPickedFiles(page, names);
  });
}

/** Moves every upload so far, and the strings it added, an hour back. */
async function makeOlder(projectId: string) {
  const { repositorySourceFileVersions: versions, projectTranslationKeys: keys } = schema;
  await db
    .update(versions)
    .set({ createdAt: sql`${versions.createdAt} - interval '1 hour'` })
    .where(eq(versions.projectId, projectId));
  await db
    .update(keys)
    .set({ createdAt: sql`${keys.createdAt} - interval '1 hour'` })
    .where(eq(keys.projectId, projectId));
}

async function readKeyId(projectId: string, key: string) {
  const keys = schema.projectTranslationKeys;
  const rows = await db
    .select({ id: keys.id, key: keys.key })
    .from(keys)
    .where(eq(keys.projectId, projectId));
  return rows.find((row) => row.key === key)!.id;
}

/** Each AI job of the project: its languages, and the strings a job on chosen strings holds. */
async function readJobs(projectId: string) {
  const { jobs, translationJobDetails: details, translationJobKeys: jobKeys } = schema;
  const rows = await db
    .select({
      id: jobs.id,
      status: jobs.status,
      kind: jobs.kind,
      assigneeType: jobs.assigneeType,
      type: details.type,
      inputPayload: jobs.inputPayload,
    })
    .from(jobs)
    .innerJoin(details, eq(details.jobId, jobs.id))
    .where(eq(jobs.projectId, projectId));
  const found = await Promise.all(
    rows.map(async ({ id, inputPayload, ...job }) => {
      const input = inputPayload as {
        targetLocales: string[];
        metadata?: { title?: string };
      };
      const keys = await db
        .select({ key: schema.projectTranslationKeys.key })
        .from(jobKeys)
        .innerJoin(
          schema.projectTranslationKeys,
          eq(schema.projectTranslationKeys.id, jobKeys.translationKeyId),
        )
        .where(eq(jobKeys.jobId, id));
      return {
        ...job,
        // The title of a job on a whole file has the time in it.
        title: job.type === "keys" ? input.metadata?.title : undefined,
        targetLocales: input.targetLocales.toSorted(),
        keys: keys.map(({ key }) => key).toSorted(),
      };
    }),
  );
  return found.toSorted((a, b) => (a.title ?? "").localeCompare(b.title ?? ""));
}

type AgentJob = Awaited<ReturnType<typeof readJobs>>[number];

/** A finished AI job on the changed strings of one file. */
const changesJob = (file: string, targetLocales: string[], keys: string[]): AgentJob => ({
  status: "succeeded",
  kind: "translation",
  assigneeType: "agent",
  type: "keys",
  title: uiText(panelsMessages.changesJobTitle, { file }),
  targetLocales: targetLocales.toSorted(),
  keys: keys.toSorted(),
});

/** Waits until the project's AI jobs are exactly these. */
async function expectJobs(projectId: string, jobs: AgentJob[]) {
  await vi.waitFor(async () => {
    expect(await readJobs(projectId)).toEqual(jobs);
  }, BACKGROUND_WORK);
}

/** Checks that the AI mock was asked about each of `asked` and about none of `never`. */
async function expectAskedOnlyFor(asked: string[], never: string[]) {
  for (const text of asked) {
    expect(await aiRequestsWithText(text), text).not.toEqual([]);
  }
  for (const text of never) {
    expect(await aiRequestsWithText(text), text).toEqual([]);
  }
}

/** The **Source updated** card of the open overview. */
function changesCard(page: Page) {
  return page.getByRole("region", { name: uiText(focusMessages.sourceUpdatedTitle), exact: true });
}

/** Waits until the card says this about the last upload. `files` has each file's changed strings. */
async function expectChangesCard(
  page: Page,
  expected: {
    newStrings: number;
    changedStrings: number;
    files: Record<string, number>;
    /** What the card says to do. By default, to let AI translate. */
    description?: MessageDescriptor;
  },
) {
  const { newStrings, changedStrings, files } = expected;
  const names = Object.keys(files);
  const strings = [
    ...(newStrings > 0 ? [uiText(focusMessages.newStringsCount, { count: newStrings })] : []),
    ...(changedStrings > 0
      ? [uiText(focusMessages.changedStringsCount, { count: changedStrings })]
      : []),
  ];
  const description = uiText(expected.description ?? focusMessages.sourceUpdatedDescription, {
    strings: new Intl.ListFormat(E2E_DEFAULT_LOCALE).format(strings),
    files:
      names.length === 1 ? names[0]! : uiText(focusMessages.filesCount, { count: names.length }),
  });
  await changesCard(page)
    .getByText(description, { exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  const chips = await changesCard(page).getByRole("listitem").allTextContents();
  expect(chips.toSorted()).toEqual(
    Object.entries(files)
      .map(([name, count]) => `${name}${count}`)
      .toSorted(),
  );
}

/** Follows a link of the card to the editor. */
async function openEditorFromCard(
  page: Page,
  project: NativeProjectFixture,
  link: MessageDescriptor,
) {
  await page.evaluate(() => localStorage.clear());
  await forgetEditorTips(project.organizationId);
  await overviewButton(page, link).click({ timeout: UI_TIMEOUT_MS });
  await page.waitForURL((url) => url.pathname.endsWith("/strings"), { timeout: PAGE_TIMEOUT_MS });
  await skipEditorIntroduction(page);
}

/** Waits until the editor lists exactly the strings with these source texts. */
async function expectRows(page: Page, sourceTexts: string[]) {
  await vi.waitFor(
    async () => {
      expect(await page.locator("[data-segment-row]").count()).toBe(sourceTexts.length);
      for (const text of sourceTexts) {
        expect(await editorRow(page, text).count(), text).toBe(1);
      }
    },
    { timeout: UI_TIMEOUT_MS, interval: 250 },
  );
}

/** Confirms the open dialog that starts AI translation, which must be for this many languages. */
async function startTranslation(page: Page, locales: string[], jobCount: number) {
  const title =
    locales.length === 1
      ? uiText(panelsMessages.translateTitleOne, { language: languageName(locales[0]!) })
      : uiText(panelsMessages.translateTitleMany, { count: locales.length });
  await page
    .getByRole("dialog", { name: title, exact: true })
    .getByRole("button", { name: uiText(panelsMessages.startTranslation), exact: true })
    .click({ timeout: UI_TIMEOUT_MS });
  await expectToast(page, uiText(panelsMessages.translationStarted, { count: jobCount }));
}

async function translateChanges(page: Page, locales: string[], jobCount: number) {
  await overviewButton(page, focusMessages.translateChanges).click({ timeout: UI_TIMEOUT_MS });
  await startTranslation(page, locales, jobCount);
}

describe("translating what a new source version changed", () => {
  useE2eBrowser();

  let page: Page;
  let admin: EmulatorIdentity;

  beforeEach(async () => {
    page = getE2ePage();
    await page.context().clearCookies();
    admin = await loginAsAdmin(page);
  }, TEST_TIMEOUT_MS);

  const createProject = (targetLocales: string[]) =>
    provisionNativeProjectFixture(admin, "Source changes E2E", { targetLocales });

  // @journey files.version.only
  it(
    "shows what an upload added and changed, opens exactly those strings, and translates only them",
    async () => {
      const project = await createProject([FRENCH, GERMAN]);
      const { projectId } = project;
      const first = {
        title: unique("Your cart"),
        open: unique("Open the cart"),
        // Untranslated since before the update, so it is not part of it.
        note: unique("Add a note"),
        help: unique("Need a hand"),
      };
      await uploadTogether(page, project, { [CART]: first });
      await seedTranslations(project, FRENCH, {
        title: approved("Votre panier"),
        open: approved("Ouvrir le panier"),
        help: approved("Besoin d'aide"),
      });
      await seedTranslations(project, GERMAN, { title: approved("Ihr Warenkorb") });
      await makeOlder(projectId);

      const { help: removed, ...kept } = first;
      const second = { ...kept, open: unique("View the cart"), gift: unique("Wrap as a gift") };
      await uploadTogether(page, project, { [CART]: second });

      await openOverview(page, project);
      await expectChangesCard(page, { newStrings: 1, changedStrings: 1, files: { [CART]: 2 } });

      await openEditorFromCard(page, project, focusMessages.openChangedStrings);
      expect(Object.fromEntries(new URL(page.url()).searchParams)).toMatchObject({
        locale: FRENCH,
        queueFilter: "changed_since_sync",
      });
      await expectRows(page, [second.open, second.gift]);

      // The filter picked by hand shows the same list.
      await openContentEditor(page, project, CART);
      await expectRows(page, Object.values(second));
      await filterQueue(
        page,
        contentEditorQueueFilterCategoryMessages.status,
        uiText(contentEditorQueuePanelMessages.filterChangedSinceSync),
      );
      await expectRows(page, [second.open, second.gift]);

      await openOverview(page, project);
      await translateChanges(page, [FRENCH, GERMAN], 1);
      await expectJobs(projectId, [changesJob(CART, [FRENCH, GERMAN], ["gift", "open"])]);
      expect(await readTranslations(projectId, FRENCH)).toEqual({
        title: approved("Votre panier"),
        // It has a translation, so the job leaves it for a reviewer.
        open: { text: "Ouvrir le panier", status: "needs_review" },
        gift: fromAi(FRENCH, second.gift),
        help: approved("Besoin d'aide"),
      });
      expect(await readTranslations(projectId, GERMAN)).toEqual({
        title: approved("Ihr Warenkorb"),
        open: fromAi(GERMAN, second.open),
        gift: fromAi(GERMAN, second.gift),
      });
      await expectAskedOnlyFor(
        [second.open, second.gift],
        [first.title, first.open, first.note, removed],
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.version.only
  it(
    "starts one job for each changed file, in the languages where it lacks a translation",
    async () => {
      const project = await createProject([FRENCH, GERMAN]);
      const { projectId } = project;
      const cart = { open: unique("Open the cart") };
      const footer = { terms: unique("Terms of sale") };
      const about = { story: unique("Our story") };
      await uploadTogether(page, project, { [CART]: cart, [FOOTER]: footer, [ABOUT]: about });
      await seedTranslations(project, FRENCH, { open: approved("Ouvrir le panier") });
      await makeOlder(projectId);

      const newCart = { open: unique("View the cart") };
      const newFooter = { ...footer, contact: unique("Contact us") };
      await uploadTogether(page, project, { [CART]: newCart, [FOOTER]: newFooter });

      await openOverview(page, project);
      await expectChangesCard(page, {
        newStrings: 1,
        changedStrings: 1,
        files: { [CART]: 1, [FOOTER]: 1 },
      });
      await translateChanges(page, [FRENCH, GERMAN], 2);
      await expectJobs(projectId, [
        changesJob(CART, [GERMAN], ["open"]),
        changesJob(FOOTER, [FRENCH, GERMAN], ["contact"]),
      ]);
      expect(await readTranslations(projectId, FRENCH)).toEqual({
        open: { text: "Ouvrir le panier", status: "needs_review" },
        contact: fromAi(FRENCH, newFooter.contact),
      });
      expect(await readTranslations(projectId, GERMAN)).toEqual({
        open: fromAi(GERMAN, newCart.open),
        contact: fromAi(GERMAN, newFooter.contact),
      });
      await expectAskedOnlyFor(
        [newCart.open, newFooter.contact],
        [cart.open, footer.terms, about.story],
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.version.only.languages
  it(
    "translates only the chosen languages, and all that is left in one without changed strings to translate",
    async () => {
      const project = await createProject([FRENCH, GERMAN, JAPANESE]);
      const { projectId } = project;
      const first = { title: unique("Your cart") };
      await uploadTogether(page, project, { [CART]: first });
      await makeOlder(projectId);
      const second = { ...first, gift: unique("Wrap as a gift") };
      await uploadTogether(page, project, { [CART]: second });
      const japaneseGift = approved("ギフト包装");
      await seedTranslations(project, JAPANESE, { gift: japaneseGift });

      await openOverview(page, project);
      await overviewButton(page, focusMessages.chooseLanguages).click({ timeout: UI_TIMEOUT_MS });
      for (const locale of [GERMAN, JAPANESE]) {
        await page
          .getByRole("checkbox", {
            name: uiText(languagesMessages.selectLanguage, { language: languageName(locale) }),
            exact: true,
          })
          .click();
      }
      await overviewButton(page, languagesMessages.translateSelected).click();
      await startTranslation(page, [GERMAN, JAPANESE], 2);

      await expectJobs(projectId, [
        {
          status: "succeeded",
          kind: "translation",
          assigneeType: "agent",
          type: "file",
          title: undefined,
          targetLocales: [JAPANESE],
          keys: [],
        },
        changesJob(CART, [GERMAN], ["gift"]),
      ]);
      expect(await readTranslations(projectId, GERMAN)).toEqual({
        gift: fromAi(GERMAN, second.gift),
      });
      expect(await readTranslations(projectId, JAPANESE)).toEqual({
        title: fromAi(JAPANESE, first.title),
        gift: japaneseGift,
      });
      expect(await readTranslations(projectId, FRENCH)).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.version.only.existing
  it(
    "leaves existing, rejected and locked strings alone",
    async () => {
      const project = await createProject([FRENCH]);
      const { projectId } = project;
      const first = {
        approved: unique("Pay now"),
        draft: unique("Add a code"),
        rejected: unique("Wrap as a gift"),
        locked: unique("Order number"),
        empty: unique("Track the order"),
      };
      await uploadTogether(page, project, { [CART]: first });
      const french = {
        approved: approved("Payer"),
        draft: { text: "Ajouter un code", status: "draft" as const },
        rejected: { text: "Emballage", status: "rejected" as const },
      };
      await seedTranslations(project, FRENCH, french);
      await lockString(project, await readKeyId(projectId, "locked"));
      await makeOlder(projectId);

      const second = {
        approved: unique("Pay for the order"),
        draft: unique("Use a code"),
        rejected: unique("Make it a gift"),
        locked: unique("Order reference"),
        empty: unique("Follow the order"),
      };
      await uploadTogether(page, project, { [CART]: second });
      await openOverview(page, project);
      const changes = { newStrings: 0, changedStrings: 5, files: { [CART]: 5 } };
      await expectChangesCard(page, changes);
      await translateChanges(page, [FRENCH], 1);

      // The job holds every changed string, and works only on the one without a translation.
      await expectJobs(projectId, [changesJob(CART, [FRENCH], Object.keys(second))]);
      expect(await readTranslations(projectId)).toEqual({
        ...french,
        approved: { ...french.approved, status: "needs_review" },
        empty: fromAi(FRENCH, second.empty),
      });
      await expectAskedOnlyFor(
        [second.empty],
        [second.approved, second.draft, second.rejected, second.locked],
      );

      // What is left was written for the old text, so it is for people.
      await openOverview(page, project);
      await expectChangesCard(page, {
        ...changes,
        description: focusMessages.sourceUpdatedDescriptionTranslated,
      });
      await expectNoOverviewButtons(
        page,
        focusMessages.translateChanges,
        focusMessages.chooseLanguages,
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.version.only.done
  it(
    "keeps the card until each changed string has a translation of its new text",
    async () => {
      const project = await createProject([FRENCH]);
      const { projectId } = project;
      const first = { title: unique("Your cart"), open: unique("Open the cart") };
      await uploadTogether(page, project, { [CART]: first });
      await seedTranslations(project, FRENCH, {
        title: approved("Votre panier"),
        open: approved("Ouvrir le panier"),
      });
      await makeOlder(projectId);
      const second = { ...first, open: unique("View the cart"), gift: unique("Wrap as a gift") };
      await uploadTogether(page, project, { [CART]: second });

      await openOverview(page, project);
      await translateChanges(page, [FRENCH], 1);
      await expectJobs(projectId, [changesJob(CART, [FRENCH], ["gift", "open"])]);

      // `gift` is done. `open` still has the translation of its old text.
      await openOverview(page, project);
      await expectChangesCard(page, {
        newStrings: 1,
        changedStrings: 1,
        files: { [CART]: 2 },
        description: focusMessages.sourceUpdatedDescriptionTranslated,
      });
      await openEditorFromCard(page, project, focusMessages.openChangedStrings);
      const row = editorRow(page, second.open);
      await typeTranslation(page, row, "Voir le panier");
      await approveButton(row).click({ timeout: UI_TIMEOUT_MS });
      await vi.waitFor(async () => {
        expect((await readTranslations(projectId)).open).toEqual(approved("Voir le panier"));
      }, SAVED);

      await openOverview(page, project);
      await expectNextStep(page, focusMessages.readyForReviewTitle);
      expect(await changesCard(page).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.version.only.done
  it(
    "shows no changes after an upload that changes no string",
    async () => {
      const project = await createProject([FRENCH]);
      const { projectId } = project;
      const first = { title: unique("Your cart") };
      await uploadTogether(page, project, { [CART]: first });
      await seedTranslations(project, FRENCH, { title: approved("Votre panier") });
      await makeOlder(projectId);

      // Another layout of the same strings, so the file itself is not the same.
      await uploadTogether(page, project, { [CART]: first }, 4);
      await openOverview(page, project);
      await expectNextStep(page, focusMessages.allCaughtUp);
      expect(await changesCard(page).count()).toBe(0);
      await makeOlder(projectId);

      const second = { ...first, gift: unique("Wrap as a gift") };
      await uploadTogether(page, project, { [CART]: second });
      await openOverview(page, project);
      await expectChangesCard(page, { newStrings: 1, changedStrings: 0, files: { [CART]: 1 } });
      await makeOlder(projectId);

      // The changes are always those of the last upload. The string is still offered as work to do.
      await uploadTogether(page, project, { [CART]: second }, 4);
      await openOverview(page, project);
      await expectNextStep(page, focusMessages.readyTitle);
      expect(await changesCard(page).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.version.only.together
  it(
    "counts files sent one by one within a minute as one upload",
    async () => {
      const { secret } = await createApiKey(page, admin);
      const project = await createProject([FRENCH]);
      const { projectId } = project;
      // As the CLI sends them: each file on its own, with nothing that says they belong together.
      const uploadOneByOne = (files: Record<string, Strings>) =>
        waitForImports(projectId, Object.keys(files), async () => {
          for (const [name, strings] of Object.entries(files)) {
            await uploadSourceFile(secret, projectId, name, contentOf(strings), name);
          }
        });
      await uploadOneByOne({
        [CART]: { open: unique("Open the cart") },
        [FOOTER]: { terms: unique("Terms of sale") },
      });
      await makeOlder(projectId);
      await uploadOneByOne({
        [CART]: { open: unique("View the cart") },
        [FOOTER]: { terms: unique("Terms and conditions") },
      });

      await openOverview(page, project);
      await expectChangesCard(page, {
        newStrings: 0,
        changedStrings: 2,
        files: { [CART]: 1, [FOOTER]: 1 },
      });

      // More than a minute apart, they are two uploads and only the last one counts.
      const { repositorySourceFileVersions: versions } = schema;
      const [cartVersion] = await readVersions(projectId, CART);
      await db
        .update(versions)
        .set({ createdAt: sql`${versions.createdAt} - interval '2 minutes'` })
        .where(eq(versions.id, cartVersion!.id));
      await openOverview(page, project);
      await expectChangesCard(page, { newStrings: 0, changedStrings: 1, files: { [FOOTER]: 1 } });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.version.only.roles
  it(
    "lets a translator see the changes but not start their translation",
    async () => {
      const project = await createProject([FRENCH, GERMAN]);
      const { projectId } = project;
      const first = { title: unique("Your cart") };
      await uploadTogether(page, project, { [CART]: first });
      await makeOlder(projectId);
      const second = { ...first, gift: unique("Wrap as a gift") };
      await uploadTogether(page, project, { [CART]: second });
      const [version] = await readVersions(projectId, CART);

      await signInMember(page, admin, "translator");
      await openOverview(page, project);
      await expectChangesCard(page, { newStrings: 1, changedStrings: 0, files: { [CART]: 1 } });
      await expectNoOverviewButtons(
        page,
        focusMessages.translateChanges,
        focusMessages.chooseLanguages,
      );

      // Nor with the request the button would send.
      const response = await page.request.post(
        e2eUrl(`/api/orgs/${project.organizationSlug}/projects/${projectId}/jobs`),
        {
          data: {
            type: "keys",
            kind: "translation",
            assignToAgent: true,
            keysInput: {
              sourceLocale: "en-US",
              targetLocales: [FRENCH, GERMAN],
              sourceVersionIds: [version!.id],
            },
          },
        },
      );
      expect(response.status()).toBe(403);
      expect(await readJobs(projectId)).toEqual([]);

      await openEditorFromCard(page, project, focusMessages.viewChanges);
      await expectRows(page, [second.gift]);
    },
    TEST_TIMEOUT_MS,
  );
});
