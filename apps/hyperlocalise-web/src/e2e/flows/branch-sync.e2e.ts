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
import { beforeEach, describe, expect, it } from "vite-plus/test";

import { projectBranchesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/branches/_components/project-branches-page-content.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  editorRow,
  lockString,
  openContentEditor,
  seedTranslations,
  signInMember,
} from "../helpers/content-editor-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { callGoSvc, captureGoSvcAuth, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  branchRow,
  confirmMerge,
  createBranch,
  hideRemovedSwitch,
  holdImport,
  openBranchesPage,
  openMergeDialog,
  readHiddenKeys,
  readLastSyncedAt,
  readStringRows,
  readStrings,
  SOURCE_FILE_NAME,
  startSourceUpload,
  type Strings,
  syncBranch,
  syncButton,
  translateInEditor,
  uploadSource,
  waitForSourceImport,
} from "../helpers/project-branches";
import { BACKGROUND_WORK } from "../helpers/public-api";

/** Several uploads, each with a background import, and the editor opened more than once. */
const TEST_TIMEOUT_MS = 420_000;
const PAGE_TIMEOUT_MS = 30_000;
const TARGET_LOCALE = "fr-FR";
const BRANCH = "release";
const NO_CHANGES = { added: 0, changed: 0, conflicted: 0 };

/** What `main` holds when the branch is made. */
const BASE = {
  title: { sourceText: "Your basket", text: "Votre panier", status: "approved" },
  pay: { sourceText: "Pay now", text: "Payer", status: "needs_review" },
  open: { sourceText: "Open the cart", text: "Ouvrir le panier", status: "needs_review" },
  help: { sourceText: "Need a hand?", text: "Besoin d'aide ?", status: "needs_review" },
} as const satisfies Strings;

