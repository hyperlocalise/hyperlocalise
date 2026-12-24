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
 * HL-2027: someone who does not understand a string asks the agent in the comments of a query, and
 * reads the answer there. Each question gets one answer or a reason why there is none, with a
 * button that asks again. Find context in the editor is in string-context.e2e.ts.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { issueAgentReplyMessages as replyMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-agent-reply-status.messages";
import { issueCommentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-comment.messages";
import { issueDetailPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/[issueId]/_components/issue-detail-page-content.messages";
import { db, schema } from "@/lib/database/client";
import { AGENT_DISPLAY_NAME } from "@/lib/projects/issue-sheet/issue-comment-agent";

import { useE2eBrowser } from "../fixtures/browser";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { switchTo } from "../helpers/job-template-fixture";
import { createTeam, setProjectTeam } from "../helpers/library-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import {
  addQuery,
  openQuery,
  readComments,
  readQueryNotices,
  saveQuery,
  signInWithProject,
  type Query,
} from "../helpers/query-fixture";
import { AGENT_ANSWER, connectRepository, linkRepository } from "../helpers/string-context-fixture";
import { uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 600_000;
/** go-svc gives up on an answer that nothing has worked on for 15 minutes. */
const ABANDONED_FOR_MS = 16 * 60_000;
const ASK_AGENT = `[@${AGENT_DISPLAY_NAME}](mention:agent:hyperlocalise)`;

const unique = (text: string) => `${text} ${randomUUID().slice(0, 8)} now`;

/** A project in a workspace with agent replies, and a repository that shows `text` once. */
async function signInWithRepository(text: string) {
  const setup = await signInWithProject();
  const { page, admin, project } = setup;
  await enableWorkspaceFlag(admin.identity, "workspace-query-agent-replies");
  const repository = await connectRepository(page, admin.identity, {
    "src/cart.tsx": `export function Cart() {\n  return <h2>${text}</h2>;\n}\n`,
  });
  await linkRepository(page, project, repository);
  return setup;
}

function replyStatus(page: Page) {
  return page.getByTestId("issue-agent-reply-status");
}

/** Asks the agent in the open query's comments, by picking it from the list that @ opens. */
async function askAgent(page: Page, question: string) {
  await page.locator(".ProseMirror").last().click();
  await page.keyboard.type(`@${AGENT_DISPLAY_NAME.slice(0, 5)}`);
  await page
    .getByRole("listbox")
    .getByRole("option", { name: new RegExp(AGENT_DISPLAY_NAME) })
    .click({ timeout: UI_TIMEOUT_MS });
  await page.keyboard.type(` ${question}`);
  const response = await saveQuery(page, () =>
    page
      .getByRole("button", { name: uiText(issueCommentMessages.send), exact: true })
      .last()
      .click(),
  );
  expect(response.status()).toBe(201);
}

async function expectAnswer(page: Page, place: string) {
  await page
    .getByTestId("issue-comment")
    .filter({ hasText: AGENT_DISPLAY_NAME })
    .getByText(place, { exact: true })
    .waitFor({ state: "visible", timeout: AGENT_ANSWER.timeout });
  expect(await replyStatus(page).count()).toBe(0);
}

/** Waits until the thread says why there is no answer, and offers to ask again. */
async function expectNoAnswer(page: Page, reason: keyof typeof replyMessages) {
  const status = replyStatus(page);
  await status
    .getByText(uiText(replyMessages[reason]), { exact: true })
    .waitFor({ state: "visible", timeout: AGENT_ANSWER.timeout });
  return status.getByRole("button", { name: uiText(replyMessages.tryAgain), exact: true });
}

/** Presses Try again, which the agent must take up. */
async function tryAgain(page: Page, reason: keyof typeof replyMessages) {
  const button = await expectNoAnswer(page, reason);
  const response = await saveQuery(page, () => button.click());
  expect(response.status()).toBe(202);
}

/** What is saved about each question of a query. */
async function readReplies(issueId: string) {
  const replies = schema.issueCommentAgentReplies;
  return db
    .select({
      status: replies.status,
      attempt: replies.attempt,
      errorCode: replies.errorCode,
      replyCommentId: replies.replyCommentId,
      requestCommentId: replies.requestCommentId,
    })
    .from(replies)
    .where(eq(replies.issueId, issueId));
}

/** Checks that a query has one question and, under it, one answer that names this place. */
async function expectOneAnswer(query: Query, place: string, attempt = 1) {
  const comments = await readComments(query.id);
  expect(comments).toHaveLength(2);
  const [question, answer] = comments as [(typeof comments)[number], (typeof comments)[number]];
  expect(question.body).toContain(ASK_AGENT);
  expect(answer).toMatchObject({
    authorUserId: null,
    answers: question.body,
    body: expect.stringContaining(place),
  });
  expect(await readReplies(query.id)).toEqual([
    {
      status: "done",
      attempt,
      errorCode: null,
      replyCommentId: answer.id,
      requestCommentId: question.id,
    },
  ]);
}

function commentsPath(project: NativeProjectFixture, query: Query, suffix = "") {
  return `/projects/${project.projectId}/issue-sheet/${query.id}/comments${suffix}`;
}

describe("questions to the agent in a query", () => {
  useE2eBrowser();

  // @journey query.agent
  it(
    "are answered once in the thread with the place in the code, also when the model is slow",
    async () => {
      const text = unique("Basket total");
      const { page, admin, project, add } = await signInWithRepository(text);
      const translator = await add("translator", "Tessa");
      // The marker makes the model refuse the first two requests, so the answer takes a while.
      const query = await addQuery(project, {
        title: `Which total is this? MOCK_AI_BUSY_2 ${text}`,
      });

      await switchTo(page, translator);
      await openQuery(page, project, query);
      await askAgent(page, `where does "${text}" show?`);
      await replyStatus(page)
        .getByText(uiText(replyMessages.findingContext), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await expectAnswer(page, "src/cart.tsx:2");
      await expectOneAnswer(query, "`src/cart.tsx:2`");
      // The person who asked is told once, and the one who reported the query of the question.
      const notices = await readQueryNotices(query.id);
      expect(notices.filter((notice) => notice === `comment ${translator.userId}`)).toHaveLength(1);

      // An answered question cannot be asked again.
      const [reply] = await readReplies(query.id);
      const again = await requestAs(
        translator,
        "POST",
        commentsPath(project, query, `/${reply!.requestCommentId}/agent-reply/retry`),
      );
      expect(again).toMatchObject({ status: 409, body: { error: "agent_reply_not_failed" } });

      // Everyone else who opens the query reads the same answer.
      await switchTo(page, admin);
      await openQuery(page, project, query);
      await expectAnswer(page, "src/cart.tsx:2");
      await expectOneAnswer(query, "`src/cart.tsx:2`");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.agent.repository
  it(
    "say what to connect without a repository, and are answered once it is there",
    async () => {
      const { page, admin, project } = await signInWithProject();
      await enableWorkspaceFlag(admin.identity, "workspace-query-agent-replies");
      const text = unique("Gift card");
      const query = await addQuery(project, { title: `A present or a voucher? ${text}` });

      await openQuery(page, project, query);
      await askAgent(page, `where does "${text}" show?`);
      await expectNoAnswer(page, "noRepository");
      expect(await readReplies(query.id)).toMatchObject([
        { status: "failed", attempt: 1, errorCode: "repository_not_enabled", replyCommentId: null },
      ]);
      const settings = replyStatus(page).getByText(uiText(replyMessages.repositorySettings), {
        exact: true,
      });
      await settings.click();
      await page.waitForURL(
        (url) =>
          url.pathname.endsWith(`/projects/${project.projectId}/settings`) &&
          url.searchParams.get("section") === "repositories",
        { timeout: UI_TIMEOUT_MS },
      );

      const repository = await connectRepository(page, admin.identity, {
        "src/gift.ts": `export const title = "${text}";\n`,
      });
      await linkRepository(page, project, repository);
      await openQuery(page, project, query);
      await tryAgain(page, "noRepository");
      await expectAnswer(page, "src/gift.ts:1");
      await expectOneAnswer(query, "`src/gift.ts:1`", 2);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.agent.failed
  it(
    "can be asked again after the answer failed or never came",
    async () => {
      const text = unique("Basket total");
      const { page, admin, project } = await signInWithRepository(text);

      // The app sends each model request three times, so the marker fails the first answer only.
      const failing = await addQuery(project, { title: `Total of what? MOCK_AI_BUSY_3 ${text}` });
      await openQuery(page, project, failing);
      await askAgent(page, `where does "${text}" show?`);
      await expectNoAnswer(page, "failed");
      expect(await readReplies(failing.id)).toMatchObject([
        { status: "failed", attempt: 1, errorCode: "agent_failed", replyCommentId: null },
      ]);
      expect(await readComments(failing.id)).toHaveLength(1);
      await tryAgain(page, "failed");
      await expectAnswer(page, "src/cart.tsx:2");
      await expectOneAnswer(failing, "`src/cart.tsx:2`", 2);

      // An answer whose worker stopped: the row still says "running", and nothing works on it.
      const abandoned = await addQuery(project, { title: `Total with tax? ${text}` });
      const [comment] = await db
        .insert(schema.issueSheetComments)
        .values({
          organizationId: project.organizationId,
          projectId: project.projectId,
          issueId: abandoned.id,
          path: randomUUID().replaceAll("-", ""),
          authorUserId: admin.userId,
          body: `${ASK_AGENT} where does "${text}" show?`,
        })
        .returning({ id: schema.issueSheetComments.id });
      const startedAt = new Date(Date.now() - ABANDONED_FOR_MS);
      await db.insert(schema.issueCommentAgentReplies).values({
        organizationId: project.organizationId,
        projectId: project.projectId,
        issueId: abandoned.id,
        requestCommentId: comment!.id,
        requestedByUserId: admin.userId,
        status: "running",
        createdAt: startedAt,
        updatedAt: startedAt,
      });
      await openQuery(page, project, abandoned);
      await tryAgain(page, "timedOut");
      await expectAnswer(page, "src/cart.tsx:2");
      await expectOneAnswer(abandoned, "`src/cart.tsx:2`", 2);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.agent.deleted
  it(
    "leave nothing behind when the query is deleted before the answer comes",
    async () => {
      const text = unique("Basket total");
      const { page, admin, project, add } = await signInWithRepository(text);
      const translator = await add("translator", "Tilda");
      const doomed = await addQuery(project, { title: `Ask and delete MOCK_AI_BUSY_2 ${text}` });
      const kept = await addQuery(project, { title: `Ask and keep ${text}` });

      await switchTo(page, translator);
      await openQuery(page, project, doomed);
      await askAgent(page, `where does "${text}" show?`);
      await vi.waitFor(
        async () => expect(await aiRequestsWithText("Ask and delete", text)).not.toEqual([]),
        AGENT_ANSWER,
      );
      const deleted = await requestAs(
        admin,
        "DELETE",
        `/projects/${project.projectId}/issue-sheet/${doomed.id}`,
      );
      expect(deleted.status).toBeLessThan(300);
      expect(await readReplies(doomed.id)).toEqual([]);

      // The page that waited for the answer says that the query is gone, without a reload.
      await page
        .getByText(uiText(issueDetailPageContentMessages.notFound), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // Two refused requests, the search and the answer: the agent went on to its end.
      await vi.waitFor(
        async () =>
          expect((await aiRequestsWithText("Ask and delete", text)).length).toBeGreaterThan(3),
        AGENT_ANSWER,
      );

      // The agent answers the next question, and wrote nothing for the deleted query.
      await openQuery(page, project, kept);
      await askAgent(page, `where does "${text}" show?`);
      await expectAnswer(page, "src/cart.tsx:2");
      await expectOneAnswer(kept, "`src/cart.tsx:2`");
      expect(await readComments(doomed.id)).toEqual([]);
      expect(await readReplies(doomed.id)).toEqual([]);
      expect(await readQueryNotices(doomed.id)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.agent.refused
  it(
    "are refused to a translator who cannot open the project, and search none of its code",
    async () => {
      const text = unique("Launch name");
      const { project, add } = await signInWithRepository(text);
      const outsider = await add("translator", "Otto");
      const query = await addQuery(project, { title: `Is this public? ${text}` });
      await setProjectTeam(
        project.projectId,
        await createTeam(project.organizationId, "Launch team"),
      );

      const refused = await requestAs(outsider, "POST", commentsPath(project, query), {
        body: `${ASK_AGENT} where does "${text}" show?`,
      });
      expect(refused.status).toBe(404);
      expect(await readComments(query.id)).toEqual([]);
      expect(await readReplies(query.id)).toEqual([]);
      expect(await aiRequestsWithText(text)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
