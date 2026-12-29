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
import type { Locator, Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { formDialogMessages } from "@/components/ui/form-dialog.messages";
import { branchesPageMessages as messages } from "@/packages/projects/managing-branches/branches-page.messages";
import { importFiltersDialogMessages as importMessages } from "@/packages/files/changing-files/import-filters-dialog.messages";
import { placeholderFormatDialogMessages as formatMessages } from "@/packages/files/changing-files/placeholder-format-dialog.messages";
import { segmentationDialogMessages as segmentationMessages } from "@/packages/files/changing-files/segmentation-dialog.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  SAVED,
  saveDraft,
  seedSourceFile,
  signInMember,
  type SeededString,
} from "../helpers/content-editor-fixture";
import {
  openFileSetting,
  readFileSettings,
  saveSettingButton,
  chooseSplit,
} from "../helpers/file-settings";
import { callGoSvc, captureGoSvcAuth, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  branchRow,
  confirmMerge,
  createBranch,
  createBranchButton,
  newBranchButton,
  openBranchMenu,
  deleteBranch,
  deleteItem,
  fillBranchForm,
  mergeButton,
  openBranchesPage,
  openMergeDialog,
  openDeleteDialog,
  readBranchContent,
  readBranches,
  setBranchProtected,
  submitBranch,
} from "../helpers/project-branches";
import {
  pickUploadFileInBrowser,
  uploadButton,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import { expectFailure } from "../helpers/failure-notice";

const TEST_TIMEOUT_MS = 240_000;
/** Two uploads, each with a background import, and three settings dialogs. */
const PROTECTION_TIMEOUT_MS = 420_000;
const UI_TIMEOUT_MS = 30_000;
const SOURCE_PATH = "checkout.json";

/** In an order that sorting by key would change. */
const STRINGS = [
  { key: "title", sourceText: "Your basket", text: "Votre panier", status: "needs_review" },
  { key: "pay", sourceText: "Pay now", text: "Payer", status: "draft" },
  { key: "help", sourceText: "Need a hand?" },
] as const satisfies readonly SeededString[];

async function signInWithProject() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Branch manage E2E");
  return { page, identity, project };
}

/** Saves a draft of one string in the editor, on one branch, and waits until it is stored. */
async function translateOnBranch(
  page: Page,
  project: NativeProjectFixture,
  branchName: string,
  sourceText: string,
  text: string,
) {
  await openContentEditor(page, project, SOURCE_PATH, branchName);
  await saveDraft(page, editorRow(page, sourceText), text);
  await vi.waitFor(async () => {
    const { strings } = await readBranchContent(project.projectId, branchName);
    expect(strings).toContainEqual(expect.objectContaining({ sourceText, text, status: "draft" }));
  }, SAVED);
}

/**
 * Does something on the page that the server must refuse, and checks the answer to the request it
 * sends and that the page shows the server's reason.
 */
async function expectRefused(
  page: Page,
  request: { method: string; path: string },
  refusal: { status: number; error: string },
  action: () => Promise<unknown>,
) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.request().method() === request.method &&
        new URL(candidate.url()).pathname.endsWith(request.path),
      { timeout: UI_TIMEOUT_MS },
    ),
    action(),
  ]);
  const body = (await response.json()) as { error: string; message: string };
  expect({ status: response.status(), error: body.error }).toEqual(refusal);
  await expectFailure(page, body.message);
}

/** The page doesn't offer to delete the branch, and the server refuses it. */
async function expectDeleteRefused(
  page: Page,
  project: NativeProjectFixture,
  branchName: string,
  error: string,
) {
  const { branchesPage, call } = await openBranchesPageWithApi(page, project);
  const before = await readBranches(project.projectId);
  const menu = await openBranchMenu(branchesPage, branchName);
  expect(await deleteItem(menu).getAttribute("aria-disabled")).toBe("true");
  await menu.press("Escape");
  expect(await call("DELETE", [branchName])).toEqual({ status: 409, error });
  expect(await readBranches(project.projectId)).toEqual(before);
  return branchesPage;
}

type BranchNode = { name: string; children: BranchTree };
type BranchTree = BranchNode[];

