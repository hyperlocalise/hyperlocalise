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
 * Chats are private to the person who started them. Another person in the workspace, even on the
 * same project, gets "not found"; a manager (admin or localization manager) can read every chat.
 * The AI mock (docker/ai-mock-e2e/server.mjs) answers each chat with "Mock reply to: {text}".
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { conversationPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/conversation-panel.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { ACCESS_CHANGE } from "../helpers/access-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  callGoSvc,
  captureGoSvcAuth,
  goSvcOrgUrl,
  signInSeparately,
  type GoSvcAuth,
} from "../helpers/glossary-access-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { localIds, moveToTeam } from "../helpers/library-fixture";
import { changeMemberRole, openMembersPage } from "../helpers/members";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const MOCK_REPLY_TIMEOUT_MS = 60_000;

type Session = { identity: EmulatorIdentity; page: Page; auth: GoSvcAuth };

/** A workspace with a project, and people each signed in to their own browser. */
async function setUpWorkspace(
  roles: { name: string; role: "translator" | "localization_manager" }[],
) {
  const adminPage = getE2ePage();
  await adminPage.context().clearCookies();
  const admin = await loginAsAdmin(adminPage);
  const project = await provisionNativeProjectFixture(admin, "Chat privacy E2E");
  const [projectRow] = await db
    .select({ teamId: schema.projects.teamId })
    .from(schema.projects)
    .where(eq(schema.projects.id, project.projectId))
    .limit(1);
  const projectTeamId = projectRow?.teamId;
  if (!projectTeamId) {
    throw new Error("The e2e project has no team");
  }

  const sessions: Record<string, Session> = {};
  const contexts: { close(): Promise<void> }[] = [];
  for (const { name, role } of roles) {
    const identity = await provisionWorkspaceMember(admin, role);
    const { context, page } = await signInSeparately(identity);
    contexts.push(context);
    // After their first sign-in, so their rows exist: everyone is on the project's team.
    await moveToTeam((await localIds(identity)).userId, projectTeamId);
    const auth = await captureGoSvcAuth(page, /\/conversations$/, () => openInbox(page, identity));
    sessions[name] = { identity, page, auth };
  }

  return {
    admin,
    adminPage,
    project,
    sessions,
    close: () => Promise.all(contexts.map((context) => context.close())),
  };
}

