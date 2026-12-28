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
import { describe, expect, it } from "vite-plus/test";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceIdentity,
  useE2eBrowser,
} from "../fixtures/browser";
import { seedTranslations, signInMember } from "../helpers/content-editor-fixture";
import { expectFailure } from "../helpers/failure-notice";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  createBranch,
  createBranchButton,
  fillBranchForm,
  openBranchesPage,
  readBranchContent,
  readBranches,
  readStringRows,
  readStrings,
  SOURCE_FILE_NAME,
  type Strings,
  waitForSourceImport,
} from "../helpers/project-branches";
import {
  createApiKey,
  publicApiJson,
  publicApiRequest,
  uploadSourceFile,
} from "../helpers/public-api";

/** Up to four uploads, each with a background import. */
const TEST_TIMEOUT_MS = 420_000;
const TARGET_LOCALE = "fr-FR";
/** A slash is part of the name, and is sent as %2F in the address. */
const BRANCH = "release/2026-12";

/** What `main` holds when the branch is made. */
const BASE = {
  title: { sourceText: "Your basket", text: "Votre panier", status: "approved" },
  pay: { sourceText: "Pay now", text: "Payer", status: "needs_review" },
  open: { sourceText: "Open the cart", text: "Ouvrir le panier", status: "needs_review" },
  help: { sourceText: "Need a hand?", text: "Besoin d'aide ?", status: "needs_review" },
  total: { sourceText: "Grand total", text: "Total général", status: "needs_review" },
} as const satisfies Strings;

/** After the branch point, `main` translates `pay` and `help` again and rewords `total`. */
const MAIN_CHANGED = {
  ...BASE,
  pay: { ...BASE.pay, text: "Payer maintenant", status: "draft" },
  help: { ...BASE.help, text: "Une question ?", status: "draft" },
  total: { ...BASE.total, sourceText: "Order total" },
} as const satisfies Strings;

/** The branch does the same to `pay` and `total` in its own way, and changes `open`, adds `promo`. */
const BRANCH_CHANGED = {
  ...BASE,
  pay: { ...BASE.pay, text: "Régler la commande", status: "draft" },
  open: { ...BASE.open, text: "Voir mon panier", status: "draft" },
  total: { ...BASE.total, sourceText: "Amount due" },
  promo: { sourceText: "Add a code", text: null, status: null },
} as const satisfies Strings;

/** What a merge leaves on `main` whatever the strategy: each side's own changes. */
const MERGED_WITHOUT_CONFLICTS = {
  title: BASE.title,
  open: BRANCH_CHANGED.open,
  help: MAIN_CHANGED.help,
  promo: BRANCH_CHANGED.promo,
} as const satisfies Strings;

const EMPTY_BRANCH = { files: [], strings: [] };

type ApiBranch = {
  id: string;
  name: string;
  baseBranchId: string | null;
  isDefault: boolean;
  status: string;
  mergedAt: string | null;
  mergedIntoBranchId: string | null;
  fileCount: number;
  keyCount: number;
};
type ApiTranslation = { locale: string; text: string; status: string };
type ApiMergeChange = {
  kind: string;
  sourcePath: string | null;
  key: string;
  sourceText: string;
  targetSourceText: string | null;
  sourceChanged: boolean;
  sourceConflicted: boolean;
  translations: ApiTranslation[];
  conflictedTranslations: ApiTranslation[];
};

