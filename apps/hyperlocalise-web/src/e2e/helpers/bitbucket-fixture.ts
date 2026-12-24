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

import { bitbucketConnectionPanelMessages as connectionMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/bitbucket-connection-panel.messages";
import { BITBUCKET_PIPES_SLUG } from "@/lib/bitbucket/constants";

import { loginAsAdmin } from "../fixtures/browser";
import {
  contentSyncUrl,
  PATH_TEMPLATE,
  REPOSITORY_FOLDER,
  type RepositoryFiles,
  type SyncWorld,
} from "./content-sync-fixture";
import { emulatorRequest } from "./emulator-client";
import type { EmulatorIdentity } from "./emulator-identity";
import { provisionNativeProjectFixture } from "./issue-sheet-fixture";
import { gatewayRequests } from "./mock-gateway";
import { allowInSignInWindow, integrationRow, openIntegrations } from "./pipes-fixture";
import { uiText } from "./ui-text";

/** The test controls of docker/bitbucket-mock-e2e/server.mjs, published on the host. */
const BITBUCKET_MOCK_URL = process.env.E2E_BITBUCKET_MOCK_URL ?? "http://localhost:4250";
/** Where the app and go-svc find Bitbucket. Inside the stack, the mock gateway answers there. */
const BITBUCKET_API_HOST = "api.bitbucket.org";
const UI_TIMEOUT = 30_000;
/** Time for Bitbucket to call the app after a push. */
const DELIVERY = { timeout: 30_000, interval: 500 };

/** What an account may do in a repository. Each one allows what the ones before it allow. */
type Permission = "read" | "write" | "admin";

/** A Bitbucket account, the token that the app gets for it, and the repository of the test. */
export type BitbucketAccount = { token: string; username: string; repository: string };

export type BitbucketPullRequest = {
  id: number;
  title: string;
  state: "OPEN" | "MERGED" | "DECLINED";
  source: { branch: { name: string }; commit: { hash: string } };
  destination: { branch: { name: string } };
  links: { html: { href: string } };
};

export type BitbucketRepository = {
  uuid: string;
  /** The last commit of each branch. */
  branches: Record<string, string>;
  pullRequests: BitbucketPullRequest[];
  hooks: { uuid: string; url: string; events: string[] }[];
  /** Each push event sent to a webhook, and what the app answered. */
  deliveries: { hook: string; branch: string; status: number }[];
};

/** A project that syncs with Bitbucket, and the person signed in as its admin. */
export type BitbucketSyncWorld = SyncWorld & {
  identity: EmulatorIdentity;
  bitbucket: BitbucketAccount;
};

async function bitbucketMock(path: string, method = "GET", body?: unknown) {
  const response = await fetch(new URL(path, BITBUCKET_MOCK_URL), {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  expect(response.ok, `${method} ${path}: ${response.status} ${text}`).toBe(true);
  return text ? (JSON.parse(text) as unknown) : undefined;
}

function repositoryControl({ repository }: BitbucketAccount, path = "") {
  return `/repositories/${encodeURIComponent(repository)}${path}`;
}

/** Makes a Bitbucket repository with these files on `main`, and an account that can reach it. */
export async function createBitbucketRepository(
  files: RepositoryFiles,
  { permission = "write" }: { permission?: Permission } = {},
): Promise<BitbucketAccount> {
  const suffix = randomUUID().slice(0, 8);
  const account = newAccount(`harbour-${suffix}/storefront`);
  await bitbucketMock(`/tokens/${account.token}`, "PUT", {
    username: account.username,
    repositories: [
      { path: account.repository, permission, files },
      // Another workspace of the same account.
      { path: `lighthouse-${suffix}/website`, files: { "README.md": "# Website\n" } },
    ],
  });
  return account;
}

/** Another account that can reach the repository, such as a colleague's. */
export async function addBitbucketAccount({
  repository,
}: BitbucketAccount): Promise<BitbucketAccount> {
  const account = newAccount(repository);
  await bitbucketMock(`/tokens/${account.token}`, "PUT", {
    username: account.username,
    repositories: [{ path: repository }],
  });
  return account;
}

function newAccount(repository: string): BitbucketAccount {
  const id = randomUUID();
  return { token: `bitbucket-${id}`, username: `sync-${id.slice(0, 8)}`, repository };
}

/**
 * How Bitbucket answers this account from now on. "expired" refuses it, "down" is an outage. "held"
 * lets the calls that list or read files wait until the next mode. The app gives up on a call after
 * 15 seconds.
 */
export async function setBitbucketMode(
  { token }: BitbucketAccount,
  mode: "normal" | "expired" | "down" | "held",
) {
  await bitbucketMock(`/tokens/${token}/mode`, "PUT", { mode });
}

export async function readBitbucketRepository(account: BitbucketAccount) {
  return (await bitbucketMock(repositoryControl(account))) as BitbucketRepository;
}

/** Every file of the repository on a branch or commit. */
export async function readBitbucketFiles(account: BitbucketAccount, ref = "main") {
  const query = new URLSearchParams({ ref });
  const answer = await bitbucketMock(repositoryControl(account, `/files?${query}`));
  return (answer as { files: RepositoryFiles }).files;
}

/** Pushes a commit, as a colleague, and waits until the app has answered each webhook. */
export async function pushToBitbucket(
  account: BitbucketAccount,
  files: RepositoryFiles,
  branch = "main",
) {
  const { hooks, deliveries } = await readBitbucketRepository(account);
  await bitbucketMock(repositoryControl(account, "/commits"), "POST", { branch, files });
  return vi.waitFor(async () => {
    const sent = (await readBitbucketRepository(account)).deliveries.slice(deliveries.length);
    expect(sent).toHaveLength(hooks.length);
    return sent.map(({ status }) => status);
  }, DELIVERY);
}

/** Sends the app a push event signed with a secret that is not the webhook's. */
export async function forgeBitbucketPush(account: BitbucketAccount) {
  const answer = await bitbucketMock(repositoryControl(account, "/deliveries"), "POST", {
    secret: `forged-${randomUUID()}`,
  });
  return (answer as { status: number }).status;
}

/** Another repository takes the path of this one, as after a rename. */
export async function replaceBitbucketRepository(
  account: BitbucketAccount,
  files: RepositoryFiles,
) {
  await bitbucketMock(repositoryControl(account, "/replace"), "POST", { files });
}

/** Merges or declines a pull request, as a reviewer in Bitbucket. */
export async function reviewPullRequest(
  account: BitbucketAccount,
  id: number,
  action: "merge" | "decline",
) {
  await bitbucketMock(repositoryControl(account, `/pullrequests/${id}/${action}`), "POST");
}

/** The calls with this account's token, oldest first. */
export function bitbucketCalls({ token }: BitbucketAccount) {
  return gatewayRequests(BITBUCKET_API_HOST, token);
}

/** Waits until a held sync asks for files, so it has read which commit its branch is at. */
export async function waitForHeldSync(account: BitbucketAccount) {
  await vi.waitFor(async () => {
    const waiting = (await bitbucketCalls(account)).filter(({ status }) => status === null);
    expect(waiting.map(({ path }) => path)).toContainEqual(expect.stringContaining("/src/"));
  }, DELIVERY);
}

/** The calls that asked Bitbucket to change something. */
export async function bitbucketWrites(account: BitbucketAccount) {
  return (await bitbucketCalls(account)).filter(({ method }) => method !== "GET");
}

/** Bitbucket's row on the Integrations page, which must be open. */
export function bitbucketRow(page: Page) {
  return integrationRow(page, BITBUCKET_PIPES_SLUG);
}

/**
 * Connects the workspace to Bitbucket on the Integrations page, as an admin does. WorkOS's emulator
 * has no Bitbucket to sign in to, so it is then told which token the sign-in gave.
 */
export async function connectBitbucket(
  page: Page,
  identity: EmulatorIdentity,
  bitbucket: BitbucketAccount,
) {
  await openIntegrations(page, identity);
  const { row, connect, manage } = bitbucketRow(page);
  await allowInSignInWindow(page, connect);
  await manage.waitFor({ state: "visible", timeout: UI_TIMEOUT });
  await saveBitbucketAccount("PUT", identity, bitbucket);
  await openIntegrations(page, identity);
  await row
    .getByText(uiText(connectionMessages.connectedAsDescription, { account: bitbucket.username }))
    .waitFor({ state: "visible", timeout: UI_TIMEOUT });
}

/** The workspace's Bitbucket account in WorkOS, connected by this person. */
async function saveBitbucketAccount(
  method: "POST" | "PUT",
  identity: EmulatorIdentity,
  { token, username }: BitbucketAccount,
) {
  await emulatorRequest(
    method,
    `/organizations/${identity.workosOrganizationId}/connected_accounts/${BITBUCKET_PIPES_SLUG}`,
    { user_id: identity.workosUserId, access_token: token, account_display_name: username },
  );
}

/** Where a sync puts the files of the repository's folder in the project, by default. */
export function syncedPath({ repository }: BitbucketAccount, filename: string) {
  return `bitbucket/${repository}/${filename}`;
}

/**
 * Signs in as an admin with a project from English to French that syncs with a new Bitbucket
 * repository. It saves the connection and the settings with calls. To test the pages, use
 * `connectBitbucket` and `setUpSync`.
 */
export async function provisionBitbucketSync(
  page: Page,
  files: RepositoryFiles,
  options?: { permission?: Permission },
): Promise<BitbucketSyncWorld> {
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Bitbucket sync");
  const bitbucket = await createBitbucketRepository(files, options);
  await saveBitbucketAccount("POST", identity, bitbucket);
  const saved = await page.request.put(contentSyncUrl(project), {
    data: {
      schedule: "manual",
      syncConfig: {
        provider: "bitbucket",
        connectionId: (await readBitbucketRepository(bitbucket)).uuid,
        resourceKey: bitbucket.repository,
        providerFolder: REPOSITORY_FOLDER,
        projectFolder: `bitbucket/${bitbucket.repository}`,
        pathTemplate: PATH_TEMPLATE,
      },
    },
  });
  expect(saved.status(), await saved.text()).toBe(200);
  return { page, identity, project, bitbucket };
}
