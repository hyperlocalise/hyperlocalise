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
import { randomUUID } from "node:crypto";

import type { Locator, Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { gitlabServerConnectionPanelMessages as connectionMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/gitlab-server-connection-panel.messages";
import { integrationRowMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/integration-row.messages";
import { projectContentSyncPanelMessages as syncMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/settings/_components/project-content-sync-panel.messages";

import { e2eUrl, organizationPath } from "../constants";
import { loginAsAdmin, openPage } from "../fixtures/browser";
import type { EmulatorIdentity } from "./emulator-identity";
import { provisionNativeProjectFixture, type NativeProjectFixture } from "./issue-sheet-fixture";
import { gatewayRequests } from "./mock-gateway";
import { openIntegrations } from "./pipes-fixture";
import { uiText } from "./ui-text";

/** The test controls of docker/gitlab-mock-e2e/server.mjs, published on the host. */
const GITLAB_MOCK_URL = process.env.E2E_GITLAB_MOCK_URL ?? "http://localhost:4150";
/** Where the app and go-svc find GitLab. Inside the stack, the mock gateway answers there. */
export const GITLAB_HOST = "gitlab.com";
export const GITLAB_URL = `https://${GITLAB_HOST}`;
const UI_TIMEOUT = 30_000;
/** Time for a sync to end. It waits up to two minutes for its files to be read. */
const SYNC_WORK = { timeout: 180_000, interval: 1_000 };

/** The folder a sync reads in the repository, and how a language names its file there. */
const REPOSITORY_FOLDER = "locales";
const PATH_TEMPLATE = "{{locale}}.json";

/** Files by path. */
export type RepositoryFiles = Record<string, string>;

/** An access token for GitLab, and the one project it can reach. */
export type GitLabAccount = { token: string; username: string; projectPath: string };

export type GitLabMergeRequest = {
  iid: number;
  title: string;
  description: string;
  state: "opened" | "closed" | "merged";
  source_branch: string;
  target_branch: string;
  /** Its last commit. */
  sha: string;
  web_url: string;
};

/** A project in GitLab: its id, the last commit of each branch and its merge requests. */
export type GitLabProject = {
  id: number;
  branches: Record<string, string>;
  mergeRequests: GitLabMergeRequest[];
};

/** A sync run, as the app reports it. */
export type SyncRun = {
  id: string;
  status: "running" | "succeeded" | "failed";
  pulled: { uploaded: number; skipped: number; failed: number; unmatched: number } | null;
  hiddenKeys: { path: string; keys: string[] }[];
  written: number | null;
  pushError: { code: string; message: string } | null;
  pullRequestUrl: string | null;
  errorCode: string | null;
  errorMessage: string | null;
};

/** A project that syncs with GitLab, and the person signed in as its admin. */
export type GitLabSyncWorld = {
  page: Page;
  identity: EmulatorIdentity;
  project: NativeProjectFixture;
  gitlab: GitLabAccount;
};

function gitlabMock(path: string, method = "GET", body?: unknown) {
  return fetch(new URL(path, GITLAB_MOCK_URL), {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function projectControl({ projectPath }: GitLabAccount, path = "") {
  return `/projects/${encodeURIComponent(projectPath)}${path}`;
}

/**
 * Makes a GitLab project with these files on `main`, and an access token for it. With the `api`
 * scope the token may write, with `read_api` only read.
 */
export async function createGitLabProject(
  files: RepositoryFiles,
  { scopes = ["api"] }: { scopes?: string[] } = {},
): Promise<GitLabAccount> {
  const suffix = randomUUID().slice(0, 8);
  const account = {
    token: `glpat-${randomUUID()}`,
    username: `sync-bot-${suffix}`,
    projectPath: `harbour-${suffix}/storefront`,
  };
  const response = await gitlabMock(`/tokens/${account.token}`, "PUT", {
    username: account.username,
    scopes,
    projects: [{ path: account.projectPath, files }],
  });
  expect(response.status, await response.text()).toBe(204);
  return account;
}

/** How GitLab answers this token from now on. "expired" refuses it, "down" is an outage. */
export async function setGitLabMode({ token }: GitLabAccount, mode: "normal" | "expired" | "down") {
  expect((await gitlabMock(`/tokens/${token}/mode`, "PUT", { mode })).status).toBe(204);
}

export async function readGitLabProject(account: GitLabAccount): Promise<GitLabProject> {
  const response = await gitlabMock(projectControl(account));
  expect(response.status).toBe(200);
  return (await response.json()) as GitLabProject;
}

/** Every file of the project on a branch or commit. */
export async function readGitLabFiles(
  account: GitLabAccount,
  ref = "main",
): Promise<RepositoryFiles> {
  const query = new URLSearchParams({ ref });
  const response = await gitlabMock(projectControl(account, `/files?${query}`));
  expect(response.status).toBe(200);
  return ((await response.json()) as { files: RepositoryFiles }).files;
}

/** Changes files on `main`, as a colleague who pushes to it. */
export async function commitToGitLab(account: GitLabAccount, files: RepositoryFiles) {
  const response = await gitlabMock(projectControl(account, "/commits"), "POST", { files });
  expect(response.status, await response.text()).toBe(201);
}

/** Merges or closes a merge request, as a reviewer in GitLab. */
export async function reviewMergeRequest(
  account: GitLabAccount,
  iid: number,
  action: "merge" | "close",
) {
  const response = await gitlabMock(
    projectControl(account, `/merge_requests/${iid}/${action}`),
    "POST",
  );
  expect(response.status, await response.text()).toBe(204);
}

/** The calls with this token that asked GitLab to change something, oldest first. */
export async function gitlabWrites({ token }: GitLabAccount) {
  return (await gatewayRequests(GITLAB_HOST, token)).filter(({ method }) => method !== "GET");
}

/** Connects the workspace to GitLab.com on the Integrations page, as an admin does. */
export async function connectGitLab(page: Page, identity: EmulatorIdentity, gitlab: GitLabAccount) {
  await openIntegrations(page, identity);
  const row = page
    .getByTestId("integration-row")
    .filter({ has: page.getByText(uiText(connectionMessages.name), { exact: true }) });
  await row
    .getByRole("button", { name: uiText(integrationRowMessages.connect), exact: true })
    .click({ timeout: UI_TIMEOUT });
  await row
    .getByRole("button", { name: uiText(connectionMessages.addConnection), exact: true })
    .click();
  const form = row.getByRole("form", { name: uiText(connectionMessages.addConnection) });
  await form
    .getByRole("textbox", { name: uiText(connectionMessages.nameLabel), exact: true })
    .fill("Storefront repositories");
  await chooseOption(
    form.getByRole("combobox", { name: uiText(connectionMessages.hostLabel) }),
    uiText(connectionMessages.hostGitLabCom),
  );
  // A password field has no role.
  await form.getByLabel(uiText(connectionMessages.tokenLabel), { exact: true }).fill(gitlab.token);
  await form.getByRole("button", { name: uiText(connectionMessages.save), exact: true }).click();
  await row
    .getByText(
      uiText(connectionMessages.connectedDescription, {
        serverUrl: GITLAB_URL,
        username: gitlab.username,
      }),
    )
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT });
}

/** Opens the Sync section of a project's settings. */
export async function openSyncSettings(page: Page, project: NativeProjectFixture) {
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/settings?section=sync`,
    ),
    "page-project-settings",
  );
}

/** Sets up a project's sync with a GitLab project in its settings, which stay open. */
export async function setUpSync(page: Page, project: NativeProjectFixture, gitlab: GitLabAccount) {
  await openSyncSettings(page, project);
  await chooseOption(
    page.getByRole("combobox", { name: uiText(syncMessages.repositoryLabel), exact: true }),
    gitlab.projectPath,
  );
  await page
    .getByRole("textbox", { name: uiText(syncMessages.providerFolderLabel), exact: true })
    .fill(REPOSITORY_FOLDER);
  await page
    .getByRole("textbox", { name: uiText(syncMessages.pathTemplateLabel), exact: true })
    .fill(PATH_TEMPLATE);
  await page.getByRole("button", { name: uiText(syncMessages.save), exact: true }).click();
  // Only a saved sync can be started.
  await syncNowButton(page).waitFor({ state: "visible", timeout: UI_TIMEOUT });
}

function syncNowButton(page: Page) {
  return page.getByRole("button", { name: uiText(syncMessages.syncNow), exact: true });
}

/** Starts a sync with the button on the open settings page, and waits until it ends. */
export async function syncNowInBrowser(page: Page, project: NativeProjectFixture) {
  const earlier = await readSyncRuns(page, project);
  await syncNowButton(page).click({ timeout: UI_TIMEOUT });
  return waitForSync(page, project, earlier);
}

/** The newest run in the list on the open settings page. */
export function newestSyncRun(page: Page): Locator {
  return page
    .getByRole("listitem")
    .filter({ hasText: uiText(syncMessages.runManual) })
    .first();
}

/** Where a sync puts the files of the repository's folder in the project, by default. */
export function syncedPath({ projectPath }: GitLabAccount, filename: string) {
  return `gitlab/${projectPath}/${filename}`;
}

function contentSyncUrl(project: NativeProjectFixture, path = "") {
  return e2eUrl(
    `/api/orgs/${project.organizationSlug}/projects/${project.projectId}/content-sync${path}`,
  );
}

async function readSyncRuns(page: Page, project: NativeProjectFixture): Promise<SyncRun[]> {
  const response = await page.request.get(contentSyncUrl(project));
  expect(response.status(), await response.text()).toBe(200);
  return ((await response.json()) as { contentSync: { runs: SyncRun[] } }).contentSync.runs;
}

async function waitForSync(page: Page, project: NativeProjectFixture, earlier: SyncRun[]) {
  const known = new Set(earlier.map(({ id }) => id));
  return vi.waitFor(async () => {
    const run = (await readSyncRuns(page, project)).find(({ id }) => !known.has(id));
    expect(run, "a new sync run").toBeDefined();
    expect(run!.status).not.toBe("running");
    return run!;
  }, SYNC_WORK);
}

/** Starts a sync as the signed-in person, without a page, and waits until it ends. */
export async function runSync({ page, project }: GitLabSyncWorld): Promise<SyncRun> {
  const earlier = await readSyncRuns(page, project);
  const response = await page.request.post(contentSyncUrl(project, "/runs"));
  expect(response.status(), await response.text()).toBe(202);
  return waitForSync(page, project, earlier);
}

/**
 * Signs in as an admin with a project from English to French that syncs with a new GitLab project.
 * It saves the connection and the settings with the calls the pages make. To test the pages, use
 * `connectGitLab` and `setUpSync`.
 */
export async function provisionGitLabSync(
  page: Page,
  files: RepositoryFiles,
  options?: { scopes?: string[] },
): Promise<GitLabSyncWorld> {
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "GitLab sync");
  const gitlab = await createGitLabProject(files, options);
  const connected = await page.request.post(
    e2eUrl(`/api/orgs/${identity.organizationSlug}/gitlab/connections`),
    { data: { serverUrl: GITLAB_URL, accessToken: gitlab.token } },
  );
  expect(connected.status(), await connected.text()).toBe(201);
  const saved = await page.request.put(contentSyncUrl(project), {
    data: {
      schedule: "manual",
      syncConfig: {
        provider: "gitlab",
        connectionId: String((await readGitLabProject(gitlab)).id),
        resourceKey: gitlab.projectPath,
        providerFolder: REPOSITORY_FOLDER,
        projectFolder: `gitlab/${gitlab.projectPath}`,
        pathTemplate: PATH_TEMPLATE,
      },
    },
  });
  expect(saved.status(), await saved.text()).toBe(200);
  return { page, identity, project, gitlab };
}

async function chooseOption(combobox: Locator, name: string) {
  await combobox.click({ timeout: UI_TIMEOUT });
  await combobox.page().getByRole("option", { name, exact: true }).click({ timeout: UI_TIMEOUT });
}
