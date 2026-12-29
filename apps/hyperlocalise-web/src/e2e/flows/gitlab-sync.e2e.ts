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
 * A project's sync with GitLab.com: it brings the source files in and sends approved translations
 * back as one merge request. docker/gitlab-mock-e2e stands in for GitLab, with real Git
 * repositories, so each test reads the files a reviewer would see.
 */
import { desc, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";
import * as XLSX from "xlsx";

import { saveFormMessages } from "@/components/ui/save-form.messages";
import { projectContentSyncPanelMessages as syncMessages } from "@/packages/projects/syncing-content/content-sync-panel.messages";
import { DEFAULT_SYNC_COMMIT_MESSAGE } from "@/lib/agents/content-sync/content-sync-types";
import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  readTranslations,
  SAVED,
  seedTranslations,
} from "../helpers/content-editor-fixture";
import {
  chooseOption,
  newestSyncRun,
  openSyncSettings,
  readStrings,
  readSyncRuns,
  runSync,
  saveSyncSettings,
  setUpSync,
  syncNowInBrowser,
  waitForSync,
} from "../helpers/content-sync-fixture";
import {
  commitToGitLab,
  connectGitLab,
  createGitLabProject,
  forgeGitLabPush,
  gitlabWrites,
  provisionGitLabSync,
  pushToGitLab,
  readGitLabFiles,
  readGitLabProject,
  reviewMergeRequest,
  setGitLabMode,
  syncedPath,
} from "../helpers/gitlab-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { translateFileAndWait } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { changeTranslation } from "../helpers/releases-fixture";
import { uiText } from "../helpers/ui-text";

/** The sync, the AI job and the imports each wait for background work. */
const FLOW_TIMEOUT_MS = 600_000;
/** The page asks for a run's result every five seconds. */
const RUN_SHOWN_TIMEOUT_MS = 30_000;

const FILES = {
  "README.md": "# Storefront\n",
  "locales/en.json": `{
  "signOut": "Sign out",
  "cart": {
    "checkout": "Go to checkout",
    "empty": "Your cart is empty"
  }
}
`,
};
const FRENCH_FILE = "locales/fr.json";

/** What each sync did with the translation files the repository already had, newest first. */
async function readTakenFiles(projectId: string) {
  const runs = schema.projectContentSyncRuns;
  const rows = await db
    .select({ summary: runs.summary })
    .from(runs)
    .where(eq(runs.projectId, projectId))
    .orderBy(desc(runs.startedAt));
  return rows.map(({ summary }) => {
    const { pulled } = (summary ?? {}) as { pulled?: { existingTranslations?: unknown } };
    return pulled?.existingTranslations ?? null;
  });
}

function approved(text: string) {
  return { text, status: "approved" as const };
}

/** A legacy Excel workbook, with the strings in a column named by their language. */
function legacyWorkbook(strings: Record<string, string>) {
  const book = XLSX.utils.book_new();
  const rows = [["Key", "en-US"], ...Object.entries(strings)];
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Strings");
  return { base64: XLSX.write(book, { type: "base64", bookType: "biff8" }) as string };
}

