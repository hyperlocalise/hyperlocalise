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
 * HL-2026: the GitHub bot reviews the translations of a pull request, and answers people who mention
 * it. docker/github-mock-e2e stands in for GitHub, where the comments are read, and
 * docker/ai-mock-e2e for the reviewer: it finds the added texts that have an unclosed `{`.
 */
import { describe, expect, it } from "vite-plus/test";

import { githubAutoReviewCardMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/github-auto-review-card.messages";

import { e2eUrl } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import {
  connectGithub,
  createGithubRepository,
  enableGithubRepository,
  redeliverGithubEvent,
  sendForgedGithubEvent,
} from "../helpers/github-fixture";
import {
  addGithubPerson,
  changeGithubPullRequest,
  commentOnGithub,
  commitToGithubPullRequest,
  GITHUB_BOT,
  openGithubPullRequest,
  readBotComments,
  readGithubComments,
  readGithubRequests,
  setAutoReview,
  waitForBotComments,
  waitForGithubReview,
} from "../helpers/github-review-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 600_000;
const SOURCE_PATH = "locales/en-US.json";
const TRANSLATION_PATH = "locales/fr-FR.json";
const SOURCE = { greeting: "Welcome aboard, {name}", cart: "Your cart" };
const CORRECT = { greeting: "Bienvenue à bord, {name}", cart: "Votre panier" };
const BROKEN = { greeting: "Bienvenue à bord, {name", cart: "Votre panier" };
const REVIEWING = "Reviewing this pull request for localisation issues.";
const ONE_FINDING = "**Issues found**: 1 high priority";
const NO_FINDINGS = "**Issues found**: 0 high priority";

function jsonFile(strings: Record<string, string>) {
  return `${JSON.stringify(strings, null, 2)}\n`;
}

const translation = (strings: Record<string, string>) => ({
  [TRANSLATION_PATH]: jsonFile(strings),
});

/** A workspace with a connected repository, and a developer who may write to it. */
async function provisionReviewedRepository() {
  const page = getE2ePage();
  const admin = await loginAsAdmin(page);
  const repository = await createGithubRepository({
    [SOURCE_PATH]: jsonFile(SOURCE),
    "src/cart.tsx": "export const title = 1;\n",
  });
  await connectGithub(page, admin, repository);
  await enableGithubRepository(page, repository);
  const developer = await addGithubPerson(repository, { role: "write" });
  return { page, admin, repository, developer };
}

describe("GitHub pull request reviews", () => {
  useE2eBrowser();

  // @journey connect.github.review
  it(
    "reviews a new pull request and each commit after it in one comment, until Auto-review is off",
    async () => {
      const { page, admin, repository, developer } = await provisionReviewedRepository();
      const additionalPrompt = `Use the polite form (${repository.account}).`;
      await setAutoReview(page, admin, { enabled: true, repository, additionalPrompt });

      const opened = await openGithubPullRequest(repository, {
        author: developer,
        branch: "french",
        files: translation(BROKEN),
      });
      const first = await waitForGithubReview(repository, opened.number, ONE_FINDING);
      expect(first.author).toBe(GITHUB_BOT);
      // The file and line are those of the pull request.
      expect(first.body).toContain(`\`greeting\` · \`${TRANSLATION_PATH}:2\``);
      expect(first.body).toContain("Close the placeholder");
      await expect(readGithubRequests(repository, opened.number)).resolves.toEqual([
        { kind: "auto_review", status: "enqueued", commentId: "0", scope: opened.commit },
      ]);
      // The workspace's own instructions reach the reviewer.
      await expect(aiRequestsWithText(additionalPrompt)).resolves.toEqual([
        expect.objectContaining({ service: "gateway", status: 200 }),
      ]);

      // The next commit corrects it, so the same comment no longer has the finding.
      const corrected = await commitToGithubPullRequest(
        repository,
        opened.number,
        translation(CORRECT),
      );
      const second = await waitForGithubReview(repository, opened.number, NO_FINDINGS);
      expect(second.id).toBe(first.id);
      expect(second.body).not.toContain("Close the placeholder");
      expect(second.body).toContain("`greeting`");
      await expect(readBotComments(repository, opened.number)).resolves.toHaveLength(1);
      const requests = await readGithubRequests(repository, opened.number);
      expect(requests.map(({ scope }) => scope)).toEqual([opened.commit, corrected.commit]);

      await setAutoReview(page, admin, { enabled: false });
      await page
        .getByRole("region", { name: uiText(githubAutoReviewCardMessages.rowTitle), exact: true })
        .getByText(uiText(githubAutoReviewCardMessages.stateOff), { exact: true })
        .waitFor({ state: "visible" });
      const unreviewed = await openGithubPullRequest(repository, {
        author: developer,
        branch: "french-again",
        files: translation(BROKEN),
      });
      // The app has answered the event, and took on no work for it.
      expect(unreviewed.deliveries.map(({ event, status }) => [event, status])).toEqual([
        ["push", 200],
        ["pull_request", 200],
      ]);
      await expect(readGithubRequests(repository, unreviewed.number)).resolves.toEqual([]);
      await expect(readBotComments(repository, unreviewed.number)).resolves.toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.github.review.which
  it(
    "leaves out drafts and changes without translations, and reviews a fork and a closed pull request",
    async () => {
      const { page, admin, repository, developer } = await provisionReviewedRepository();
      const outsider = await addGithubPerson(repository);
      await setAutoReview(page, admin, { enabled: true, repository });

      const code = await openGithubPullRequest(repository, {
        author: developer,
        branch: "cart",
        files: { "src/cart.tsx": "export const title = 2;\n" },
      });
      await expect(readGithubRequests(repository, code.number)).resolves.toEqual([]);
      await expect(readBotComments(repository, code.number)).resolves.toEqual([]);

      const draft = await openGithubPullRequest(repository, {
        author: developer,
        branch: "draft",
        files: translation(BROKEN),
        draft: true,
      });
      await expect(readGithubRequests(repository, draft.number)).resolves.toEqual([]);
      await expect(readBotComments(repository, draft.number)).resolves.toEqual([]);
      await changeGithubPullRequest(repository, draft.number, { draft: false });
      await waitForGithubReview(repository, draft.number, ONE_FINDING);

      // Its commit is in the author's copy, which the app is not installed on.
      const fork = await openGithubPullRequest(repository, {
        author: outsider,
        branch: "main",
        files: translation(BROKEN),
        fork: true,
      });
      expect(fork.deliveries.map(({ event }) => event)).toEqual(["pull_request"]);
      await waitForGithubReview(repository, fork.number, ONE_FINDING);

      // Closed while the bot reads it. The review still ends, and closing starts no other one.
      const closed = await openGithubPullRequest(repository, {
        author: developer,
        branch: "closed",
        files: translation(BROKEN),
      });
      await changeGithubPullRequest(repository, closed.number, { state: "closed" });
      await waitForGithubReview(repository, closed.number, ONE_FINDING);
      await expect(readGithubRequests(repository, closed.number)).resolves.toHaveLength(1);

      // GitHub can send an event twice, and anyone can send a forged one.
      const event = fork.deliveries[0]!;
      const again = await redeliverGithubEvent(event);
      expect(again.status).toBe(200);
      const forged = await sendForgedGithubEvent(
        { ...event, body: event.body.replaceAll(fork.commit, "f".repeat(40)) },
        event.signature,
      );
      expect(forged.status).toBe(401);
      await expect(readGithubRequests(repository, fork.number)).resolves.toEqual([
        expect.objectContaining({ scope: fork.commit }),
      ]);
      await expect(readBotComments(repository, fork.number)).resolves.toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.github.commands > connect.github.commands.people
  it(
    "reviews and answers where a developer asks, and does nothing for others",
    async () => {
      const { repository, developer } = await provisionReviewedRepository();
      const reader = await addGithubPerson(repository, { role: "read" });
      const outsider = await addGithubPerson(repository);
      const robot = await addGithubPerson(repository, { role: "write", bot: true });
      const { number, commit } = await openGithubPullRequest(repository, {
        author: developer,
        branch: "french",
        files: translation(BROKEN),
      });

      // Auto-review was never on, so the bot waits until it is asked.
      await expect(readBotComments(repository, number)).resolves.toEqual([]);
      const refusal =
        "I can only run `@hyperlocalise` commands for repository collaborators with write access.";
      for (const author of [reader, outsider]) {
        await commentOnGithub(repository, number, { author, body: "@hyperlocalise review" });
      }
      const refused = await waitForBotComments(repository, number, 2);
      expect(refused.map(({ body }) => body)).toEqual([refusal, refusal]);
      // Another bot gets no answer either, or the two could talk forever.
      await commentOnGithub(repository, number, { author: robot, body: "@hyperlocalise review" });
      await commentOnGithub(repository, number, { author: developer, body: "Looks good to me" });
      await expect(readGithubRequests(repository, number)).resolves.toEqual([]);

      const asked = await commentOnGithub(repository, number, {
        author: developer,
        body: "@hyperlocalise review please",
      });
      await waitForGithubReview(repository, number, ONE_FINDING);
      // GitHub sends the same comment twice.
      await redeliverGithubEvent(asked.delivery);
      await expect(readGithubRequests(repository, number)).resolves.toEqual([
        { kind: "review", status: "enqueued", commentId: String(asked.id), scope: commit },
      ]);

      await commentOnGithub(repository, number, { author: developer, body: "@hyperlocalise fix" });
      const answers = await waitForBotComments(repository, number, 5);
      // The review can be posted before the bot says that it is queued.
      expect(answers.map(({ body }) => body)).toEqual(
        expect.arrayContaining([
          "Queued a localisation review for this pull request.",
          expect.stringContaining(ONE_FINDING),
          expect.stringContaining("The `@hyperlocalise fix` command is not available right now."),
        ]),
      );

      // A question on a line of the change is answered below it, from the files of the pull request.
      const question = await commentOnGithub(repository, number, {
        author: developer,
        body: '@hyperlocalise where else do we say "Votre panier"?',
        path: TRANSLATION_PATH,
        line: 3,
      });
      const replies = (await waitForBotComments(repository, number, 7)).slice(5);
      expect(replies).toEqual([
        expect.objectContaining({
          inReplyTo: question.id,
          body: expect.stringContaining("Queued your repository workflow."),
        }),
        expect.objectContaining({
          inReplyTo: question.id,
          body: `"Votre panier" is in \`${TRANSLATION_PATH}:3\`.`,
        }),
      ]);
      const asking = (await readGithubComments(repository, number)).find(
        ({ id, path }) => id === question.id && path === TRANSLATION_PATH,
      );
      expect(asking?.reactions).toEqual([{ content: "eyes", login: GITHUB_BOT }]);
      await expect(readGithubRequests(repository, number)).resolves.toEqual([
        expect.objectContaining({ kind: "review" }),
        expect.objectContaining({ kind: "repository", commentId: String(question.id) }),
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.github.review.failed
  it(
    "says so when the AI fails, and puts the review of the next commit in its place",
    async () => {
      const { page, admin, repository, developer } = await provisionReviewedRepository();
      await setAutoReview(page, admin, { enabled: true, repository });
      const { number } = await openGithubPullRequest(repository, {
        author: developer,
        branch: "french",
        files: translation({ ...BROKEN, cart: "MOCK_AI_FAIL" }),
      });
      const failed = await waitForGithubReview(repository, number, "could not finish");
      expect(failed.body).not.toContain(REVIEWING);

      // The next commit takes out what the AI fails on.
      await commitToGithubPullRequest(repository, number, translation(BROKEN));
      const reviewed = await waitForGithubReview(repository, number, ONE_FINDING);
      expect(reviewed.id).toBe(failed.id);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.github.review.setting
  it(
    "keeps a translator from changing Auto-review",
    async () => {
      const { page, admin, repository } = await provisionReviewedRepository();
      await setAutoReview(page, admin, { enabled: true, repository });
      const settingsUrl = e2eUrl(
        `/api/orgs/${admin.organizationSlug}/automations/github-auto-review`,
      );
      const before = await (await page.request.get(settingsUrl)).json();
      expect(before).toMatchObject({ autoReview: { enabled: true } });

      const translator = await provisionWorkspaceMember(admin, "translator");
      await loginAsIdentity(page, translator);
      const refused = await page.request.put(settingsUrl, {
        data: { enabled: false, additionalPrompt: "", githubInstallationRepositoryIds: [] },
      });
      expect(refused.status()).toBe(403);

      await loginAsIdentity(page, admin);
      await expect((await page.request.get(settingsUrl)).json()).resolves.toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );
});
