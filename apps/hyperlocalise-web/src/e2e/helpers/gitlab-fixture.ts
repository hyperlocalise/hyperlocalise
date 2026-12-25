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

import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { gitlabServerConnectionPanelMessages as connectionMessages } from "@/packages/integrations/connecting-repositories/gitlab-server-connection-panel.messages";
import { integrationRowMessages } from "@/packages/integrations/browsing-integrations/integration-row.messages";

import { e2eUrl } from "../constants";
import { loginAsAdmin } from "../fixtures/browser";
import {
  chooseOption,
  contentSyncUrl,
  type NewRepositoryFiles,
  PATH_TEMPLATE,
  REPOSITORY_FOLDER,
  type RepositoryFiles,
  type SyncSchedule,
  type SyncWorld,
} from "./content-sync-fixture";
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
/** GitLab sends its push events without making anyone wait. */
const DELIVERY = { timeout: 30_000, interval: 250 };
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

/** A project in GitLab: its id, the last commit of each branch, its merge requests and webhooks. */
export type GitLabProject = {
  id: number;
  branches: Record<string, string>;
  mergeRequests: GitLabMergeRequest[];
  hooks: { id: number; url: string; push_events: boolean; tag_push_events: boolean }[];
  /** The push events sent so far, with the status the app answered, or 0 without an answer. */
  deliveries: { hook: number; branch: string; status: number }[];
};

/** A project that syncs with GitLab, and the person signed in as its admin. */
export type GitLabSyncWorld = SyncWorld & { identity: EmulatorIdentity; gitlab: GitLabAccount };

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
 * scope the token may write, with `read_api` only read. Webhooks take the Maintainer role, 40.
 */
export async function createGitLabProject(
  files: NewRepositoryFiles,
  { scopes = ["api"], accessLevel }: { scopes?: string[]; accessLevel?: number } = {},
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
    projects: [{ path: account.projectPath, accessLevel, files }],
  });
  expect(response.status, await response.text()).toBe(204);
  return account;
}

/**
 * How GitLab answers this token from now on. "expired" refuses it, "down" is an outage. "held" lets
 * every call wait until the next mode. The app gives up on a call after 15 seconds.
 */
export async function setGitLabMode(
  { token }: GitLabAccount,
  mode: "normal" | "expired" | "down" | "held",
) {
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

/** Pushes to a branch, and answers the status that the app gave each webhook's event. */
export async function pushToGitLab(
  account: GitLabAccount,
  files: RepositoryFiles,
  branch = "main",
) {
  const { hooks, deliveries } = await readGitLabProject(account);
  const response = await gitlabMock(projectControl(account, "/commits"), "POST", { branch, files });
  expect(response.status, await response.text()).toBe(201);
  return vi.waitFor(async () => {
    const sent = (await readGitLabProject(account)).deliveries.slice(deliveries.length);
    expect(sent).toHaveLength(hooks.length);
    return sent.map(({ status }) => status);
  }, DELIVERY);
}

/** Sends the app a push event with a token that is not the webhook's. */
export async function forgeGitLabPush(account: GitLabAccount) {
  const response = await gitlabMock(projectControl(account, "/deliveries"), "POST", {
    token: `forged-${randomUUID()}`,
  });
  return ((await response.json()) as { status: number }).status;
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

/** Where a sync puts the files of the repository's folder in the project, by default. */
export function syncedPath({ projectPath }: GitLabAccount, filename: string) {
  return `gitlab/${projectPath}/${filename}`;
}

/**
 * Signs in as an admin with a project from English to French that syncs with a new GitLab project.
 * It saves the connection and the settings with the calls the pages make. To test the pages, use
 * `connectGitLab` and `setUpSync`.
 */
export async function provisionGitLabSync(
  page: Page,
  files: NewRepositoryFiles,
  {
    schedule = "manual",
    pathTemplate = PATH_TEMPLATE,
    syncConfig,
    ...options
  }: {
    scopes?: string[];
    accessLevel?: number;
    schedule?: SyncSchedule;
    pathTemplate?: string;
    /** What to do with translations the repository already has. By default they stay there. */
    syncConfig?: {
      importExistingTranslations: boolean;
      existingTranslationStatus: "approved" | "needs_review";
    };
  } = {},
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
      schedule,
      syncConfig: {
        provider: "gitlab",
        connectionId: String((await readGitLabProject(gitlab)).id),
        resourceKey: gitlab.projectPath,
        providerFolder: REPOSITORY_FOLDER,
        projectFolder: `gitlab/${gitlab.projectPath}`,
        pathTemplate,
        ...syncConfig,
      },
    },
  });
  expect(saved.status(), await saved.text()).toBe(200);
  return { page, identity, project, gitlab };
}