const jsonBody = (method: "POST" | "PUT", body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

function branchPath(projectId: string, branchName: string, action = "") {
  return `/v1/projects/${projectId}/branches/${encodeURIComponent(branchName)}${action}`;
}

async function getBranch(secret: string, projectId: string, branchName: string) {
  const { branch } = await publicApiJson<{ branch: ApiBranch }>(
    secret,
    branchPath(projectId, branchName),
  );
  return branch;
}

/** The changes a merge into the parent would make, by key. */
async function previewMerge(secret: string, projectId: string, branchName: string) {
  const { changes } = await publicApiJson<{ changes: ApiMergeChange[] }>(
    secret,
    branchPath(projectId, branchName, "/merge-preview"),
  );
  const byKey = Object.fromEntries(changes.map(({ key, ...change }) => [key, change]));
  expect(Object.keys(byKey)).toHaveLength(changes.length);
  return byKey;
}

/** Merges a branch and returns the branch it was merged into. */
async function mergeBranch(secret: string, projectId: string, branchName: string, body: object) {
  const { branch } = await publicApiJson<{ branch: ApiBranch }>(
    secret,
    branchPath(projectId, branchName, "/merge"),
    200,
    jsonBody("POST", body),
  );
  return branch;
}

/** Calls public-api with a request it must refuse, and checks the status and error code. */
async function expectRefused(
  secret: string,
  path: string,
  refusal: { status: number; error: string },
  init?: RequestInit,
) {
  const response = await publicApiRequest(secret, path, init);
  const { error } = (await response.json()) as { error: string };
  expect({ status: response.status, error }, `${init?.method ?? "GET"} ${path}`).toEqual(refusal);
}

/** Uploads the source file with these strings to a branch, and waits for its import. */
async function uploadStrings(
  secret: string,
  projectId: string,
  branchName: string,
  strings: Strings,
) {
  const sourceTexts = Object.fromEntries(
    Object.entries(strings).map(([key, { sourceText }]) => [key, sourceText]),
  );
  await uploadSourceFile(
    secret,
    projectId,
    SOURCE_FILE_NAME,
    `${JSON.stringify(sourceTexts, null, 2)}\n`,
    SOURCE_FILE_NAME,
    branchName,
  );
  await waitForSourceImport(projectId, branchName, strings);
}

/** Saves these strings' French translations on a branch. */
async function translateStrings(
  secret: string,
  projectId: string,
  branchName: string,
  strings: Strings,
) {
  const rows = await readStringRows(projectId, branchName);
  for (const [key, { text, status }] of Object.entries(strings)) {
    const { id } = rows.find((row) => row.key === key)!;
    await publicApiJson(
      secret,
      `/v1/projects/${projectId}/strings/${id}/translations/${TARGET_LOCALE}`,
      200,
      jsonBody("PUT", { text, status }),
    );
  }
}

/**
 * Signs in as a new admin with an API key and a project whose `main` holds the base strings, and
 * makes a branch of it on the Branches page: the public API cannot create one.
 */
async function provisionBranch() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Branch public API E2E");
  const { projectId } = project;
  const { secret } = await createApiKey(page, identity);
  await uploadStrings(secret, projectId, "main", BASE);
  await seedTranslations(project, TARGET_LOCALE, BASE);
  await createBranch(page, project, BRANCH);
  expect(await readStrings(projectId, BRANCH)).toEqual(BASE);
  return { page, identity, project, projectId, secret };
}

/** Changes `main` and the branch after the branch point, each in its own way. */
async function changeBothSides(secret: string, projectId: string) {
  await uploadStrings(secret, projectId, BRANCH, BRANCH_CHANGED);
  const { pay, open } = BRANCH_CHANGED;
  await translateStrings(secret, projectId, BRANCH, { pay, open });
  await uploadStrings(secret, projectId, "main", MAIN_CHANGED);
  await translateStrings(secret, projectId, "main", {
    pay: MAIN_CHANGED.pay,
    help: MAIN_CHANGED.help,
  });
  expect(await readStrings(projectId, BRANCH)).toEqual(BRANCH_CHANGED);
  expect(await readStrings(projectId, "main")).toEqual(MAIN_CHANGED);
}

/** Every row on both branches with its versions, which go up with any write. */
async function readBothBranches(projectId: string) {
  return {
    branches: await readBranches(projectId),
    main: await readStringRows(projectId, "main"),
    branch: await readStringRows(projectId, BRANCH),
  };
}

