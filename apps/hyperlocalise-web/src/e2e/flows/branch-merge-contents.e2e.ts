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
/** What a merge carries to the parent besides text, what it may not touch, and child branches. */
import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { projectBranchesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/branches/_components/project-branches-page-content.messages";
import { projectFileMessageFormatDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-message-format-dialog.messages";
import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  lockString,
  openContentEditor,
  openRow,
  openTaskContentEditor,
  readRevisions,
  seedTranslations,
  tickRows,
} from "../helpers/content-editor-fixture";
import { createTask, openPanel } from "../helpers/editor-actions";
import {
  openFileSetting,
  readFileSettings,
  readFileStrings,
  saveFileSetting,
} from "../helpers/file-settings";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { openJobPage } from "../helpers/job-page-fixture";
import { openMembersPage, orgRequest } from "../helpers/members";
import {
  confirmMerge,
  createBranch,
  hideRemovedSwitch,
  mergeButton,
  openBranchesPage,
  openMergeDialog,
  readBranchStatus,
  readHiddenKeys,
  readStringRows,
  readStrings,
  setBranchProtected,
  SOURCE_FILE_NAME,
  type Strings,
  submitMerge,
  translateInEditor,
  uploadSource,
} from "../helpers/project-branches";
import { uploadFileInBrowser } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import { expectFailure } from "../helpers/failure-notice";

const TEST_TIMEOUT_MS = 420_000;
const PAGE_TIMEOUT_MS = 30_000;
const TARGET_LOCALE = "fr-FR";
const BRANCH = "release-checkout";
const { mergeUseBase, mergeUseBranch } = projectBranchesPageContentMessages;

/** What `main` holds when the branch is made. */
const BASE = {
  title: { sourceText: "Your basket", text: "Votre panier", status: "approved" },
  pay: { sourceText: "Pay now", text: "Payer", status: "needs_review" },
  help: { sourceText: "Need a hand?", text: "Besoin d'aide ?", status: "needs_review" },
} as const satisfies Strings;
const { help: _removed, ...WITHOUT_HELP } = BASE;

type SourceChangeSetting = "stay_approved" | "needs_review";

/** Signs in as an admin with a project whose `main` holds the base strings, and a branch of it. */
async function provisionBranch(name: string, setting?: SourceChangeSetting) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, name);
  if (setting) {
    await db
      .update(schema.projects)
      .set({ approvedTranslationsOnSourceChange: setting })
      .where(eq(schema.projects.id, project.projectId));
  }
  await uploadSource(page, project, "main", BASE);
  await seedTranslations(project, TARGET_LOCALE, BASE);
  await createBranch(page, project, BRANCH);
  expect(await readStrings(project.projectId, BRANCH)).toEqual(BASE);
  return { page, identity, project, projectId: project.projectId };
}

/** A merged branch keeps its row, as merged, and none of its strings. */
async function expectMerged(projectId: string, branchName: string) {
  expect(await readBranchStatus(projectId, branchName)).toBe("merged");
  expect(await readStrings(projectId, branchName)).toEqual({});
}