/** The first branch of the list with the ones shown under it, or null while it loads. */
async function readBranchTree(tree: Locator): Promise<BranchNode | null> {
  if ((await tree.count()) === 0) return null;
  return tree.evaluate((root) => {
    const read = (item: Element): BranchNode => ({
      // Only the name, without a badge such as Default beside it.
      name: item.querySelector("[data-slot=tree-list-name] > *")?.textContent?.trim() ?? "",
      children: [...item.querySelectorAll("[data-slot=tree-list-item]")]
        .filter((other) => other.parentElement?.closest("[data-slot=tree-list-item]") === item)
        .map(read),
    });
    return root.firstElementChild ? read(root.firstElementChild) : null;
  });
}

/** Opens the Branches page and returns a function that calls its routes as the signed-in person. */
async function openBranchesPageWithApi(page: Page, project: NativeProjectFixture) {
  const auth = await captureGoSvcAuth(page, /\/branches$/, () => openBranchesPage(page, project));
  const call = async (
    method: "POST" | "PATCH" | "DELETE",
    segments: string[],
    requestBody?: unknown,
  ) => {
    const { status, text } = await callGoSvc(
      auth,
      method,
      goSvcOrgUrl(
        auth,
        project.organizationSlug,
        "projects",
        project.projectId,
        "branches",
        ...segments,
      ),
      requestBody,
    );
    return { status, error: text ? (JSON.parse(text) as { error?: string }).error : undefined };
  };
  return { branchesPage: await openBranchesPage(page, project), call };
}