describe("merging a version branch through the public API", () => {
  useE2eBrowser();

  // @journey branch.merge.script
  it.each([
    {
      strategy: "use_branch",
      kept: "the branch",
      conflicts: { pay: BRANCH_CHANGED.pay, total: BRANCH_CHANGED.total },
    },
    {
      strategy: "use_base",
      kept: "the parent",
      conflicts: { pay: MAIN_CHANGED.pay, total: MAIN_CHANGED.total },
    },
  ])(
    "previews a merge without writing, and keeps the text of $kept with $strategy",
    async ({ strategy, conflicts }) => {
      const { projectId, secret } = await provisionBranch();
      await changeBothSides(secret, projectId);

      const { branches } = await publicApiJson<{ branches: ApiBranch[] }>(
        secret,
        `/v1/projects/${projectId}/branches`,
      );
      // The default branch comes first.
      expect(branches.map(({ name }) => name)).toEqual(["main", BRANCH]);
      const [main, branch] = branches;
      expect(main).toMatchObject({ isDefault: true, status: "active", fileCount: 1, keyCount: 5 });
      expect(branch).toMatchObject({
        isDefault: false,
        status: "active",
        baseBranchId: main!.id,
        mergedAt: null,
        fileCount: 1,
        keyCount: 6,
      });
      expect(await getBranch(secret, projectId, BRANCH)).toEqual(branch);

      const before = await readBothBranches(projectId);
      const french = ({ text, status }: { text: string; status: string }) => [
        { locale: TARGET_LOCALE, text, status },
      ];
      // `help` is main's own change, so it is not in the preview.
      expect(await previewMerge(secret, projectId, BRANCH)).toEqual({
        promo: {
          kind: "added",
          sourcePath: SOURCE_FILE_NAME,
          sourceText: BRANCH_CHANGED.promo.sourceText,
          targetSourceText: null,
          sourceChanged: true,
          sourceConflicted: false,
          translations: [],
          conflictedTranslations: [],
        },
        open: {
          kind: "changed",
          sourcePath: SOURCE_FILE_NAME,
          sourceText: BASE.open.sourceText,
          targetSourceText: BASE.open.sourceText,
          sourceChanged: false,
          sourceConflicted: false,
          translations: french(BRANCH_CHANGED.open),
          conflictedTranslations: [],
        },
        pay: {
          kind: "conflicted",
          sourcePath: SOURCE_FILE_NAME,
          sourceText: BASE.pay.sourceText,
          targetSourceText: BASE.pay.sourceText,
          sourceChanged: false,
          sourceConflicted: false,
          translations: [],
          conflictedTranslations: french(BRANCH_CHANGED.pay),
        },
        total: {
          kind: "conflicted",
          sourcePath: SOURCE_FILE_NAME,
          sourceText: BRANCH_CHANGED.total.sourceText,
          targetSourceText: MAIN_CHANGED.total.sourceText,
          sourceChanged: false,
          sourceConflicted: true,
          translations: [],
          conflictedTranslations: [],
        },
      });
      expect(await readBothBranches(projectId)).toEqual(before);

      expect(await mergeBranch(secret, projectId, BRANCH, { strategy })).toMatchObject({
        id: main!.id,
        name: "main",
        status: "active",
        keyCount: 6,
      });
      expect(await readStrings(projectId, "main")).toEqual({
        ...MERGED_WITHOUT_CONFLICTS,
        ...conflicts,
      });
      // The branch stays in the list as merged. Its files and strings are gone.
      expect(await readBranchContent(projectId, BRANCH)).toEqual(EMPTY_BRANCH);
      const merged = await getBranch(secret, projectId, BRANCH);
      expect(merged).toMatchObject({
        id: branch!.id,
        status: "merged",
        mergedIntoBranchId: main!.id,
        fileCount: 0,
        keyCount: 0,
      });
      expect(merged.mergedAt).not.toBeNull();
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.merge.script
  it(
    "keeps the merged branch's files and strings when asked to, and its name with them",
    async () => {
      const { page, project, projectId, secret } = await provisionBranch();
      await translateStrings(secret, projectId, BRANCH, { open: BRANCH_CHANGED.open });
      const kept = await readBranchContent(projectId, BRANCH);
      expect(kept.files).toHaveLength(1);

      const merge = { strategy: "use_base", deleteAfter: false };
      expect(await mergeBranch(secret, projectId, BRANCH, merge)).toMatchObject({ name: "main" });

      expect(await readStrings(projectId, "main")).toEqual({ ...BASE, open: BRANCH_CHANGED.open });
      expect(await readBranchContent(projectId, BRANCH)).toEqual(kept);
      expect(await getBranch(secret, projectId, BRANCH)).toMatchObject({
        status: "merged",
        fileCount: 1,
        keyCount: 5,
      });

      // HL-1913: a new branch of that name would take over what the merged one kept.
      const branches = await readBranches(projectId);
      const branchesPage = await openBranchesPage(page, project);
      const dialog = await fillBranchForm(page, branchesPage, { name: BRANCH });
      await createBranchButton(dialog).click();
      // go-svc's own words, which the page shows as they come.
      await expectFailure(page, "A branch with this name already exists.");
      expect(await readBranches(projectId)).toEqual(branches);
      expect(await readBranchContent(projectId, BRANCH)).toEqual(kept);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.merge.script.refused
  it(
    "refuses a branch that has an active child, and one that is already merged",
    async () => {
      const { page, project, projectId, secret } = await provisionBranch();
      const child = "hotfix/payment";
      await createBranch(page, project, child, { copyFrom: BRANCH });
      await translateStrings(secret, projectId, child, { pay: BRANCH_CHANGED.pay });
      const merge = jsonBody("POST", { strategy: "use_branch" });
      const withPay = { ...BASE, pay: BRANCH_CHANGED.pay };

      const before = await readBothBranches(projectId);
      await expectRefused(
        secret,
        branchPath(projectId, BRANCH, "/merge"),
        { status: 409, error: "has_child_branches" },
        merge,
      );
      expect(await readBothBranches(projectId)).toEqual(before);

      // The child merges into the branch it was made from, not into main.
      const parent = await mergeBranch(secret, projectId, child, { strategy: "use_branch" });
      expect(parent.name).toBe(BRANCH);
      expect(await readStrings(projectId, BRANCH)).toEqual(withPay);
      expect(await readStrings(projectId, "main")).toEqual(BASE);

      const main = await mergeBranch(secret, projectId, BRANCH, { strategy: "use_branch" });
      expect(main.name).toBe("main");
      expect(await readStrings(projectId, "main")).toEqual(withPay);

      const after = await readBothBranches(projectId);
      const alreadyMerged = { status: 409, error: "cannot_merge_merged_branch" };
      await expectRefused(secret, branchPath(projectId, BRANCH, "/merge-preview"), alreadyMerged);
      await expectRefused(secret, branchPath(projectId, BRANCH, "/merge"), alreadyMerged, merge);
      expect(await readBothBranches(projectId)).toEqual(after);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey branch.merge.script.refused
  it(
    "lets a read-only key and a translator's key preview and not merge, and hides the project from others",
    async () => {
      const { page, identity, projectId, secret } = await provisionBranch();
      await translateStrings(secret, projectId, BRANCH, { open: BRANCH_CHANGED.open });
      // In the public API, `files:read` gives `projects:read` and no permission to write.
      const { secret: readOnly } = await createApiKey(page, identity, ["files:read"]);
      const { identity: translator } = await signInMember(page, identity, "translator");
      // It has every scope a translator can give a key.
      const { secret: translatorKey } = await createApiKey(page, translator);
      const stranger = await provisionWorkspaceIdentity();
      await page.context().clearCookies();
      await loginAsIdentity(page, stranger);
      const { secret: strangerKey } = await createApiKey(page, stranger);

      const merge = jsonBody("POST", { strategy: "use_branch" });
      const before = await readBothBranches(projectId);
      for (const key of [readOnly, translatorKey]) {
        expect(await previewMerge(key, projectId, BRANCH)).toMatchObject({
          open: { kind: "changed" },
        });
        await expectRefused(
          key,
          branchPath(projectId, BRANCH, "/merge"),
          { status: 403, error: "forbidden" },
          merge,
        );
      }

      const notFound = { status: 404, error: "project_not_found" };
      for (const path of [
        `/v1/projects/${projectId}/branches`,
        branchPath(projectId, BRANCH),
        branchPath(projectId, BRANCH, "/merge-preview"),
      ]) {
        await expectRefused(strangerKey, path, notFound);
      }
      await expectRefused(strangerKey, branchPath(projectId, BRANCH, "/merge"), notFound, merge);
      expect(await readBothBranches(projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );
});