describe("what merging a version branch carries to its parent", () => {
  useE2eBrowser();

  // @journey branch.merge.removed
  it.each([
    { does: "keeps", hide: false, hidden: [], shown: BASE },
    { does: "hides", hide: true, hidden: ["help"], shown: WITHOUT_HELP },
  ])(
    "$does a string removed on the branch, with the hide option $hide",
    async ({ hide, hidden, shown }) => {
      const { page, project, projectId } = await provisionBranch("Branch removal E2E");
      await uploadSource(page, project, BRANCH, WITHOUT_HELP);
      expect(await readHiddenKeys(projectId, "main")).toEqual([]);

      const dialog = await openMergeDialog(page, await openBranchesPage(page, project), BRANCH, {
        added: 0,
        changed: 0,
        conflicted: 0,
        removed: 1,
      });
      expect(await hideRemovedSwitch(dialog).isChecked()).toBe(false);
      if (hide) await hideRemovedSwitch(dialog).click();
      await confirmMerge(page, dialog, BRANCH, mergeUseBase);

      // Hidden at most: the string and its translation stay in the database.
      expect(await readStrings(projectId, "main")).toEqual(BASE);
      expect(await readHiddenKeys(projectId, "main")).toEqual(hidden);
      await expectMerged(projectId, BRANCH);

      await openContentEditor(page, project, SOURCE_FILE_NAME);
      for (const { sourceText } of Object.values(shown)) {
        await editorRow(page, sourceText).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
      }
      expect(await page.locator("[data-segment-row]").count()).toBe(Object.keys(shown).length);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.merge.files
  it(
    "brings a new file with its strings, their order, translations and settings",
    async () => {
      const { page, project, projectId } = await provisionBranch("Branch new file E2E");
      const file = "emails.json";
      // Not in alphabetical order, so the order they keep is the file's.
      const strings = {
        welcome: "Welcome, {name}",
        bye: "See you on {date}",
        again: "Come again",
      };
      await uploadFileInBrowser(
        page,
        project,
        {
          name: file,
          mimeType: "application/json",
          content: `${JSON.stringify(strings, null, 2)}\n`,
        },
        BRANCH,
      );
      const readFile = (branch: string) => readFileStrings(projectId, file, TARGET_LOCALE, branch);
      await vi.waitFor(async () => {
        expect(Object.keys(await readFile(BRANCH))).toEqual(Object.keys(strings));
      }, BACKGROUND_WORK);

      const settings = await openFileSetting(page, project, file, "placeholderFormat", BRANCH);
      await settings
        .getByRole("combobox", {
          name: uiText(projectFileMessageFormatDialogMessages.formatLabel),
          exact: true,
        })
        .click();
      await page
        .getByRole("option", {
          name: uiText(projectFileMessageFormatDialogMessages.formatIcu),
          exact: true,
        })
        .click();
      await saveFileSetting(settings, "placeholderFormat");
      await seedTranslations(project, TARGET_LOCALE, {
        welcome: { text: "Bienvenue, {name}", status: "approved" },
        bye: { text: "À bientôt, le {date}", status: "needs_review" },
      });

      const withoutIds = async (branch: string) =>
        Object.entries(await readFile(branch)).map(([key, { id: _id, ...string }]) => ({
          key,
          ...string,
        }));
      const onBranch = await withoutIds(BRANCH);
      const branchSettings = await readFileSettings(projectId, file, BRANCH);
      expect(branchSettings.messageFormat).toBe("icu");
      expect(await withoutIds("main")).toEqual([]);

      const dialog = await openMergeDialog(page, await openBranchesPage(page, project), BRANCH, {
        added: 3,
        changed: 0,
        conflicted: 0,
      });
      await confirmMerge(page, dialog, BRANCH, mergeUseBase);

      // As entries, so the order counts too.
      expect(await withoutIds("main")).toEqual(onBranch);
      expect(await readFileSettings(projectId, file)).toEqual(branchSettings);
      await expectMerged(projectId, BRANCH);

      await openContentEditor(page, project, file);
      await editorRow(page, "Come again").waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
      expect(await page.locator("[data-segment-row]").count()).toBe(3);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.merge.history
  it(
    "moves the branch's jobs and the history of its translations",
    async () => {
      const { page, project, projectId } = await provisionBranch("Branch history E2E");
      const edited = { sourceText: BASE.pay.sourceText, text: "Régler", status: "draft" };
      await translateInEditor(page, project, BRANCH, [edited]);
      await tickRows(page, [BASE.title.sourceText, BASE.pay.sourceText]);
      const title = "Check the release strings";
      await createTask(page, {
        title,
        languages: { all: [TARGET_LOCALE], wanted: [TARGET_LOCALE] },
        dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      });
      const [job] = await db
        .select({ id: schema.jobs.id })
        .from(schema.jobs)
        .where(
          and(
            eq(schema.jobs.projectId, projectId),
            sql`${schema.jobs.inputPayload}->'metadata'->>'title' = ${title}`,
          ),
        );
      expect(job).toBeDefined();
      const readJobStrings = () =>
        db
          .select({
            key: schema.projectTranslationKeys.key,
            branch: schema.projectTranslationKeys.branchName,
          })
          .from(schema.translationJobKeys)
          .innerJoin(
            schema.projectTranslationKeys,
            eq(schema.projectTranslationKeys.id, schema.translationJobKeys.translationKeyId),
          )
          .where(eq(schema.translationJobKeys.jobId, job!.id))
          .orderBy(schema.projectTranslationKeys.key);
      expect(await readJobStrings()).toEqual([
        { key: "pay", branch: BRANCH },
        { key: "title", branch: BRANCH },
      ]);

      const dialog = await openMergeDialog(page, await openBranchesPage(page, project), BRANCH, {
        added: 0,
        changed: 1,
        conflicted: 0,
      });
      await confirmMerge(page, dialog, BRANCH, mergeUseBase);

      expect(await readStrings(projectId, "main")).toEqual({ ...BASE, pay: edited });
      await expectMerged(projectId, BRANCH);
      expect(await readJobStrings()).toEqual([
        { key: "pay", branch: "main" },
        { key: "title", branch: "main" },
      ]);

      await openJobPage(page, project, job!.id);
      await openTaskContentEditor(page, project, job!.id);
      for (const sourceText of [BASE.title.sourceText, BASE.pay.sourceText]) {
        await editorRow(page, sourceText).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
      }
      expect(await page.locator("[data-segment-row]").count()).toBe(2);

      const pay = (await readStringRows(projectId, "main")).find(({ key }) => key === "pay")!;
      expect(await readRevisions(pay.id)).toContainEqual({
        actorUserId: project.userId,
        text: edited.text,
        status: edited.status,
      });
      await openContentEditor(page, project, SOURCE_FILE_NAME);
      await openRow(editorRow(page, edited.sourceText));
      await openPanel(page, "activity");
      await page
        .locator('li[data-activity-kind="edit"]')
        .filter({ hasText: edited.text })
        .first()
        .waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.merge.status
  it(
    "does not overwrite a translation locked on the parent",
    async () => {
      const { page, project, projectId } = await provisionBranch("Branch lock E2E");
      const pay = { sourceText: BASE.pay.sourceText, text: "Régler", status: "draft" };
      const help = { sourceText: BASE.help.sourceText, text: "Un coup de main ?", status: "draft" };
      const rows = await readStringRows(projectId, "main");
      await lockString(project, rows.find(({ key }) => key === "pay")!.id);
      await translateInEditor(page, project, BRANCH, [pay, help]);

      const dialog = await openMergeDialog(page, await openBranchesPage(page, project), BRANCH, {
        added: 0,
        changed: 2,
        conflicted: 0,
      });
      // The branch wins conflicts, and still not over a lock.
      await confirmMerge(page, dialog, BRANCH, mergeUseBranch);

      expect(await readStrings(projectId, "main")).toEqual({ ...BASE, help });
      await expectMerged(projectId, BRANCH);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.merge.status
  it.each([
    { setting: "needs_review", status: "needs_review" },
    { setting: "stay_approved", status: "approved" },
  ] as const)(
    "leaves an approved translation $status after a source change, with the setting $setting",
    async ({ setting, status }) => {
      const { page, project, projectId } = await provisionBranch("Branch source E2E", setting);
      const reworded = { ...BASE, title: { ...BASE.title, sourceText: "Your cart" } };
      await uploadSource(page, project, BRANCH, reworded);
      expect(await readStrings(projectId, "main")).toEqual(BASE);

      const dialog = await openMergeDialog(page, await openBranchesPage(page, project), BRANCH, {
        added: 0,
        changed: 1,
        conflicted: 0,
      });
      await confirmMerge(page, dialog, BRANCH, mergeUseBase);

      expect(await readStrings(projectId, "main")).toEqual({
        ...reworded,
        title: { ...reworded.title, status },
      });
      await expectMerged(projectId, BRANCH);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.merge.child
  it(
    "merges a child into its own parent, and the parent only after it",
    async () => {
      const { page, project, projectId } = await provisionBranch("Branch child E2E");
      const child = "hotfix-payment";
      await createBranch(page, project, child, { copyFrom: BRANCH });
      const reworded = { ...WITHOUT_HELP.pay, sourceText: "Pay today" };
      await uploadSource(page, project, child, { ...WITHOUT_HELP, pay: reworded });

      let dialog = await openMergeDialog(page, await openBranchesPage(page, project), BRANCH, {
        added: 0,
        changed: 0,
        conflicted: 0,
      });
      await submitMerge(page, dialog, mergeUseBase);
      // go-svc's own words, which the page shows as they come.
      await expectFailure(page, "Merge or delete child branches first.");
      expect(await readBranchStatus(projectId, BRANCH)).toBe("active");
      expect(await readStrings(projectId, BRANCH)).toEqual(BASE);

      const counts = { added: 0, changed: 1, conflicted: 0, removed: 1 };
      const merged = { ...BASE, pay: reworded };
      dialog = await openMergeDialog(page, await openBranchesPage(page, project), child, counts);
      await hideRemovedSwitch(dialog).click();
      await confirmMerge(page, dialog, child, mergeUseBase);
      await expectMerged(projectId, child);
      expect(await readStrings(projectId, BRANCH)).toEqual(merged);
      expect(await readHiddenKeys(projectId, BRANCH)).toEqual(["help"]);
      // Not into main.
      expect(await readStrings(projectId, "main")).toEqual(BASE);
      expect(await readHiddenKeys(projectId, "main")).toEqual([]);

      // The child is merged, so its parent can merge, with what the child changed and removed.
      dialog = await openMergeDialog(page, await openBranchesPage(page, project), BRANCH, counts);
      await hideRemovedSwitch(dialog).click();
      await confirmMerge(page, dialog, BRANCH, mergeUseBase);
      await expectMerged(projectId, BRANCH);
      expect(await readStrings(projectId, "main")).toEqual(merged);
      expect(await readHiddenKeys(projectId, "main")).toEqual(["help"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.merge.child
  it(
    "merges into a protected parent, and only once",
    async () => {
      const { page, identity, project, projectId } = await provisionBranch("Branch protect E2E");
      const reworded = { ...BASE, pay: { ...BASE.pay, sourceText: "Pay today" } };
      await uploadSource(page, project, BRANCH, reworded);

      const branchesPage = await openBranchesPage(page, project);
      await setBranchProtected(branchesPage, "main", true);
      const dialog = await openMergeDialog(page, branchesPage, BRANCH, {
        added: 0,
        changed: 1,
        conflicted: 0,
      });
      await confirmMerge(page, dialog, BRANCH, mergeUseBase);
      expect(await readStrings(projectId, "main")).toEqual(reworded);
      await expectMerged(projectId, BRANCH);

      // The page offers no second merge, and go-svc refuses one.
      await vi.waitFor(async () => {
        expect(await mergeButton(branchesPage, BRANCH).count()).toBe(0);
      });
      const authorization = await openMembersPage(page, identity);
      const again = await orgRequest(
        authorization,
        project.organizationSlug,
        "POST",
        `/projects/${projectId}/branches/${BRANCH}/merge`,
        { strategy: "use_branch" },
      );
      expect(again).toMatchObject({ status: 409, body: { error: "cannot_merge_merged_branch" } });
      expect(await readStrings(projectId, "main")).toEqual(reworded);
    },
    TEST_TIMEOUT_MS,
  );
});
