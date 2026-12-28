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
 * A project's sync with Bitbucket Cloud, through the workspace's one Bitbucket connection: it brings
 * the source files in, by hand or on each push, and sends approved translations back as one pull
 * request. docker/bitbucket-mock-e2e stands in for Bitbucket, with real Git repositories, so each
 * test reads the files a reviewer would see.
 */
import { describe, expect, it, vi } from "vite-plus/test";

import { bitbucketConnectionPanelMessages as connectionMessages } from "@/packages/integrations/connecting-repositories/bitbucket-connection-panel.messages";
import { saveFormMessages } from "@/components/ui/save-form.messages";
import { projectContentSyncPanelMessages as syncMessages } from "@/packages/projects/syncing-content/content-sync-panel.messages";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceIdentity,
  useE2eBrowser,
} from "../fixtures/browser";
import { openSecondBrowser } from "../helpers/access-fixture";
import {
  addBitbucketAccount,
  bitbucketCalls,
  bitbucketRow,
  bitbucketWrites,
  connectBitbucket,
  createBitbucketRepository,
  forgeBitbucketPush,
  provisionBitbucketSync,
  pushToBitbucket,
  readBitbucketFiles,
  readBitbucketRepository,
  replaceBitbucketRepository,
  reviewPullRequest,
  setBitbucketMode,
  syncedPath,
  waitForHeldSync,
} from "../helpers/bitbucket-fixture";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  readTranslations,
  SAVED,
  seedTranslations,
} from "../helpers/content-editor-fixture";
import {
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
import { addEmulatorMembership } from "../helpers/emulator-identity";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { membersRequest, openMembersPage, openWorkspacePicker } from "../helpers/members";
import { openIntegrations } from "../helpers/pipes-fixture";
import { translateFileAndWait } from "../helpers/project-files";
import { uiText } from "../helpers/ui-text";

/** The sync, the AI job and the imports each wait for background work. */
const FLOW_TIMEOUT_MS = 600_000;
/** The page asks for a run's result every five seconds. */
const SHOWN = { state: "visible", timeout: 30_000 } as const;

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

// The server writes these reasons, so there is no app message to import.
const CONNECTOR_LEFT =
  "The admin who connected Bitbucket has left this workspace. An admin needs to connect Bitbucket again in Integrations.";
const REFUSED =
  "Bitbucket refused the workspace's connection. Reconnect Bitbucket in Integrations.";
const DOWN = "Bitbucket couldn't be reached. Try again shortly.";
const REPLACED =
  "The repository at this path is not the one chosen for this sync. Choose the repository again.";

function approved(text: string) {
  return { text, status: "approved" as const };
}

function failedRun(errorMessage: string) {
  return { status: "failed", errorCode: "content_sync_connection_required", errorMessage };
}

describe("Bitbucket sync", { timeout: FLOW_TIMEOUT_MS }, () => {
  useE2eBrowser();

  // @journey connect.bitbucket
  it("sends only approved text, and a second sync changes nothing", async () => {
    const page = getE2ePage();
    const identity = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(identity, "Bitbucket sync");
    const bitbucket = await createBitbucketRepository(FILES);
    const sourcePath = syncedPath(bitbucket, "en.json");

    await connectBitbucket(page, identity, bitbucket);
    await setUpSync(page, project, { provider: "Bitbucket", repository: bitbucket.repository });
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
    // Nothing is approved yet, so Bitbucket was only read.
    expect(await bitbucketWrites(bitbucket)).toEqual([]);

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
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      written: 1,
      pushError: null,
    });
    const afterFirst = await readBitbucketRepository(bitbucket);
    expect(afterFirst.pullRequests).toHaveLength(1);
    const [pullRequest] = afterFirst.pullRequests;
    expect(pullRequest).toMatchObject({
      state: "OPEN",
      destination: { branch: { name: "main" } },
    });
    // The whole branch, so a draft in any file would show.
    expect(await readBitbucketFiles(bitbucket, pullRequest!.source.commit.hash)).toEqual({
      ...FILES,
      [FRENCH_FILE]: '{\n  "signOut": "[fr-FR] Sign out"\n}\n',
    });
    expect(await readBitbucketFiles(bitbucket)).toEqual(FILES);
    const pullRequestUrl = pullRequest!.links.html.href;
    const run = newestSyncRun(page);
    await run.getByText(uiText(syncMessages.runWritten, { written: 1 })).waitFor(SHOWN);
    expect(
      await run
        .getByRole("link", { name: uiText(syncMessages.openPullRequest) })
        .getAttribute("href"),
    ).toBe(pullRequestUrl);

    const writes = await bitbucketWrites(bitbucket);
    expect(writes.length).toBeGreaterThan(0);
    expect(await syncNowInBrowser(page, project)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 0, skipped: 1 },
      written: 0,
      pushError: null,
      pullRequestUrl,
    });
    // The same commits and the same pull request, and not one call that could change them.
    expect(await readBitbucketRepository(bitbucket)).toEqual(afterFirst);
    expect(await bitbucketWrites(bitbucket)).toEqual(writes);
    expect(await readTranslations(project.projectId)).toEqual(translations);
  });

  // @journey connect.bitbucket
  it("adds new approvals to the open pull request, and respects a declined one", async () => {
    const world = await provisionBitbucketSync(getE2ePage(), FILES);
    const { bitbucket, project } = world;
    await runSync(world);

    await seedTranslations(project, "fr-FR", { signOut: approved("Se déconnecter") });
    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 1 });
    await seedTranslations(project, "fr-FR", { "cart.checkout": approved("Passer commande") });
    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 1 });
    const updated = await readBitbucketRepository(bitbucket);
    expect(updated.pullRequests).toMatchObject([{ id: 1, state: "OPEN" }]);
    const branch = updated.pullRequests[0]!.source.branch.name;
    expect(await readBitbucketFiles(bitbucket, branch)).toEqual({
      ...FILES,
      [FRENCH_FILE]: `{
  "signOut": "Se déconnecter",
  "cart": {
    "checkout": "Passer commande"
  }
}
`,
    });

    await reviewPullRequest(bitbucket, 1, "decline");
    const declined = await readBitbucketRepository(bitbucket);
    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 0 });
    expect(await readBitbucketRepository(bitbucket)).toEqual(declined);

    await seedTranslations(project, "fr-FR", { "cart.empty": approved("Votre panier est vide") });
    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 1 });
    expect((await readBitbucketRepository(bitbucket)).pullRequests).toMatchObject([
      { id: 1, state: "DECLINED" },
      { id: 2, state: "OPEN" },
    ]);
    expect((await readBitbucketFiles(bitbucket, branch))[FRENCH_FILE]).toContain(
      "Votre panier est vide",
    );
  });

  // @journey connect.bitbucket.push
  it("syncs on a push to its branch, hides a dropped string, and refuses a forged push", async () => {
    const world = await provisionBitbucketSync(getE2ePage(), FILES, { permission: "admin" });
    const { page, bitbucket, project } = world;
    await runSync(world);
    // Sync on push is off, so Bitbucket has nobody to tell.
    expect((await readBitbucketRepository(bitbucket)).hooks).toEqual([]);

    await openSyncSettings(page, project);
    const syncOnPush = page.getByRole("checkbox", { name: uiText(syncMessages.syncOnPushHelp) });
    await syncOnPush.click();
    await saveSyncSettings(page);
    const { hooks } = await readBitbucketRepository(bitbucket);
    expect(hooks).toMatchObject([{ events: ["repo:push"] }]);

    const earlier = await readSyncRuns(page, project);
    expect(await forgeBitbucketPush(bitbucket)).toBe(401);
    const update = {
      "locales/en.json": `{
  "signOut": "Sign out",
  "help": "Get help",
  "cart": {
    "empty": "Your cart is empty"
  }
}
`,
    };
    expect(await pushToBitbucket(bitbucket, update, "work-in-progress")).toEqual([204]);
    expect(await readSyncRuns(page, project)).toEqual(earlier);

    expect(await pushToBitbucket(bitbucket, update)).toEqual([202]);
    expect(await waitForSync(page, project, earlier)).toMatchObject({
      trigger: "push",
      status: "succeeded",
      pulled: { uploaded: 1 },
      hiddenKeys: [{ path: syncedPath(bitbucket, "en.json"), keys: ["cart.checkout"] }],
    });
    expect(await readStrings(project.projectId)).toEqual({
      signOut: { text: "Sign out", hidden: false },
      help: { text: "Get help", hidden: false },
      "cart.checkout": { text: "Go to checkout", hidden: true },
      "cart.empty": { text: "Your cart is empty", hidden: false },
    });
    await openSyncSettings(page, project);
    await page.getByText(uiText(syncMessages.runOnPush), { exact: true }).waitFor(SHOWN);

    // Turned off again, Bitbucket no longer tells the app.
    await syncOnPush.click();
    await saveSyncSettings(page);
    expect((await readBitbucketRepository(bitbucket)).hooks).toEqual([]);
  });

  // @journey connect.bitbucket.push
  it("syncs again after a sync that a push arrived during", async () => {
    const world = await provisionBitbucketSync(getE2ePage(), FILES, { permission: "admin" });
    const { page, bitbucket, project } = world;
    await openSyncSettings(page, project);
    await page.getByRole("checkbox", { name: uiText(syncMessages.syncOnPushHelp) }).click();
    await saveSyncSettings(page);
    const withString = (text: string) => ({
      "locales/en.json": `{ "signOut": "Sign out", "help": "${text}" }`,
    });

    // The first sync has chosen its commit, and waits for the files, when the second push arrives.
    await setBitbucketMode(bitbucket, "held");
    expect(await pushToBitbucket(bitbucket, withString("Get help"))).toEqual([202]);
    await waitForHeldSync(bitbucket);
    expect(await pushToBitbucket(bitbucket, withString("Contact us"))).toEqual([202]);
    const during = await readSyncRuns(page, project);
    expect(during).toMatchObject([{ trigger: "push", status: "running" }]);
    await setBitbucketMode(bitbucket, "normal");

    expect(await waitForSync(page, project, during)).toMatchObject({
      trigger: "push",
      status: "succeeded",
      pulled: { uploaded: 1 },
    });
    expect((await readStrings(project.projectId)).help).toEqual({
      text: "Contact us",
      hidden: false,
    });
    // One more sync, and not one after it too.
    expect(await readSyncRuns(page, project)).toMatchObject([
      { status: "succeeded" },
      { id: during[0]!.id, status: "succeeded" },
    ]);
  });

  // @journey connect.bitbucket.left > people.leave.sync
  it("asks for a new connection when the admin who connected it leaves, and works again with another's", async () => {
    const page = getE2ePage();
    const admin = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(admin, "Bitbucket sync");
    const person = await provisionWorkspaceIdentity();
    await addEmulatorMembership({ user: person, organization: admin, role: "admin" });
    const leaver = {
      ...person,
      workosOrganizationId: admin.workosOrganizationId,
      organizationName: admin.organizationName,
      organizationSlug: admin.organizationSlug,
    };
    const leaversAccount = await createBitbucketRepository(FILES);

    const leaversBrowser = await openSecondBrowser(page);
    try {
      await openWorkspacePicker(leaversBrowser.page, person);
      await loginAsIdentity(leaversBrowser.page, leaver);
      await connectBitbucket(leaversBrowser.page, leaver, leaversAccount);
      await setUpSync(page, project, {
        provider: "Bitbucket",
        repository: leaversAccount.repository,
      });
      // The admin's sync uses the account that the other admin connected.
      expect(await runSync({ page, project })).toMatchObject({
        status: "succeeded",
        pulled: { uploaded: 1 },
      });

      const authorization = await openMembersPage(leaversBrowser.page, leaver);
      expect(
        await membersRequest(authorization, admin.organizationSlug, "POST", "/leave"),
      ).toMatchObject({ status: 204 });
    } finally {
      await leaversBrowser.close();
    }

    await seedTranslations(project, "fr-FR", { signOut: approved("Se déconnecter") });
    const calls = await bitbucketCalls(leaversAccount);
    expect(await runSync({ page, project })).toMatchObject(failedRun(CONNECTOR_LEFT));
    await openSyncSettings(page, project);
    await newestSyncRun(page).getByText(CONNECTOR_LEFT, { exact: true }).waitFor(SHOWN);
    // Nothing more is read or sent with the account of the person who left.
    expect(await bitbucketCalls(leaversAccount)).toEqual(calls);

    await openIntegrations(page, admin);
    await bitbucketRow(page)
      .row.getByText(uiText(connectionMessages.connectorLeftDescription))
      .waitFor(SHOWN);
    const adminsAccount = await addBitbucketAccount(leaversAccount);
    await connectBitbucket(page, admin, adminsAccount);
    expect(await runSync({ page, project })).toMatchObject({ status: "succeeded", written: 1 });
    expect((await readBitbucketRepository(adminsAccount)).pullRequests).toMatchObject([
      { state: "OPEN" },
    ]);
    expect(await bitbucketWrites(adminsAccount)).not.toEqual([]);
    expect(await bitbucketCalls(leaversAccount)).toEqual(calls);
  });

  // @journey connect.bitbucket.failed
  it("pulls with a read-only account, and says why nothing was sent", async () => {
    const world = await provisionBitbucketSync(getE2ePage(), FILES, { permission: "read" });
    const { page, bitbucket, project } = world;
    expect(await runSync(world)).toMatchObject({
      status: "succeeded",
      pulled: { uploaded: 1 },
      pushError: null,
    });
    const before = await readBitbucketRepository(bitbucket);

    await seedTranslations(project, "fr-FR", { signOut: approved("Se déconnecter") });
    const run = await runSync(world);
    expect(run).toMatchObject({
      status: "succeeded",
      written: 0,
      pushError: {
        code: "content_sync_connection_required",
        message: expect.stringContaining("the connected Bitbucket account can't push here"),
      },
      pullRequestUrl: null,
    });
    expect(await readBitbucketRepository(bitbucket)).toEqual(before);
    await openSyncSettings(page, project);
    await newestSyncRun(page)
      .getByText(uiText(syncMessages.runPushError, { reason: run.pushError!.message }))
      .waitFor(SHOWN);

    // Bitbucket lets only a repository's admins add the webhook that a sync on push needs.
    await page.getByRole("checkbox", { name: uiText(syncMessages.syncOnPushHelp) }).click();
    await page
      .getByRole("button", { name: uiText(saveFormMessages.saveChanges), exact: true })
      .click();
    await page.getByText(uiText(syncMessages.errorBitbucketWebhookFailed)).first().waitFor(SHOWN);
    expect(await readBitbucketRepository(bitbucket)).toEqual(before);
  });

  // @journey connect.bitbucket.failed
  it("fails with a reason when Bitbucket refuses, is down or has another repository there", async () => {
    const world = await provisionBitbucketSync(getE2ePage(), FILES);
    const { page, bitbucket, project } = world;
    await runSync(world);
    await seedTranslations(project, "fr-FR", { signOut: approved("Se déconnecter") });
    const strings = await readStrings(project.projectId);
    const before = await readBitbucketRepository(bitbucket);

    for (const [mode, reason] of [
      ["expired", REFUSED],
      ["down", DOWN],
    ] as const) {
      await setBitbucketMode(bitbucket, mode);
      expect(await runSync(world)).toMatchObject(failedRun(reason));
      await openSyncSettings(page, project);
      await newestSyncRun(page).getByText(reason, { exact: true }).waitFor(SHOWN);
    }
    expect(await readBitbucketRepository(bitbucket)).toEqual(before);
    await setBitbucketMode(bitbucket, "normal");
    expect(await runSync(world)).toMatchObject({ status: "succeeded", written: 1 });

    // Its path now leads to a repository that nobody chose.
    await replaceBitbucketRepository(bitbucket, {
      "locales/en.json": '{\n  "secret": "Another team\'s text"\n}\n',
    });
    const writes = await bitbucketWrites(bitbucket);
    expect(await runSync(world)).toMatchObject(failedRun(REPLACED));
    expect(await readStrings(project.projectId)).toEqual(strings);
    expect(await bitbucketWrites(bitbucket)).toEqual(writes);
  });
});