describe("GitLab sync", { timeout: FLOW_TIMEOUT_MS }, () => {
  useE2eBrowser();

  // @journey connect.gitlab
  it("sends only approved text, and a second sync changes nothing", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(identity, "GitLab sync");
    const gitlab = await createGitLabProject(FILES);
    const sourcePath = syncedPath(gitlab, "en.json");

    await connectGitLab(page, identity, gitlab);
    await setUpSync(page, project, { provider: "GitLab", repository: gitlab.projectPath });
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 1, skipped: 0 },
      written: 0,
      pullRequestUrl: null,
    });
    expect(await readStrings(project.projectId)).toEqual({
      signOut: { text: "Sign out", hidden: false },
      "cart.checkout": { text: "Go to checkout", hidden: false },
      "cart.empty": { text: "Your cart is empty", hidden: false },
    });
    // Nothing is approved yet, so GitLab was only read.
    expect(await gitlabWrites(gitlab)).toEqual([]);

    await translateFileAndWait(page, project, sourcePath);
    await openContentEditor(page, project, sourcePath);
    await approveTranslation(editorRow(page, "Sign out"));
    await vi.waitFor(async () => {
      expect((await readTranslations(project.projectId)).signOut?.status).toBe("approved");
    }, SAVED);
    const translations = await readTranslations(project.projectId);
    expect(translations["cart.checkout"]?.text).toBe("[fr-FR] Go to checkout");
    expect(translations["cart.checkout"]?.status).not.toBe("approved");

    await openSyncSettings(page, project);
    const sent = await syncNowInBrowser(page, project);
    expect(sent).toMatchObject({ status: "succeeded", written: 1, pushError: null });
    const afterFirst = await readGitLabProject(gitlab);
    expect(afterFirst.mergeRequests).toHaveLength(1);
    const [mergeRequest] = afterFirst.mergeRequests;
    expect(mergeRequest).toMatchObject({ state: "opened", target_branch: "main" });
    // The whole branch, so a draft in any file would show.
    expect(await readGitLabFiles(gitlab, mergeRequest!.sha)).toEqual({
      ...FILES,
      [FRENCH_FILE]: '{\n  "signOut": "[fr-FR] Sign out"\n}\n',
    });
    expect(await readGitLabFiles(gitlab)).toEqual(FILES);
    const run = newestSyncRun(page);
    await run
      .getByText(uiText(syncMessages.runWritten, { written: 1 }))
      .waitFor({ state: "visible", timeout: RUN_SHOWN_TIMEOUT_MS });
    expect(
      await run
        .getByRole("link", { name: uiText(syncMessages.openMergeRequest) })
        .getAttribute("href"),
    ).toBe(mergeRequest!.web_url);

    const writes = await gitlabWrites(gitlab);
    expect(writes.length).toBeGreaterThan(0);
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 0, skipped: 1 },
      written: 0,
      pushError: null,
      pullRequestUrl: mergeRequest!.web_url,
    });
    // The same commits and the same merge request, and not one call that could change them.
    expect(await readGitLabProject(gitlab)).toEqual(afterFirst);
    expect(await gitlabWrites(gitlab)).toEqual(writes);
    expect(await readTranslations(project.projectId)).toEqual(translations);
    await run
      .getByText(uiText(syncMessages.runWritten, { written: 0 }))
      .waitFor({ state: "visible", timeout: RUN_SHOWN_TIMEOUT_MS });
  });

  // @journey connect.gitlab
  it("adds new approvals to the open merge request, and respects a closed one", async () => {
    const world = await provisionGitLabSync(getE2ePage(), FILES);
    const { gitlab, project } = world;
    await runSync(world);

    await seedTranslations(project, "fr-FR", { signOut: approved("Se déconnecter") });
    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 1 });
    await seedTranslations(project, "fr-FR", { "cart.checkout": approved("Passer commande") });
    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 1 });
    const updated = await readGitLabProject(gitlab);
    expect(updated.mergeRequests).toMatchObject([{ iid: 1, state: "opened" }]);
    const branch = updated.mergeRequests[0]!.source_branch;
    expect(await readGitLabFiles(gitlab, branch)).toEqual({
      ...FILES,
      [FRENCH_FILE]: `{
  "signOut": "Se déconnecter",
  "cart": {
    "checkout": "Passer commande"
  }
}
`,
    });

    await reviewMergeRequest(gitlab, 1, "close");
    const closed = await readGitLabProject(gitlab);
    const writes = await gitlabWrites(gitlab);
    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 0 });
    expect(await readGitLabProject(gitlab)).toEqual(closed);
    expect(await gitlabWrites(gitlab)).toEqual(writes);

    await seedTranslations(project, "fr-FR", { "cart.empty": approved("Votre panier est vide") });
    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 1 });
    expect((await readGitLabProject(gitlab)).mergeRequests).toMatchObject([
      { iid: 1, state: "closed" },
      { iid: 2, state: "opened" },
    ]);
    expect((await readGitLabFiles(gitlab, branch))[FRENCH_FILE]).toContain("Votre panier est vide");
  });

  // @journey connect.message
  it("commits with the team's own message, and changes it on the open merge request", async () => {
    const world = await provisionGitLabSync(getE2ePage(), FILES);
    const { page, gitlab, project } = world;
    const setCommitMessage = async (message: string) => {
      await openSyncSettings(page, project);
      await page
        .getByRole("textbox", { name: uiText(syncMessages.commitMessageLabel), exact: true })
        .fill(message);
      await saveSyncSettings(page);
    };
    await runSync(world);
    await seedTranslations(project, "fr-FR", { signOut: approved("Se déconnecter") });

    await setCommitMessage("SHOP-12 Update translations");
    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 1 });
    const first = await readGitLabProject(gitlab);
    const mergeRequest = { iid: 1, state: "opened", title: "SHOP-12 Update translations" };
    expect(first.mergeRequests).toMatchObject([mergeRequest]);
    const branch = first.mergeRequests[0]!.source_branch;
    expect(first.commitMessages[branch]).toBe("SHOP-12 Update translations");

    // The same translations: the branch gets the new message, and the title stays as it was.
    await setCommitMessage("SHOP-30 Update translations");
    expect(await runSync(world)).toMatchObject({ status: "succeeded", pushError: null });
    const changed = await readGitLabProject(gitlab);
    expect(changed.mergeRequests).toMatchObject([mergeRequest]);
    expect(changed.commitMessages[branch]).toBe("SHOP-30 Update translations");
    expect((await readGitLabFiles(gitlab, branch))[FRENCH_FILE]).toContain("Se déconnecter");

    // Without one, the next translations go with ours again.
    await setCommitMessage("");
    await seedTranslations(project, "fr-FR", { "cart.checkout": approved("Passer commande") });
    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 1 });
    expect((await readGitLabProject(gitlab)).commitMessages[branch]).toContain(
      DEFAULT_SYNC_COMMIT_MESSAGE,
    );
  });

  // @journey connect.gitlab.changes
  it("keeps the repository's own translations, and follows a colleague's changes", async () => {
    const world = await provisionGitLabSync(getE2ePage(), {
      ...FILES,
      [FRENCH_FILE]: `{
  "signOut": "Quitter",
  "cart": {
    "empty": "Votre panier est vide"
  }
}
`,
    });
    const { gitlab, project } = world;
    await runSync(world);

    // Approved text replaces the repository's. What nobody approved here stays as it was.
    await seedTranslations(project, "fr-FR", {
      signOut: approved("Se déconnecter"),
      "cart.checkout": approved("Passer commande"),
      "cart.empty": { text: "Panier vide", status: "needs_review" },
    });
    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 1 });
    await reviewMergeRequest(gitlab, 1, "merge");
    expect((await readGitLabFiles(gitlab))[FRENCH_FILE]).toBe(`{
  "signOut": "Se déconnecter",
  "cart": {
    "checkout": "Passer commande",
    "empty": "Votre panier est vide"
  }
}
`);

    await commitToGitLab(gitlab, {
      "locales/en.json": `{
  "signOut": "Sign out",
  "help": "Get help",
  "cart": {
    "empty": "Your cart is empty"
  }
}
`,
    });
    expect(await runSync(world)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 1 },
      hiddenKeys: [{ path: syncedPath(gitlab, "en.json"), keys: ["cart.checkout"] }],
      written: 0,
      pullRequestUrl: null,
    });
    expect(await readStrings(project.projectId)).toEqual({
      signOut: { text: "Sign out", hidden: false },
      help: { text: "Get help", hidden: false },
      "cart.checkout": { text: "Go to checkout", hidden: true },
      "cart.empty": { text: "Your cart is empty", hidden: false },
    });

    await seedTranslations(project, "fr-FR", { help: approved("Obtenir de l’aide") });
    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 1 });
    const { mergeRequests } = await readGitLabProject(gitlab);
    expect(mergeRequests).toMatchObject([
      { iid: 1, state: "merged" },
      { iid: 2, state: "opened" },
    ]);
    // The dropped string is still approved in the project, but it is not sent back.
    expect((await readGitLabFiles(gitlab, mergeRequests[1]!.sha))[FRENCH_FILE]).toBe(`{
  "signOut": "Se déconnecter",
  "help": "Obtenir de l’aide",
  "cart": {
    "empty": "Votre panier est vide"
  }
}
`);
  });

  // @journey connect.existing
  it("takes the translations the repository already has, for review, and only once", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(identity, "GitLab sync");
    const gitlab = await createGitLabProject({
      ...FILES,
      // `checkout` was never translated, and `empty` is not in the file.
      [FRENCH_FILE]: `{
  "signOut": "Se déconnecter",
  "cart": {
    "checkout": "Go to checkout"
  }
}
`,
    });
    await connectGitLab(page, identity, gitlab);
    await setUpSync(page, project, { provider: "GitLab", repository: gitlab.projectPath });

    // Off, the sync leaves the repository's translations where they are.
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 1 },
    });
    expect(await readTranslations(project.projectId)).toEqual({});

    await chooseOption(
      page.getByRole("combobox", { name: uiText(syncMessages.existingLabel), exact: true }),
      uiText(syncMessages.existingReview),
    );
    await saveSyncSettings(page);
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      written: 0,
    });
    expect((await readTakenFiles(project.projectId))[0]).toEqual({
      queued: 1,
      skipped: 0,
      failed: 0,
    });
    const taken = { signOut: { text: "Se déconnecter", status: "needs_review" } };
    await vi.waitFor(async () => {
      expect(await readTranslations(project.projectId)).toEqual(taken);
    }, BACKGROUND_WORK);
    // It waits for a review, so nothing goes back to GitLab.
    expect(await gitlabWrites(gitlab)).toEqual([]);

    await openContentEditor(page, project, syncedPath(gitlab, "en.json"));
    await approveTranslation(editorRow(page, "Sign out"));
    await vi.waitFor(async () => {
      expect((await readTranslations(project.projectId)).signOut?.status).toBe("approved");
    }, SAVED);

    // From now on the project's translations count, not the repository's.
    await commitToGitLab(gitlab, {
      [FRENCH_FILE]:
        '{\n  "signOut": "Quitter",\n  "cart": {\n    "empty": "Panier vide"\n  }\n}\n',
    });
    expect(await runSync({ page, project })).toMatchObject({
      status: "succeeded",
    });
    expect((await readTakenFiles(project.projectId))[0]).toEqual({
      queued: 0,
      skipped: 1,
      failed: 0,
    });
    expect(await readTranslations(project.projectId)).toEqual({
      signOut: approved("Se déconnecter"),
    });
  });

  // @journey connect.existing
  it("approves the repository's translations when the sync says so, and AI leaves them", async () => {
    const world = await provisionGitLabSync(
      getE2ePage(),
      { ...FILES, [FRENCH_FILE]: '{\n  "signOut": "Se déconnecter"\n}\n' },
      { syncConfig: { importExistingTranslations: true, existingTranslationStatus: "approved" } },
    );
    const { page, project, gitlab } = world;
    expect(await runSync(world)).toMatchObject({
      status: "succeeded",
      written: 0,
    });
    expect((await readTakenFiles(project.projectId))[0]).toEqual({
      queued: 1,
      skipped: 0,
      failed: 0,
    });
    await vi.waitFor(async () => {
      expect(await readTranslations(project.projectId)).toEqual({
        signOut: approved("Se déconnecter"),
      });
    }, BACKGROUND_WORK);

    // The AI job fills in only what the repository did not have.
    await translateFileAndWait(page, project, syncedPath(gitlab, "en.json"));
    expect(await readTranslations(project.projectId)).toMatchObject({
      signOut: approved("Se déconnecter"),
      "cart.checkout": { text: "[fr-FR] Go to checkout" },
      "cart.empty": { text: "[fr-FR] Your cart is empty" },
    });
    // The approved text is what the repository has, so there is nothing to send.
    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 0 });
    expect((await readGitLabProject(gitlab)).mergeRequests).toEqual([]);
  });

  // @journey connect.gitlab
  it("sends an .xls file's translation as .xlsx once, not again after it is merged", async () => {
    const world = await provisionGitLabSync(
      getE2ePage(),
      { "README.md": "# Storefront\n", "locales/en.xls": legacyWorkbook({ signOut: "Sign out" }) },
      { pathTemplate: "{{locale}}.xls" },
    );
    const { gitlab, project } = world;
    expect(await runSync(world)).toMatchObject({ status: "succeeded", pulled: { uploaded: 1 } });
    const [key] = Object.keys(await readStrings(project.projectId));
    await seedTranslations(project, "fr-FR", { [key!]: approved("Se déconnecter") });

    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 1 });
    await reviewMergeRequest(gitlab, 1, "merge");
    expect(Object.keys(await readGitLabFiles(gitlab))).toEqual([
      "README.md",
      "locales/en.xls",
      "locales/fr.xlsx",
    ]);

    // Another commit, so the sync can't only see that its own branch is already up to date.
    await commitToGitLab(gitlab, { "README.md": "# Storefront app\n" });
    const merged = await readGitLabProject(gitlab);
    const writes = await gitlabWrites(gitlab);
    expect(await runSync(world)).toMatchObject({
      status: "succeeded",
      written: 0,
      pushError: null,
      pullRequestUrl: null,
    });
    expect(await readGitLabProject(gitlab)).toEqual(merged);
    expect(await gitlabWrites(gitlab)).toEqual(writes);

    await changeTranslation(project, key!, { text: "Quitter" });
    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 1 });
    expect((await readGitLabProject(gitlab)).mergeRequests).toMatchObject([
      { iid: 1, state: "merged" },
      { iid: 2, state: "opened" },
    ]);
  });

  // @journey connect.gitlab.push
  it("syncs on a push to its branch, and refuses a forged push", async () => {
    const world = await provisionGitLabSync(getE2ePage(), FILES, { accessLevel: 40 });
    const { page, gitlab, project } = world;
    await runSync(world);
    // Sync on push is off, so GitLab has nobody to tell.
    expect((await readGitLabProject(gitlab)).hooks).toEqual([]);

    await openSyncSettings(page, project);
    const syncOnPush = page.getByRole("checkbox", { name: uiText(syncMessages.syncOnPushHelp) });
    await syncOnPush.click();
    await saveSyncSettings(page);
    expect((await readGitLabProject(gitlab)).hooks).toMatchObject([
      { push_events: true, tag_push_events: false },
    ]);

    const earlier = await readSyncRuns(page, project);
    expect(await forgeGitLabPush(gitlab)).toBe(401);
    const update = { "locales/en.json": '{ "signOut": "Sign out", "help": "Get help" }' };
    expect(await pushToGitLab(gitlab, update, "work-in-progress")).toEqual([204]);
    expect(await readSyncRuns(page, project)).toEqual(earlier);

    expect(await pushToGitLab(gitlab, update)).toEqual([202]);
    expect(await waitForSync(page, project, earlier)).toMatchObject({
      trigger: "push",
      status: "succeeded",
      pulled: { uploaded: 1 },
    });
    expect((await readStrings(project.projectId)).help).toEqual({
      text: "Get help",
      hidden: false,
    });

    // Turned off again, GitLab no longer tells the app.
    await openSyncSettings(page, project);
    await syncOnPush.click();
    await saveSyncSettings(page);
    expect((await readGitLabProject(gitlab)).hooks).toEqual([]);
  });

  // @journey connect.gitlab.failed
  it("says who may turn on Sync on push when GitLab refuses the webhook", async () => {
    // The Developer role may push, and may not add a webhook.
    const { page, gitlab, project } = await provisionGitLabSync(getE2ePage(), FILES);
    await openSyncSettings(page, project);
    await page.getByRole("checkbox", { name: uiText(syncMessages.syncOnPushHelp) }).click();
    await page
      .getByRole("button", { name: uiText(saveFormMessages.saveChanges), exact: true })
      .click();
    await page
      .getByText(uiText(syncMessages.errorGitLabWebhookRefused))
      .first()
      .waitFor({ state: "visible", timeout: RUN_SHOWN_TIMEOUT_MS });
    expect((await readGitLabProject(gitlab)).hooks).toEqual([]);
  });

  // @journey connect.gitlab.failed
  it("pulls with a read-only token, and says why nothing was sent", async () => {
    const world = await provisionGitLabSync(getE2ePage(), FILES, { scopes: ["read_api"] });
    const { page, gitlab, project } = world;
    expect(await runSync(world)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 1 },
      pushError: null,
    });
    const before = await readGitLabProject(gitlab);

    await seedTranslations(project, "fr-FR", { signOut: approved("Se déconnecter") });
    const run = await runSync(world);
    expect(run).toMatchObject({
      status: "succeeded",
      written: 0,
      pushError: { code: "content_sync_connection_required" },
      pullRequestUrl: null,
    });
    expect(await readGitLabProject(gitlab)).toEqual(before);
    await openSyncSettings(page, project);
    await newestSyncRun(page)
      .getByText(uiText(syncMessages.runPushError, { reason: run.pushError!.message }))
      .waitFor({ state: "visible", timeout: RUN_SHOWN_TIMEOUT_MS });
  });

  // @journey connect.gitlab.failed
  it("fails with a reason when GitLab refuses the token or is down, then recovers", async () => {
    const world = await provisionGitLabSync(getE2ePage(), FILES);
    const { page, gitlab, project } = world;
    await runSync(world);
    await seedTranslations(project, "fr-FR", { signOut: approved("Se déconnecter") });
    const strings = await readStrings(project.projectId);
    const before = await readGitLabProject(gitlab);

    // The server writes these reasons, so there is no app message to import.
    for (const [mode, reason] of [
      [
        "expired",
        "The workspace's GitLab token was refused. Check the connection in Integrations.",
      ],
      ["down", "GitLab couldn't be reached. Check the connection in Integrations."],
    ] as const) {
      await setGitLabMode(gitlab, mode);
      expect(await runSync(world)).toMatchObject({
        status: "failed",
        errorCode: "content_sync_connection_required",
        errorMessage: reason,
      });
      await openSyncSettings(page, project);
      await newestSyncRun(page)
        .getByText(reason, { exact: true })
        .waitFor({ state: "visible", timeout: RUN_SHOWN_TIMEOUT_MS });
    }
    expect(await readStrings(project.projectId)).toEqual(strings);
    expect(await readGitLabProject(gitlab)).toEqual(before);

    await setGitLabMode(gitlab, "normal");
    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 1 });
    expect((await readGitLabProject(gitlab)).mergeRequests).toHaveLength(1);
  });
});
