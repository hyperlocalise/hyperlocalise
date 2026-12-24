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

import { and, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { githubIntegrationRowMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/github-integration-row.messages";
import { integrationRowMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/integration-row.messages";
import { repositoryAutomationSettingsActionMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/repository-automation-settings-action.messages";
import { repositoryAutomationSettingsPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/repository-automation-settings-panel.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl } from "../constants";
import { waitForDone } from "./done-mark";
import type { EmulatorIdentity } from "./emulator-identity";
import { openIntegrations } from "./pipes-fixture";
import { uiText } from "./ui-text";

/** docker/github-mock-e2e/server.mjs, published on the host: GitHub itself, and the test controls. */
const GITHUB_MOCK_URL = process.env.E2E_GITHUB_MOCK_URL ?? "http://localhost:4140";
/** Where the app sends the browser to install the GitHub App, whose name follows. */
const INSTALL_URL = "https://github.com/apps/";
const UI_TIMEOUT = 30_000;
/** A run clones the repository twice, and may wait for another one's turn. */
const SYNC_WORK = { timeout: 180_000, interval: 1_000 };

export type GithubRepository = { account: string; id: string; fullName: string };

/** An event GitHub sent to the app, and what the app answered. */
export type GithubDelivery = {
  id: string;
  event: string;
  body: string;
  signature: string;
  status: number | null;
  response: string | null;
};

export type GithubPullRequest = {
  number: number;
  title: string;
  body: string;
  state: "open" | "closed";
  merged: boolean;
  head: string;
  base: string;
  author: string;
};

/** What the app answers to a push it looked at. */
type PushAnswer = {
  ignored: boolean;
  automation?: { outcome: "enqueued" | "skipped"; jobId: string; skipReason?: string };
};

/** Calls a control of the GitHub mock. With a body it changes something. */
export async function callGithub<T>(
  path: string,
  body?: unknown,
  method: "GET" | "POST" | "PATCH" = body === undefined ? "GET" : "POST",
): Promise<T> {
  const response = await fetch(new URL(`/_e2e/${path}`, GITHUB_MOCK_URL), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  expect(response.ok, `${path}: ${response.status}`).toBe(true);
  return (await response.json()) as T;
}

/**
 * Makes a GitHub organization with these repositories, by name. The app is not installed there. The
 * files were committed at `date`, or just now.
 */
export async function createGithubRepositories(
  files: Record<string, Record<string, string>>,
  date?: Date,
): Promise<GithubRepository[]> {
  const account = `harbour-${randomUUID().slice(0, 8)}`;
  const { repositories } = await callGithub<{ repositories: { id: string; fullName: string }[] }>(
    "accounts",
    {
      login: account,
      repositories: Object.entries(files).map(([name, content]) => ({
        name,
        files: content,
        date,
      })),
    },
  );
  return repositories.map((repository) => ({ account, ...repository }));
}

/** Makes a GitHub organization with one repository. The app is not installed there. */
export async function createGithubRepository(
  files: Record<string, string>,
  date?: Date,
): Promise<GithubRepository> {
  const [repository] = await createGithubRepositories({ shop: files }, date);
  return repository!;
}

/** GitHub's row on the Integrations page, with the button that connects it. */
export function githubRow(page: Page) {
  const row = page
    .getByTestId("integration-row")
    .filter({ has: page.getByText(uiText(githubIntegrationRowMessages.name), { exact: true }) });
  return {
    row,
    connect: row.getByRole("button", { name: uiText(integrationRowMessages.connect) }),
  };
}

/**
 * Installs the GitHub App on the repository's account from the Integrations page, and waits until
 * the page says so. The browser is outside the stack, where github.com is the real site, so the
 * install page is sent to the mock.
 */
export async function connectGithub(
  page: Page,
  identity: EmulatorIdentity,
  repository: GithubRepository,
) {
  const isInstallPage = (url: URL) =>
    url.href.startsWith(INSTALL_URL) && url.pathname.endsWith("/installations/new");
  await page.route(isInstallPage, (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    // A person picks the account on GitHub's own page. The mock takes it from here instead.
    searchParams.set("account", repository.account);
    const location = new URL(`${pathname}?${searchParams}`, GITHUB_MOCK_URL).toString();
    return route.fulfill({ status: 302, headers: { location } });
  });
  try {
    await openIntegrations(page, identity);
    await githubRow(page).connect.click({ timeout: UI_TIMEOUT });
    await waitForDone(page, doneMarkMessages.connected);
  } finally {
    await page.unroute(isInstallPage);
  }
}

/** Turns the repositories on in GitHub's row, which is open after connecting. */
export async function enableGithubRepositories(page: Page, repositories: GithubRepository[]) {
  const { row } = githubRow(page);
  for (const { fullName: repositoryFullName } of repositories) {
    await row
      .getByRole("checkbox", {
        name: uiText(githubIntegrationRowMessages.enableRepositoryAriaLabel, {
          repositoryFullName,
        }),
      })
      .check({ timeout: UI_TIMEOUT });
  }
  await row
    .getByRole("button", {
      name: uiText(githubIntegrationRowMessages.enableSelected, { count: repositories.length }),
      exact: true,
    })
    .click();
  await waitForDone(page, doneMarkMessages.saved);
}

export async function enableGithubRepository(page: Page, repository: GithubRepository) {
  await enableGithubRepositories(page, [repository]);
}

/** Opens a repository's sync settings from GitHub's row on the Integrations page. */
async function openGithubSyncSettings(page: Page) {
  await githubRow(page)
    .row.getByRole("button", {
      name: uiText(repositoryAutomationSettingsActionMessages.automationButton),
      exact: true,
    })
    .click({ timeout: UI_TIMEOUT });
  const settings = page.getByRole("dialog", {
    name: uiText(repositoryAutomationSettingsActionMessages.sheetTitle),
  });
  return settings;
}

/** Starts a run on each push to `main` and to these branches, and saves the settings. */
async function saveGithubPushTrigger(page: Page, settings: Locator, branches: string[] = []) {
  const messages = repositoryAutomationSettingsPanelMessages;
  await settings.getByRole("button", { name: uiText(messages.triggerOnPush), exact: true }).click();
  // A push trigger starts with `main`, and shows a button that takes it out.
  await settings
    .getByRole("button", {
      name: uiText(messages.removeBranchPatternAriaLabel, { branch: "main" }),
      exact: true,
    })
    .waitFor({ state: "visible" });
  for (const branch of branches) {
    await settings.getByLabel(uiText(messages.branchPatternsLabel), { exact: true }).fill(branch);
    await settings
      .getByRole("button", { name: uiText(messages.addBranchPattern), exact: true })
      .click();
  }
  await settings.getByRole("button", { name: uiText(messages.saveSettings), exact: true }).click();
  await waitForDone(page, doneMarkMessages.saved);
}

/**
 * Has every push to `main` send source files to this project and bring its translations back, in
 * the settings that open from the repository's row. The repository must be on.
 */
export async function setUpGithubSync(page: Page, projectName: string) {
  const messages = repositoryAutomationSettingsPanelMessages;
  const settings = await openGithubSyncSettings(page);
  for (const label of [messages.pushSourceLabel, messages.pullTranslationsLabel]) {
    await settings
      .getByRole("switch", { name: uiText(label), exact: true })
      .click({ timeout: UI_TIMEOUT });
    // Each switch adds its own project list below it, so the last one belongs to this switch.
    await settings
      .getByRole("combobox", { name: uiText(messages.hyperlocaliseProjectLabel), exact: true })
      .last()
      .click();
    await page.getByRole("option", { name: projectName, exact: true }).click();
  }
  await saveGithubPushTrigger(page, settings);
}

/** Turns on the localization check of the commits pushed to `main` and to these branches. */
export async function setUpGithubValidation(page: Page, branches: string[]) {
  const settings = await openGithubSyncSettings(page);
  await settings
    .getByRole("switch", {
      name: uiText(repositoryAutomationSettingsPanelMessages.validationLabel),
      exact: true,
    })
    .click({ timeout: UI_TIMEOUT });
  await saveGithubPushTrigger(page, settings, branches);
}

/** Commits as a colleague and pushes. Returns the commit and the push event GitHub sent for it. */
export async function pushToGithub(
  repository: GithubRepository,
  files: Record<string, string>,
  branch = "main",
) {
  const { commit, deliveries } = await callGithub<{
    commit: string;
    deliveries: GithubDelivery[];
  }>(`repositories/${repository.fullName}/commits`, { branch, message: "Update", files });
  return { commit, deliveries };
}

/** Merges a pull request as a reviewer. Returns the events GitHub sent for it, the push first. */
export async function mergeGithubPullRequest(repository: GithubRepository, number: number) {
  return callGithub<{ commit: string; deliveries: GithubDelivery[] }>(
    `repositories/${repository.fullName}/pulls/${number}/merge`,
    {},
  );
}

/** Sends an event again, as the button on GitHub does. */
export async function redeliverGithubEvent(delivery: GithubDelivery) {
  return callGithub<GithubDelivery>(`deliveries/${delivery.id}/redeliver`, {});
}

/** Sends the app a copy of an event with another signature, as someone without the secret would. */
export async function sendForgedGithubEvent(delivery: GithubDelivery, signature: string) {
  return fetch(e2eUrl("/api/webhooks/github"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-GitHub-Delivery": randomUUID(),
      "X-GitHub-Event": delivery.event,
      "X-Hub-Signature-256": signature,
    },
    body: delivery.body,
  });
}

export async function readGithubPullRequests(repository: GithubRepository) {
  const { pullRequests } = await callGithub<{ pullRequests: GithubPullRequest[] }>(
    `repositories/${repository.fullName}`,
  );
  return pullRequests;
}

/** Every file on a branch, as text by path. */
export async function readGithubFiles(repository: GithubRepository, branch = "main") {
  const { files } = await callGithub<{ files: Record<string, string> }>(
    `repositories/${repository.fullName}/files?${new URLSearchParams({ ref: branch })}`,
  );
  return files;
}

/** What the app answered to a push event. */
export function pushAnswer(delivery: GithubDelivery | undefined) {
  expect(delivery).toMatchObject({ event: "push", status: 200 });
  return JSON.parse(delivery!.response!) as PushAnswer;
}

/** The runs the repository's pushes to this branch asked for, skipped ones too. */
export async function readGithubSyncRuns(repository: GithubRepository, branch: string) {
  return db
    .select({
      id: schema.githubRepositoryAutomationJobs.id,
      status: schema.githubRepositoryAutomationJobs.status,
      skipReason: schema.githubRepositoryAutomationJobs.skipReason,
      commitAfter: schema.githubRepositoryAutomationJobs.commitAfter,
    })
    .from(schema.githubRepositoryAutomationJobs)
    .where(
      and(
        eq(schema.githubRepositoryAutomationJobs.githubRepositoryId, repository.id),
        eq(schema.githubRepositoryAutomationJobs.triggerBranch, branch),
      ),
    )
    .orderBy(schema.githubRepositoryAutomationJobs.createdAt);
}

/** Waits until the run a push started has ended without an error, and returns how. */
export async function waitForGithubSync(delivery: GithubDelivery | undefined) {
  const answer = pushAnswer(delivery);
  expect(answer).toMatchObject({ ignored: false, automation: { outcome: "enqueued" } });
  return vi.waitFor(async () => {
    const [run] = await db
      .select({
        status: schema.githubRepositoryAutomationJobs.status,
        skipReason: schema.githubRepositoryAutomationJobs.skipReason,
        lastError: schema.githubRepositoryAutomationJobs.lastError,
        summary: schema.githubRepositoryAutomationJobs.resultSummary,
      })
      .from(schema.githubRepositoryAutomationJobs)
      .where(eq(schema.githubRepositoryAutomationJobs.id, answer.automation!.jobId));
    expect(run).toMatchObject({
      status: expect.stringMatching(/^(succeeded|skipped)$/),
      lastError: null,
    });
    return run!;
  }, SYNC_WORK);
}

/** Waits for the localization check a push started, and reads what it said about each commit. */
export async function waitForGithubValidation(delivery: GithubDelivery | undefined) {
  const answer = pushAnswer(delivery);
  expect(answer).toMatchObject({ ignored: false, automation: { outcome: "enqueued" } });
  const { jobId } = answer.automation!;
  const run = await vi.waitFor(async () => {
    const [job] = await db
      .select({
        status: schema.githubRepositoryAutomationJobs.status,
        lastError: schema.githubRepositoryAutomationJobs.lastError,
        completedAt: schema.githubRepositoryAutomationJobs.completedAt,
      })
      .from(schema.githubRepositoryAutomationJobs)
      .where(eq(schema.githubRepositoryAutomationJobs.id, jobId));
    expect(job?.completedAt).toBeInstanceOf(Date);
    return { status: job!.status, lastError: job!.lastError };
  }, SYNC_WORK);
  const commits = await db
    .select({
      commitSha: schema.githubRepositoryAutomationCommitResults.commitSha,
      parentCommitSha: schema.githubRepositoryAutomationCommitResults.parentCommitSha,
      status: schema.githubRepositoryAutomationCommitResults.status,
      skipReason: schema.githubRepositoryAutomationCommitResults.skipReason,
      changedPaths: schema.githubRepositoryAutomationCommitResults.changedPaths,
      report: schema.githubRepositoryAutomationCommitResults.hlCheckReport,
    })
    .from(schema.githubRepositoryAutomationCommitResults)
    .where(eq(schema.githubRepositoryAutomationCommitResults.jobId, jobId))
    .orderBy(schema.githubRepositoryAutomationCommitResults.createdAt);
  return { ...run, commits };
}