describe("syncing a version branch from its parent", () => {
  useE2eBrowser();

  let identity: EmulatorIdentity;
  let project: NativeProjectFixture;

  /** A project with these strings on `main` and a branch made from it. */
  beforeEach(async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    identity = await loginAsAdmin(page);
    project = await provisionNativeProjectFixture(identity, "Branch sync E2E");
    await uploadSource(page, project, "main", BASE);
    await seedTranslations(project, TARGET_LOCALE, BASE);
    await createBranch(page, project, BRANCH);
    expect(await readStrings(project.projectId, BRANCH)).toEqual(BASE);
    expect(await readLastSyncedAt(project.projectId, BRANCH)).toBeNull();
  }, TEST_TIMEOUT_MS);

  // @journey branch.sync
  it(
    "brings in the parent's changes, keeps the branch's, and leaves no conflict to merge",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const onMain = {
        ...BASE,
        pay: { sourceText: "Pay for the order", text: "Payer la commande", status: "draft" },
        promo: { sourceText: "Add a code", text: "Ajouter un code", status: "draft" },
      } as const satisfies Strings;
      const open = { ...BASE.open, text: "Voir mon panier", status: "approved" };

      await uploadSource(page, project, "main", onMain);
      await translateInEditor(page, project, "main", [onMain.pay, onMain.promo]);
      await translateInEditor(page, project, BRANCH, [open]);
      expect(await readStrings(projectId, "main")).toEqual(onMain);
      expect(await readStrings(projectId, BRANCH)).toEqual({ ...BASE, open });

      await syncBranch(page, project, BRANCH);

      const synced: Strings = { ...onMain, open };
      expect(await readStrings(projectId, BRANCH)).toEqual(synced);
      expect(await readStrings(projectId, "main")).toEqual(onMain);
      expect(await readLastSyncedAt(projectId, BRANCH)).not.toBeNull();

      // Only `open` is left to merge: what the sync brought in is the same on both sides.
      const branchesPage = await openBranchesPage(page, project);
      const dialog = await openMergeDialog(page, branchesPage, BRANCH, {
        ...NO_CHANGES,
        changed: 1,
      });
      await confirmMerge(page, dialog, BRANCH, projectBranchesPageContentMessages.mergeUseBase);
      expect(await readStrings(projectId, "main")).toEqual(synced);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.clash
  it(
    "keeps the branch's translation when both sides changed it, and writes nothing on a second sync",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const onMain = {
        ...BASE,
        pay: { ...BASE.pay, text: "Payer maintenant", status: "draft" },
        help: { ...BASE.help, text: "Une question ?", status: "draft" },
      } as const satisfies Strings;
      const pay = { ...BASE.pay, text: "Régler la commande", status: "draft" };
      await translateInEditor(page, project, "main", [onMain.pay, onMain.help]);
      await translateInEditor(page, project, BRANCH, [pay]);

      await syncBranch(page, project, BRANCH);
      expect(await readStrings(projectId, BRANCH)).toEqual({ ...onMain, pay });
      expect(await readStrings(projectId, "main")).toEqual(onMain);

      const branchRows = await readStringRows(projectId, BRANCH);
      const mainRows = await readStringRows(projectId, "main");
      const firstSync = await readLastSyncedAt(projectId, BRANCH);
      await syncBranch(page, project, BRANCH);
      expect((await readLastSyncedAt(projectId, BRANCH))!.getTime()).toBeGreaterThan(
        firstSync!.getTime(),
      );
      expect(await readStringRows(projectId, BRANCH)).toEqual(branchRows);
      expect(await readStringRows(projectId, "main")).toEqual(mainRows);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.removed
  it(
    "does not bring back strings the branch deleted or hid, even when the parent rewords them",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const { title, pay, open } = BASE;
      // Deleted first: an upload that deletes also takes the strings hidden before it.
      await uploadSource(page, project, BRANCH, { title, pay, open }, { deleteMissing: true });
      await uploadSource(page, project, BRANCH, { title, pay });
      expect((await readStrings(projectId, BRANCH)).help).toBeUndefined();

      const onMain = {
        ...BASE,
        open: { ...BASE.open, sourceText: "Show the cart" },
        help: { ...BASE.help, sourceText: "Any questions?" },
      };
      await uploadSource(page, project, "main", onMain);
      await syncBranch(page, project, BRANCH);

      const rows = await readStringRows(projectId, BRANCH);
      expect(rows.map(({ key, isHidden }) => ({ key, isHidden }))).toEqual([
        { key: "open", isHidden: true },
        { key: "pay", isHidden: false },
        { key: "title", isHidden: false },
      ]);
      expect(await readStrings(projectId, "main")).toEqual(onMain);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.removed
  it(
    "does not bring back strings after the branch replaced all it had synced",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      await syncBranch(page, project, BRANCH);
      const own = { banner: { sourceText: "Winter sale", text: null, status: null } };
      await uploadSource(page, project, BRANCH, own, { deleteMissing: true });
      expect(await readStrings(projectId, BRANCH)).toEqual(own);

      await syncBranch(page, project, BRANCH);
      expect(await readStrings(projectId, BRANCH)).toEqual(own);
      expect(await readStrings(projectId, "main")).toEqual(BASE);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.removed
  it(
    "leaves out a string the parent removed, and brings it in once the parent restores it",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const promo = { sourceText: "Add a code", text: null, status: null };
      const reworded: Strings = {
        ...BASE,
        pay: { ...BASE.pay, sourceText: "Pay for the order" },
      };
      await uploadSource(page, project, "main", { ...BASE, promo });
      await uploadSource(page, project, "main", reworded);
      expect(await readHiddenKeys(projectId, "main")).toEqual(["promo"]);

      await syncBranch(page, project, BRANCH);
      expect(await readStrings(projectId, BRANCH)).toEqual(reworded);

      const restored: Strings = { ...reworded, promo };
      await uploadSource(page, project, "main", restored);
      await syncBranch(page, project, BRANCH);
      expect(await readStrings(projectId, BRANCH)).toEqual(restored);
      expect(await readHiddenKeys(projectId, BRANCH)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.removed
  it(
    "keeps a string the parent removed on the branch, and does not merge it back",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const { help, ...kept } = BASE;
      const shown = { ...kept, pay: { ...BASE.pay, sourceText: "Pay for the order" } };
      await uploadSource(page, project, "main", shown);
      expect(await readHiddenKeys(projectId, "main")).toEqual(["help"]);

      await syncBranch(page, project, BRANCH);
      expect(await readStrings(projectId, BRANCH)).toEqual({ ...shown, help });
      expect(await readHiddenKeys(projectId, BRANCH)).toEqual([]);

      const branchesPage = await openBranchesPage(page, project);
      const dialog = await openMergeDialog(page, branchesPage, BRANCH, NO_CHANGES);
      await confirmMerge(page, dialog, BRANCH, projectBranchesPageContentMessages.mergeUseBase);
      expect(await readStrings(projectId, "main")).toEqual({ ...shown, help });
      expect(await readHiddenKeys(projectId, "main")).toEqual(["help"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.removed
  it(
    "merges the removals the branch made before and after a sync",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const { help, ...kept } = BASE;
      await uploadSource(page, project, BRANCH, kept);
      const onMain: Strings = {
        ...BASE,
        help: { ...help, sourceText: "Any questions?" },
        promo: { sourceText: "Add a code", text: null, status: null },
      };
      await uploadSource(page, project, "main", onMain);
      await syncBranch(page, project, BRANCH);
      expect(await readStrings(projectId, BRANCH)).toEqual(onMain);
      expect(await readHiddenKeys(projectId, BRANCH)).toEqual(["help"]);

      // Without `promo`, which only the sync brought to the branch.
      const pay = { ...BASE.pay, sourceText: "Pay for the order" };
      await uploadSource(page, project, BRANCH, { ...kept, pay });
      expect(await readHiddenKeys(projectId, BRANCH)).toEqual(["help", "promo"]);

      const branchesPage = await openBranchesPage(page, project);
      const dialog = await openMergeDialog(page, branchesPage, BRANCH, {
        ...NO_CHANGES,
        changed: 1,
        removed: 2,
      });
      await hideRemovedSwitch(dialog).click();
      await confirmMerge(page, dialog, BRANCH, projectBranchesPageContentMessages.mergeUseBase);
      expect(await readStrings(projectId, "main")).toEqual({ ...onMain, pay });
      expect(await readHiddenKeys(projectId, "main")).toEqual(["help", "promo"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync
  it(
    "brings in on the next sync what an import on the parent saved after this one",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const onMain: Strings = {
        ...BASE,
        help: { ...BASE.help, sourceText: "Any questions?" },
        promo: { sourceText: "Add a code", text: null, status: null },
      };
      await holdImport(projectId, "main", "help", {
        upload: () => startSourceUpload(page, project, "main", onMain),
        meanwhile: async () => {
          await syncBranch(page, project, BRANCH);
          expect(await readStrings(projectId, "main")).toEqual(BASE);
          expect(await readStrings(projectId, BRANCH)).toEqual(BASE);
        },
      });
      await waitForSourceImport(projectId, "main", onMain);

      await syncBranch(page, project, BRANCH);
      expect(await readStrings(projectId, BRANCH)).toEqual(onMain);
      expect(await readStrings(projectId, "main")).toEqual(onMain);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.clash
  it(
    "keeps a translation approved when the parent reworded the string and approved it again",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const title = { ...BASE.title, sourceText: "Your cart" };
      const onMain = { ...BASE, title };
      await uploadSource(page, project, "main", onMain);
      // The new source text sent the approved translation back to review.
      expect((await readStrings(projectId, "main")).title!.status).toBe("needs_review");
      await openContentEditor(page, project, SOURCE_FILE_NAME, "main");
      await approveTranslation(editorRow(page, title.sourceText));
      await expect.poll(() => readStrings(projectId, "main"), BACKGROUND_WORK).toEqual(onMain);

      await syncBranch(page, project, BRANCH);
      expect(await readStrings(projectId, BRANCH)).toEqual(onMain);
      const synced = (await readStringRows(projectId, BRANCH)).find(({ key }) => key === "title");
      expect(synced!.sourceOutdated).toBe(false);

      const branchesPage = await openBranchesPage(page, project);
      const dialog = await openMergeDialog(page, branchesPage, BRANCH, NO_CHANGES);
      await confirmMerge(page, dialog, BRANCH, projectBranchesPageContentMessages.mergeUseBase);
      expect(await readStrings(projectId, "main")).toEqual(onMain);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.clash
  it(
    "leaves a locked translation alone, and does not merge its old text over the parent's",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const locked = (await readStringRows(projectId, BRANCH)).find(({ key }) => key === "pay");
      await lockString(project, locked!.id);
      const onMain = { ...BASE, pay: { ...BASE.pay, text: "Payer maintenant", status: "draft" } };
      await translateInEditor(page, project, "main", [onMain.pay]);

      await syncBranch(page, project, BRANCH);
      expect(await readStrings(projectId, BRANCH)).toEqual(BASE);
      expect(await readStrings(projectId, "main")).toEqual(onMain);

      const branchesPage = await openBranchesPage(page, project);
      const dialog = await openMergeDialog(page, branchesPage, BRANCH, NO_CHANGES);
      await confirmMerge(page, dialog, BRANCH, projectBranchesPageContentMessages.mergeUseBase);
      expect(await readStrings(projectId, "main")).toEqual(onMain);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.child
  it(
    "syncs a child branch from its own parent, not from main",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const child = "hotfix";
      await createBranch(page, project, child, { copyFrom: BRANCH });
      const onMain = { ...BASE, help: { ...BASE.help, sourceText: "Any questions?" } };
      const onParent = { ...BASE, pay: { ...BASE.pay, sourceText: "Pay for the order" } };
      await uploadSource(page, project, "main", onMain);
      await uploadSource(page, project, BRANCH, onParent);

      await syncBranch(page, project, child);
      expect(await readStrings(projectId, child)).toEqual(onParent);
      expect(await readStrings(projectId, BRANCH)).toEqual(onParent);
      expect(await readStrings(projectId, "main")).toEqual(onMain);
      expect(await readLastSyncedAt(projectId, child)).not.toBeNull();
      expect(await readLastSyncedAt(projectId, BRANCH)).toBeNull();
    },
    TEST_TIMEOUT_MS,
  );

  /** Opens the Branches page, and returns it with a sync request sent as the signed-in person. */
  async function openBranchesPageWithSync() {
    const page = getE2ePage();
    const auth = await captureGoSvcAuth(page, /\/branches$/, () => openBranchesPage(page, project));
    return {
      branchesPage: await openBranchesPage(page, project),
      requestSync: async (branchName: string) => {
        const url = goSvcOrgUrl(
          auth,
          project.organizationSlug,
          "projects",
          project.projectId,
          "branches",
          branchName,
          "sync",
        );
        return (await callGoSvc(auth, "POST", url, { strategy: "use_base" })).status;
      },
    };
  }

  // @journey branch.sync.refused
  it(
    "offers no sync on main or on a merged branch, and refuses both",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const { branchesPage, requestSync } = await openBranchesPageWithSync();
      await syncButton(branchesPage, BRANCH).waitFor({
        state: "visible",
        timeout: PAGE_TIMEOUT_MS,
      });
      expect(await syncButton(branchesPage, "main").count()).toBe(0);
      expect(await requestSync("main")).toBe(404);

      const dialog = await openMergeDialog(page, branchesPage, BRANCH, NO_CHANGES);
      await confirmMerge(page, dialog, BRANCH, projectBranchesPageContentMessages.mergeUseBase);
      await syncButton(branchesPage, BRANCH).waitFor({
        state: "detached",
        timeout: PAGE_TIMEOUT_MS,
      });
      expect(await requestSync(BRANCH)).toBe(404);
      expect(await readStrings(projectId, BRANCH)).toEqual({});
      expect(await readStrings(projectId, "main")).toEqual(BASE);
      expect(await readLastSyncedAt(projectId, "main")).toBeNull();
      expect(await readLastSyncedAt(projectId, BRANCH)).toBeNull();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.sync.refused
  it(
    "offers a translator no sync, and answers their request with 403",
    async () => {
      const page = getE2ePage();
      const { projectId } = project;
      const onMain = { ...BASE, help: { ...BASE.help, sourceText: "Any questions?" } };
      await uploadSource(page, project, "main", onMain);

      await signInMember(page, identity, "translator");
      const { branchesPage, requestSync } = await openBranchesPageWithSync();
      await branchRow(branchesPage, BRANCH).waitFor({
        state: "visible",
        timeout: PAGE_TIMEOUT_MS,
      });
      expect(await syncButton(branchesPage, BRANCH).count()).toBe(0);
      expect(await requestSync(BRANCH)).toBe(403);

      expect(await readStrings(projectId, BRANCH)).toEqual(BASE);
      expect(await readStrings(projectId, "main")).toEqual(onMain);
      expect(await readLastSyncedAt(projectId, BRANCH)).toBeNull();
    },
    TEST_TIMEOUT_MS,
  );
});