describe("creating version branches", () => {
  useE2eBrowser();

  // @journey branch.create
  it(
    "copies the strings, translations and reviews of main, and then changes on its own",
    async () => {
      const { page, project } = await signInWithProject();
      const { projectId } = project;
      await seedSourceFile(project, SOURCE_PATH, STRINGS);
      await openContentEditor(page, project, SOURCE_PATH);
      await approveTranslation(editorRow(page, "Your basket"));
      await vi.waitFor(async () => {
        expect((await readBranchContent(projectId, "main")).strings).toContainEqual(
          expect.objectContaining({
            key: "title",
            status: "approved",
            reviewedByUserId: project.userId,
          }),
        );
      }, SAVED);
      const main = await readBranchContent(projectId, "main");
      expect(main.files).toHaveLength(1);
      expect(main.strings.map(({ key }) => key)).toEqual(["title", "pay", "help"]);

      // A slash is part of the name, and of the address of each of the branch's requests.
      const branchName = "feature/checkout";
      const branchesPage = await createBranch(page, project, branchName);
      const row = branchRow(branchesPage, branchName);
      for (const fact of [
        uiText(messages.fileCount, { count: 1 }),
        uiText(messages.stringCount, { count: 3 }),
      ]) {
        await row
          .getByText(fact, { exact: true })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
      expect((await readBranches(projectId))[branchName]).toEqual({
        title: null,
        parent: "main",
        isDefault: false,
        isProtected: false,
        status: "active",
      });
      expect(await readBranchContent(projectId, branchName)).toEqual(main);

      await translateOnBranch(page, project, branchName, "Pay now", "Régler la commande");
      expect(await readBranchContent(projectId, "main")).toEqual(main);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.create.from
  it(
    "copies the branch chosen under Copy from, and starts with main the next time",
    async () => {
      const { page, project } = await signInWithProject();
      const { projectId } = project;
      await seedSourceFile(project, SOURCE_PATH, STRINGS);
      const main = await readBranchContent(projectId, "main");
      const release = { name: "release", title: "Spring sale" };
      const created = await createBranch(page, project, release.name, { title: release.title });
      await branchRow(created, release.name)
        .getByText(release.title, { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect((await readBranches(projectId)).release).toMatchObject({ title: release.title });
      await translateOnBranch(page, project, release.name, "Pay now", "Régler la commande");
      const releaseContent = await readBranchContent(projectId, release.name);
      expect(releaseContent).not.toEqual(main);

      // The form lists a branch by its title.
      const branchesPage = await createBranch(page, project, "hotfix", { copyFrom: release.title });
      expect((await readBranches(projectId)).hotfix).toMatchObject({ parent: release.name });
      expect(await readBranchContent(projectId, "hotfix")).toEqual(releaseContent);

      // Without a reload.
      await deleteBranch(page, branchesPage, "hotfix");
      await submitBranch(page, branchesPage, { name: "patch" });
      expect((await readBranches(projectId)).patch).toMatchObject({ parent: "main" });
      expect(await readBranchContent(projectId, "patch")).toEqual(main);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.tree
  it(
    "shows each branch under the one it was copied from, also in a search and once it is merged",
    async () => {
      const { page, project } = await signInWithProject();
      await createBranch(page, project, "release");
      await createBranch(page, project, "hotfix", { copyFrom: "release" });
      const branchesPage = await createBranch(page, project, "docs");
      const tree = branchesPage.getByRole("list", {
        name: uiText(messages.tableLabel),
        exact: true,
      });
      const expectTree = (expected: BranchTree) =>
        expect
          .poll(() => readBranchTree(tree), { timeout: UI_TIMEOUT_MS })
          .toEqual({ name: "main", children: expected });

      await vi.waitFor(async () => {
        const main = await readBranchTree(tree);
        expect(main?.name).toBe("main");
        expect(main?.children.toSorted((a, b) => a.name.localeCompare(b.name))).toEqual([
          { name: "docs", children: [] },
          { name: "release", children: [{ name: "hotfix", children: [] }] },
        ]);
      }, SAVED);
      await branchRow(branchesPage, "release")
        .getByText(uiText(messages.openBranches, { count: 1 }), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // The ones above a match stay, so people see where it came from.
      const search = branchesPage.getByRole("searchbox", { name: uiText(messages.searchLabel) });
      await search.fill("hotfix");
      const hotfixOnly = [{ name: "release", children: [{ name: "hotfix", children: [] }] }];
      await expectTree(hotfixOnly);
      await search.fill("");

      // Merged branches go last, still under the one they came from.
      const dialog = await openMergeDialog(page, branchesPage, "hotfix", {
        added: 0,
        changed: 0,
        conflicted: 0,
      });
      await confirmMerge(page, dialog, "hotfix", "use_base");
      const docsDialog = await openMergeDialog(page, branchesPage, "docs", {
        added: 0,
        changed: 0,
        conflicted: 0,
      });
      await confirmMerge(page, docsDialog, "docs", "use_base");
      await expectTree([...hotfixOnly, { name: "docs", children: [] }]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.create.refused
  it(
    "refuses an invalid name and one that is taken",
    async () => {
      const { page, project } = await signInWithProject();
      const { projectId } = project;
      await createBranch(page, project, "release");
      const before = await readBranches(projectId);
      expect(Object.keys(before).sort()).toEqual(["main", "release"]);

      const { branchesPage, call } = await openBranchesPageWithApi(page, project);
      for (const { name, status, error, reason } of [
        {
          name: "-release",
          status: 400,
          error: "invalid_branch_name",
          reason: messages.nameInvalid,
        },
        {
          name: "feature//cart",
          status: 400,
          error: "invalid_branch_name",
          reason: messages.nameInvalid,
        },
        { name: "release", status: 409, error: "branch_name_taken", reason: messages.nameTaken },
        { name: "main", status: 409, error: "branch_name_taken", reason: messages.nameTaken },
      ]) {
        const dialog = await fillBranchForm(page, branchesPage, { name });
        await createBranchButton(dialog).click();
        await dialog
          .getByText(uiText(reason), { exact: true })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await page.reload();
        await branchRow(branchesPage, "main").waitFor({
          state: "visible",
          timeout: UI_TIMEOUT_MS,
        });
        expect(await call("POST", [], { name }), name).toEqual({ status, error });
        expect(await readBranches(projectId), name).toEqual(before);
      }
    },
    TEST_TIMEOUT_MS,
  );
});

describe("protecting version branches", () => {
  useE2eBrowser();

  // @journey branch.protect
  it(
    "keeps the files, settings and the branch itself until protection is turned off",
    async () => {
      const { page, project } = await signInWithProject();
      const { projectId } = project;
      const branchName = "release";
      const sourceFile = (strings: Record<string, string>) => ({
        name: SOURCE_PATH,
        mimeType: "application/json",
        content: `${JSON.stringify(strings, null, 2)}\n`,
      });
      const sourceTexts = async (branch: string) =>
        (await readBranchContent(projectId, branch)).strings.map(({ sourceText }) => sourceText);
      await uploadFileInBrowser(page, project, sourceFile({ title: "Your basket" }));
      await vi.waitFor(async () => {
        expect(await sourceTexts("main")).toEqual(["Your basket"]);
      }, BACKGROUND_WORK);

      let branchesPage = await createBranch(page, project, branchName);
      await setBranchProtected(branchesPage, branchName, true);
      expect((await readBranches(projectId))[branchName]).toMatchObject({ isProtected: true });
      const main = await readBranchContent(projectId, "main");
      const content = await readBranchContent(projectId, branchName);
      const settings = await readFileSettings(projectId, SOURCE_PATH, branchName);
      const refusal = { status: 409, error: "protected_branch" };

      const newVersion = sourceFile({ title: "Your cart", pay: "Pay now" });
      await pickUploadFileInBrowser(page, project, newVersion, branchName);
      await expectRefused(
        page,
        { method: "POST", path: `/projects/${projectId}/files` },
        refusal,
        () => uploadButton(page).click({ timeout: UI_TIMEOUT_MS }),
      );

      // Each dialog holds a real change, so a save that went through would show in the settings.
      const filters = await openFileSetting(
        page,
        project,
        SOURCE_PATH,
        "importFilters",
        branchName,
      );
      await filters
        .getByRole("textbox", { name: uiText(importMessages.excludeKeyPathsLabel), exact: true })
        .fill("title");
      await expectRefused(page, { method: "PATCH", path: "/files/import-settings" }, refusal, () =>
        saveSettingButton(filters, "importFilters").click(),
      );
      const segmentation = await openFileSetting(
        page,
        project,
        SOURCE_PATH,
        "segmentation",
        branchName,
      );
      await chooseSplit(segmentation, segmentationMessages.templateDefault);
      await expectRefused(page, { method: "PATCH", path: "/files/segmentation" }, refusal, () =>
        saveSettingButton(segmentation, "segmentation").click(),
      );
      const format = await openFileSetting(
        page,
        project,
        SOURCE_PATH,
        "placeholderFormat",
        branchName,
      );
      await format
        .getByRole("combobox", { name: uiText(formatMessages.formatLabel), exact: true })
        .click();
      await page
        .getByRole("option", { name: uiText(formatMessages.formatIcu), exact: true })
        .click();
      await expectRefused(page, { method: "PATCH", path: "/files/message-format" }, refusal, () =>
        saveSettingButton(format, "placeholderFormat").click(),
      );

      branchesPage = await expectDeleteRefused(page, project, branchName, refusal.error);
      expect(await readBranchContent(projectId, branchName)).toEqual(content);
      expect(await readFileSettings(projectId, SOURCE_PATH, branchName)).toEqual(settings);

      await setBranchProtected(branchesPage, branchName, false);
      expect((await readBranches(projectId))[branchName]).toMatchObject({ isProtected: false });
      await uploadFileInBrowser(page, project, newVersion, branchName);
      await vi.waitFor(async () => {
        expect(await sourceTexts(branchName)).toEqual(["Your cart", "Pay now"]);
      }, BACKGROUND_WORK);
      await deleteBranch(page, await openBranchesPage(page, project), branchName);
      expect(Object.keys(await readBranches(projectId))).toEqual(["main"]);
      expect(await readBranchContent(projectId, "main")).toEqual(main);
    },
    PROTECTION_TIMEOUT_MS,
  );
});

describe("deleting version branches", () => {
  useE2eBrowser();

  // @journey branch.delete
  it(
    "asks first, and then deletes the branch with its content and nothing else",
    async () => {
      const { page, project } = await signInWithProject();
      const { projectId } = project;
      await seedSourceFile(project, SOURCE_PATH, STRINGS);
      const main = await readBranchContent(projectId, "main");
      await createBranch(page, project, "release");
      const branchesPage = await createBranch(page, project, "hotfix");
      const before = await readBranches(projectId);

      const dialog = await openDeleteDialog(page, branchesPage, "release");
      await dialog
        .getByRole("button", { name: uiText(formDialogMessages.cancel), exact: true })
        .click();
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await readBranches(projectId)).toEqual(before);
      expect(await readBranchContent(projectId, "release")).toEqual(main);

      await deleteBranch(page, branchesPage, "release");
      const { release: _deleted, ...others } = before;
      expect(await readBranches(projectId)).toEqual(others);
      expect(await readBranchContent(projectId, "release")).toEqual({ files: [], strings: [] });
      expect(await readBranchContent(projectId, "main")).toEqual(main);
      expect(await readBranchContent(projectId, "hotfix")).toEqual(main);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.delete.refused
  it(
    "refuses to delete a branch that others were made from until they are gone",
    async () => {
      const { page, project } = await signInWithProject();
      const { projectId } = project;
      await seedSourceFile(project, SOURCE_PATH, STRINGS);
      await createBranch(page, project, "release");
      await createBranch(page, project, "hotfix", { copyFrom: "release" });
      const content = await readBranchContent(projectId, "release");

      const branchesPage = await expectDeleteRefused(
        page,
        project,
        "release",
        "cannot_delete_with_children",
      );
      expect(await readBranchContent(projectId, "release")).toEqual(content);

      await deleteBranch(page, branchesPage, "hotfix");
      await deleteBranch(page, branchesPage, "release");
      expect(Object.keys(await readBranches(projectId))).toEqual(["main"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.delete.refused
  it(
    "never deletes main",
    async () => {
      const { page, project } = await signInWithProject();
      const { projectId } = project;
      await seedSourceFile(project, SOURCE_PATH, STRINGS);
      const { branchesPage, call } = await openBranchesPageWithApi(page, project);
      const row = branchRow(branchesPage, "main");
      await row.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await row.getByText(uiText(messages.defaultBadge), { exact: true }).count()).toBe(1);
      expect(await mergeButton(branchesPage, "main").count()).toBe(0);
      const menu = await openBranchMenu(branchesPage, "main");
      // This person can manage the branch, and still isn't offered to delete it.
      expect(
        await menu.getByRole("menuitem", { name: uiText(messages.protect), exact: true }).count(),
      ).toBe(1);
      expect(await deleteItem(menu).count()).toBe(0);
      const content = await readBranchContent(projectId, "main");
      const before = await readBranches(projectId);

      expect(await call("DELETE", ["main"])).toEqual({
        status: 409,
        error: "cannot_delete_default",
      });
      expect(await readBranches(projectId)).toEqual(before);
      expect(await readBranchContent(projectId, "main")).toEqual(content);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("who can manage version branches", () => {
  useE2eBrowser();

  // The other tests are signed in as an admin.
  // @journey branch.roles
  it.each(["localization_manager", "developer"] as const)(
    "lets a %s create, protect and delete one",
    async (role) => {
      const { page, identity, project } = await signInWithProject();
      const { projectId } = project;
      await signInMember(page, identity, role);

      const branchesPage = await createBranch(page, project, "release");
      await setBranchProtected(branchesPage, "release", true);
      expect((await readBranches(projectId)).release).toMatchObject({ isProtected: true });
      await setBranchProtected(branchesPage, "release", false);
      await deleteBranch(page, branchesPage, "release");
      expect(Object.keys(await readBranches(projectId))).toEqual(["main"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.roles
  it.each(["reviewer", "translator", "member"] as const)(
    "only shows the branches to a %s, and refuses their requests",
    async (role) => {
      const { page, identity, project } = await signInWithProject();
      const { projectId } = project;
      await seedSourceFile(project, SOURCE_PATH, STRINGS);
      await createBranch(page, project, "release");
      const before = await readBranches(projectId);
      const content = await readBranchContent(projectId, "release");
      await signInMember(page, identity, role);

      const { branchesPage, call } = await openBranchesPageWithApi(page, project);
      await branchRow(branchesPage, "release").waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      expect(await newBranchButton(branchesPage).count()).toBe(0);
      expect(await mergeButton(branchesPage, "release").count()).toBe(0);
      const menu = await openBranchMenu(branchesPage, "release");
      for (const item of [messages.protect, messages.deleteBranch]) {
        expect(await menu.getByRole("menuitem", { name: uiText(item), exact: true }).count()).toBe(
          0,
        );
      }

      const forbidden = { status: 403, error: "forbidden" };
      expect(await call("POST", [], { name: "hotfix" })).toEqual(forbidden);
      expect(await call("PATCH", ["release"], { isProtected: true })).toEqual(forbidden);
      expect(await call("POST", ["release", "sync"], { strategy: "use_base" })).toEqual(forbidden);
      expect(await call("POST", ["release", "merge"], { strategy: "use_base" })).toEqual(forbidden);
      expect(await call("DELETE", ["release"])).toEqual(forbidden);
      expect(await readBranches(projectId)).toEqual(before);
      expect(await readBranchContent(projectId, "release")).toEqual(content);
    },
    TEST_TIMEOUT_MS,
  );
});
