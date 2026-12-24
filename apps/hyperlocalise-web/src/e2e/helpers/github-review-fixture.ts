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
import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { githubAutoReviewCardMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/github-auto-review-card.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { openPage } from "../fixtures/browser";
import { toast } from "./bilingual-files";
import type { EmulatorIdentity } from "./emulator-identity";
import { callGithub, type GithubDelivery, type GithubRepository } from "./github-fixture";
import { uiPattern, uiText } from "./ui-text";

const UI_TIMEOUT = 30_000;
/** A review clones the repository and asks the AI. A failed one tries three more times. */
const REVIEW_WORK = { timeout: 120_000, interval: 500 };
/** The app's own account on GitHub. */
export const GITHUB_BOT = "hyperlocalise-e2e[bot]";

type GithubRole = "admin" | "maintain" | "write" | "triage" | "read";

type GithubComment = {
  id: number;
  author: string;
  body: string;
  path: string | null;
  line: number | null;
  inReplyTo: number | null;
  reactions: { content: string; login: string }[];
};

/** Turns Auto-review on for this repository, or off, on the Automations page. */
export async function setAutoReview(
  page: Page,
  identity: EmulatorIdentity,
  input: { enabled: boolean; repository?: GithubRepository; additionalPrompt?: string },
) {
  const messages = githubAutoReviewCardMessages;
  await openPage(
    page,
    organizationPath(identity.organizationSlug, "/automations"),
    "page-automations",
  );
  await page
    .getByRole("region", { name: uiText(messages.rowTitle), exact: true })
    .getByRole("button", { name: uiText(messages.configure), exact: true })
    .click({ timeout: UI_TIMEOUT });
  const settings = page.getByRole("dialog", { name: uiText(messages.title), exact: true });
  await settings
    .getByRole("switch", { name: uiText(messages.enabledLabel), exact: true })
    .setChecked(input.enabled, { timeout: UI_TIMEOUT });
  if (input.repository) {
    await settings
      .getByRole("checkbox", { name: input.repository.fullName, exact: true })
      .check({ timeout: UI_TIMEOUT });
  }
  if (input.additionalPrompt !== undefined) {
    await settings
      .getByLabel(uiText(messages.additionalPromptLabel), { exact: true })
      .fill(input.additionalPrompt);
  }
  await settings.getByRole("button", { name: uiText(messages.save), exact: true }).click();
  await toast(page, uiPattern(messages.saveSuccess)).waitFor({
    state: "visible",
    timeout: UI_TIMEOUT,
  });
}

/** Makes a person or bot on GitHub, with this role on the repository or none. */
export async function addGithubPerson(
  repository: GithubRepository,
  input: { role?: GithubRole; bot?: boolean } = {},
) {
  const name = `${repository.account}-${input.bot ? "robot" : (input.role ?? "outsider")}`;
  const login = input.bot ? `${name}[bot]` : name;
  await callGithub(`repositories/${repository.fullName}/people`, {
    login,
    permission: input.role ?? null,
    bot: input.bot ?? false,
  });
  return login;
}

/** Opens a pull request to the default branch, with one commit. */
export async function openGithubPullRequest(
  repository: GithubRepository,
  input: {
    author: string;
    branch: string;
    files: Record<string, string>;
    draft?: boolean;
    /** The branch is in the author's own copy of the repository. */
    fork?: boolean;
  },
) {
  return callGithub<{ number: number; commit: string; deliveries: GithubDelivery[] }>(
    `repositories/${repository.fullName}/pulls`,
    { title: `Change ${input.branch}`, ...input },
  );
}

export async function commitToGithubPullRequest(
  repository: GithubRepository,
  number: number,
  files: Record<string, string>,
) {
  return callGithub<{ commit: string; deliveries: GithubDelivery[] }>(
    `repositories/${repository.fullName}/pulls/${number}/commits`,
    { files },
  );
}

/** Closes a pull request without merging it, reopens it, or marks it ready for review. */
export async function changeGithubPullRequest(
  repository: GithubRepository,
  number: number,
  change: { state?: "open" | "closed"; draft?: boolean },
) {
  return callGithub<{ deliveries: GithubDelivery[] }>(
    `repositories/${repository.fullName}/pulls/${number}`,
    change,
    "PATCH",
  );
}

/** Comments on a pull request, or on a line of its change. */
export async function commentOnGithub(
  repository: GithubRepository,
  number: number,
  comment: { author: string; body: string; path?: string; line?: number },
) {
  const sent = await callGithub<{ id: number; deliveries: GithubDelivery[] }>(
    `repositories/${repository.fullName}/pulls/${number}/comments`,
    comment,
  );
  expect(sent.deliveries.map(({ status }) => status)).toEqual([200]);
  return { id: sent.id, delivery: sent.deliveries[0]! };
}

export async function readGithubComments(repository: GithubRepository, number: number) {
  const { comments } = await callGithub<{ comments: GithubComment[] }>(
    `repositories/${repository.fullName}/pulls/${number}/comments`,
  );
  return comments;
}

/** What the bot wrote on a pull request, oldest first. */
export async function readBotComments(repository: GithubRepository, number: number) {
  return (await readGithubComments(repository, number)).filter(
    ({ author }) => author === GITHUB_BOT,
  );
}

/** Waits until the bot has written this many comments, and returns them. */
export async function waitForBotComments(
  repository: GithubRepository,
  number: number,
  count: number,
) {
  return vi.waitFor(async () => {
    const comments = await readBotComments(repository, number);
    expect(comments).toHaveLength(count);
    return comments;
  }, REVIEW_WORK);
}

/** Waits until the one review comment on a pull request has this text, and returns the comment. */
export async function waitForGithubReview(
  repository: GithubRepository,
  number: number,
  text: string,
) {
  return vi.waitFor(async () => {
    const reviews = (await readBotComments(repository, number)).filter(({ body }) =>
      body.startsWith("<!-- hyperlocalise-automation:auto-review -->"),
    );
    expect(reviews).toEqual([expect.objectContaining({ body: expect.stringContaining(text) })]);
    return reviews[0]!;
  }, REVIEW_WORK);
}

/** The work the bot took on for a pull request: reviews by commit, and requests by comment. */
export async function readGithubRequests(repository: GithubRepository, number: number) {
  return db
    .select({
      kind: schema.githubAgentRequests.requestKind,
      status: schema.githubAgentRequests.status,
      commentId: schema.githubAgentRequests.commentId,
      scope: schema.githubAgentRequests.scopeKey,
    })
    .from(schema.githubAgentRequests)
    .where(
      and(
        eq(schema.githubAgentRequests.repositoryFullName, repository.fullName),
        eq(schema.githubAgentRequests.pullRequestNumber, number),
      ),
    )
    .orderBy(schema.githubAgentRequests.createdAt);
}