function openInbox(page: Page, identity: EmulatorIdentity) {
  return page.goto(e2eUrl(organizationPath(identity.organizationSlug, "/inbox")), {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
}

function openChat(session: Session, conversationId: string) {
  return session.page.goto(
    e2eUrl(organizationPath(session.identity.organizationSlug, `/inbox/${conversationId}`)),
    { waitUntil: "domcontentloaded", timeout: 60_000 },
  );
}

function conversationsApiUrl(session: Session, ...segments: string[]) {
  return e2eUrl(
    [`/api/orgs/${session.identity.organizationSlug}/conversations`, ...segments].join("/"),
  );
}

/** Starts a chat through the route the inbox composer uses, and returns its id. */
async function startChat(session: Session, text: string, projectId?: string) {
  const response = await session.page.request.post(conversationsApiUrl(session), {
    multipart: projectId ? { text, projectId } : { text },
  });
  expect(response.status(), await response.text()).toBe(201);
  const body = (await response.json()) as { conversation: { id: string } };
  return body.conversation.id;
}

/** Sends a reply through the route the inbox reply box uses, and returns the status. */
async function replyStatus(session: Session, conversationId: string, text: string) {
  const response = await session.page.request.post(
    conversationsApiUrl(session, conversationId, "messages"),
    { multipart: { text } },
  );
  return response.status();
}

/** The status of each go-svc read of one chat: the chat, its messages and its jobs. */
async function chatReadStatuses(session: Session, conversationId: string) {
  const slug = session.identity.organizationSlug;
  const statuses: Record<string, number> = {};
  for (const suffix of [[], ["messages"], ["jobs"]]) {
    const url = goSvcOrgUrl(session.auth, slug, "conversations", conversationId, ...suffix);
    statuses[suffix[0] ?? "conversation"] = (await callGoSvc(session.auth, "GET", url)).status;
  }
  return statuses;
}

/** The chat ids go-svc lists for this person, as the inbox list reads them. */
async function listedChatIds(session: Session) {
  const url = goSvcOrgUrl(session.auth, session.identity.organizationSlug, "conversations");
  const response = await callGoSvc(session.auth, "GET", `${url}?limit=100`);
  expect(response.status, response.text).toBe(200);
  const body = JSON.parse(response.text) as { conversations: { id: string }[] };
  return body.conversations.map((conversation) => conversation.id);
}

/** Opens the chat and waits until it shows the owner's message and the AI's answer. */
async function expectChatReadable(session: Session, conversationId: string, text: string) {
  await openChat(session, conversationId);
  await session.page
    .getByText(`Mock reply to: ${text}`)
    .first()
    .waitFor({ state: "visible", timeout: MOCK_REPLY_TIMEOUT_MS });
  await expect(session.page.getByText(text, { exact: true }).first().isVisible()).resolves.toBe(
    true,
  );
  expect(await chatReadStatuses(session, conversationId)).toEqual({
    conversation: 200,
    messages: 200,
    jobs: 200,
  });
}

/** Opens the chat and checks the page says "not found" and shows none of its messages. */
async function expectChatNotFound(session: Session, conversationId: string, text: string) {
  await openChat(session, conversationId);
  const notFound = session.page.getByTestId("conversation-not-found");
  await notFound.waitFor({ state: "visible", timeout: 30_000 });
  await expect(
    notFound.getByText(uiText(conversationPanelMessages.conversationNotFoundTitle)).isVisible(),
  ).resolves.toBe(true);
  await expect(session.page.getByText(text, { exact: true }).count()).resolves.toBe(0);
  await expect(session.page.getByText(`Mock reply to: ${text}`).count()).resolves.toBe(0);
  expect(await chatReadStatuses(session, conversationId)).toEqual({
    conversation: 404,
    messages: 404,
    jobs: 404,
  });
}

describe("chats are private", () => {
  useE2eBrowser();

  // @journey flow.chat.private
  it(
    "shows a chat to its owner and a manager, and not found to a teammate on the same project",
    async () => {
      const world = await setUpWorkspace([
        { name: "owner", role: "translator" },
        { name: "teammate", role: "translator" },
        { name: "manager", role: "localization_manager" },
      ]);
      try {
        const { owner, teammate, manager } = world.sessions as Record<
          "owner" | "teammate" | "manager",
          Session
        >;
        const suffix = randomUUID().slice(0, 8);

        // The teammate can read the project, so only the chat rule can keep them out.
        const projectUrl = goSvcOrgUrl(
          teammate.auth,
          teammate.identity.organizationSlug,
          "projects",
          world.project.projectId,
        );
        expect((await callGoSvc(teammate.auth, "GET", projectUrl)).status).toBe(200);

        const projectText = `private project chat ${suffix}`;
        const projectChatId = await startChat(owner, projectText, world.project.projectId);
        const workspaceText = `private workspace chat ${suffix}`;
        const workspaceChatId = await startChat(owner, workspaceText);

        for (const [chatId, text] of [
          [projectChatId, projectText],
          [workspaceChatId, workspaceText],
        ] as const) {
          // The owner reads first, so the AI answers as them.
          await expectChatReadable(owner, chatId, text);
          expect(await listedChatIds(owner)).toContain(chatId);

          await expectChatNotFound(teammate, chatId, text);
          expect(await listedChatIds(teammate)).not.toContain(chatId);
          expect(await replyStatus(teammate, chatId, `teammate reply ${suffix}`)).toBe(404);
          const run = await teammate.page.request.get(
            conversationsApiUrl(teammate, chatId, "chat", "run"),
          );
          expect(run.status()).toBe(404);

          await expectChatReadable(manager, chatId, text);
          expect(await listedChatIds(manager)).toContain(chatId);
        }

        // The teammate's refused reply left nothing in the owner's chat.
        await openChat(owner, projectChatId);
        await owner.page
          .getByText(`Mock reply to: ${projectText}`)
          .first()
          .waitFor({ state: "visible", timeout: MOCK_REPLY_TIMEOUT_MS });
        await expect(
          owner.page.getByText(`teammate reply ${suffix}`, { exact: true }).count(),
        ).resolves.toBe(0);
      } finally {
        await world.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.chat.private
  it(
    "does not keep a chat open to a manager who replied in it after they lose the role",
    async () => {
      const world = await setUpWorkspace([
        { name: "owner", role: "translator" },
        { name: "manager", role: "localization_manager" },
      ]);
      try {
        const { owner, manager } = world.sessions as Record<"owner" | "manager", Session>;
        const suffix = randomUUID().slice(0, 8);
        const text = `chat a manager answers ${suffix}`;
        const chatId = await startChat(owner, text);
        await expectChatReadable(owner, chatId, text);

        // A manager reads and replies. The reply goes through the API so the manager's page does
        // not start an AI answer as them.
        await expectChatReadable(manager, chatId, text);
        expect(await replyStatus(manager, chatId, `manager reply ${suffix}`)).toBe(201);

        await openMembersPage(world.adminPage, world.admin);
        await changeMemberRole(world.adminPage, manager.identity.email, "translator");

        // Replying did not make them an owner: once the role change lands, the chat is not found.
        await vi.waitFor(async () => {
          expect((await chatReadStatuses(manager, chatId)).conversation).toBe(404);
        }, ACCESS_CHANGE);
        await expectChatNotFound(manager, chatId, text);
        expect(await listedChatIds(manager)).not.toContain(chatId);

        // The owner still has it, with the manager's reply.
        await openChat(owner, chatId);
        await owner.page
          .getByText(`manager reply ${suffix}`, { exact: true })
          .first()
          .waitFor({ state: "visible", timeout: 30_000 });
      } finally {
        await world.close();
      }
    },
    TEST_TIMEOUT_MS,
  );
});
