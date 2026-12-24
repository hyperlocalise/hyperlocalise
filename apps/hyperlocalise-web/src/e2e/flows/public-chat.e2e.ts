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
 * The public chat page of an automation. The AI mock answers "<automation name> replies to: <text>".
 * The bot check is Vercel BotID's own code, with docker/botid-mock-e2e/server.mjs as its service.
 */
import { randomUUID } from "node:crypto";

import { and, asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { workspaceAutomationTriggerMessages as triggerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-trigger-settings.messages";
import { webChatPageMessages as chatMessages } from "@/app/[lang]/(public-chat)/chat/[organizationSlug]/[automationId]/web-chat-page.messages";
import { db, schema } from "@/lib/database/client";

import { E2E_BASE_URL, e2eUrl } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { openSecondBrowser } from "../helpers/access-fixture";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import {
  chooseFormMenuItem,
  createAutomation,
  setAutomationActive,
  startNewAutomation,
} from "../helpers/automation-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const REPLY_TIMEOUT_MS = 60_000;

const unique = (words: string) => `${words} ${randomUUID().slice(0, 8)}`;

type PublicChat = { page: Page; project: NativeProjectFixture; id: string; name: string };

/** An admin's automation that answers visitors, and the page of the person who made it. */
async function createPublicChat(): Promise<PublicChat> {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(admin, "Public chat E2E");
  const name = unique("Shop helper");
  await startNewAutomation(page, project, name);
  await chooseFormMenuItem(page, uiText(triggerMessages.manual), uiText(triggerMessages.webChat));
  return { page, project, name, id: await createAutomation(page) };
}

const chatPath = ({ project, id }: PublicChat) => `/chat/${project.organizationSlug}/${id}`;

/** The address that the page itself calls, for a program that skips the page. */
const chatApi = (chat: PublicChat, path: string) =>
  `${E2E_BASE_URL}/api/public/web-chat/${chat.project.organizationSlug}/${chat.id}${path}`;

async function openChat(page: Page, chat: PublicChat) {
  await page.goto(e2eUrl(chatPath(chat)), { waitUntil: "load", timeout: 60_000 });
  await page
    .getByRole("heading", { level: 1, name: chat.name })
    .waitFor({ state: "visible", timeout: 30_000 });
}

async function ask(page: Page, text: string) {
  await page.getByRole("textbox", { name: uiText(chatMessages.composerPlaceholder) }).fill(text);
  await page.getByRole("button", { name: uiText(chatMessages.send), exact: true }).click();
}

function waitForText(page: Page, text: string) {
  return page
    .getByText(text, { exact: true })
    .waitFor({ state: "visible", timeout: REPLY_TIMEOUT_MS });
}

/** The conversations of the workspace's public chats, oldest first, with their messages. */
async function readConversations(organizationId: string) {
  const conversations = await db
    .select({ id: schema.interactions.id })
    .from(schema.interactions)
    .where(
      and(
        eq(schema.interactions.organizationId, organizationId),
        eq(schema.interactions.source, "web_chat"),
      ),
    )
    .orderBy(asc(schema.interactions.createdAt));
  return Promise.all(
    conversations.map(async ({ id }) => {
      const messages = await db
        .select({
          from: schema.interactionMessages.senderType,
          text: schema.interactionMessages.text,
        })
        .from(schema.interactionMessages)
        .where(eq(schema.interactionMessages.interactionId, id))
        .orderBy(asc(schema.interactionMessages.createdAt));
      return { id, messages: messages.map(({ from, text }) => `${from}: ${text}`) };
    }),
  );
}

describe("the public chat page", () => {
  useE2eBrowser();

  // @journey flow.chat.public
  it(
    "answers each visitor in a conversation of their own, until the chat is paused",
    async () => {
      const chat = await createPublicChat();
      const { organizationId, organizationSlug } = chat.project;
      const first = await openSecondBrowser(chat.page);
      const second = await openSecondBrowser(chat.page);
      try {
        // Nobody signs in, and the page says whom they talk to.
        await openChat(first.page, chat);
        await waitForText(first.page, uiText(chatMessages.emptyState, { name: chat.name }));
        const question = unique("Do you ship to Oslo?");
        const answer = `${chat.name} replies to: ${question}`;
        await ask(first.page, question);
        await waitForText(first.page, answer);

        // The conversation is still there when they come back, and it goes on.
        await openChat(first.page, chat);
        await waitForText(first.page, question);
        await waitForText(first.page, answer);
        const followUp = unique("And to Bergen?");
        await ask(first.page, followUp);
        await waitForText(first.page, `${chat.name} replies to: ${followUp}`);
        const messages = [
          `user: ${question}`,
          `agent: ${answer}`,
          `user: ${followUp}`,
          `agent: ${chat.name} replies to: ${followUp}`,
        ];
        await vi.waitFor(async () => {
          expect(await readConversations(organizationId)).toMatchObject([{ messages }]);
        }, 30_000);
        const [{ id: firstConversation }] = await readConversations(organizationId);

        // Another visitor sees nothing of it, also not with its ID.
        await openChat(second.page, chat);
        await waitForText(second.page, uiText(chatMessages.emptyState, { name: chat.name }));
        const refused = await second.page.evaluate(
          async ({ url, text }) => {
            const response = await fetch(url, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                messages: [
                  { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text }] },
                ],
              }),
            });
            return { status: response.status, body: await response.json() };
          },
          {
            url: `/api/public/web-chat/${organizationSlug}/${chat.id}/conversations/${firstConversation}/chat`,
            text: "What did they ask?",
          },
        );
        expect(refused).toMatchObject({ status: 404, body: { error: "conversation_not_found" } });
        const otherQuestion = unique("Do you sell boots?");
        await ask(second.page, otherQuestion);
        await waitForText(second.page, `${chat.name} replies to: ${otherQuestion}`);
        expect(await second.page.getByText(question).count()).toBe(0);
        await vi.waitFor(async () => {
          const conversations = await readConversations(organizationId);
          expect(conversations.map((conversation) => conversation.messages)).toEqual([
            messages,
            [`user: ${otherQuestion}`, `agent: ${chat.name} replies to: ${otherQuestion}`],
          ]);
        }, 30_000);

        // A visitor who has the page open when the chat is paused gets no answer. A new one is told.
        await setAutomationActive(chat.page, organizationSlug, chat.id, false);
        const late = unique("Anyone there?");
        await ask(first.page, late);
        await waitForText(first.page, uiText(chatMessages.sendError));
        await openChat(second.page, chat);
        await waitForText(second.page, uiText(chatMessages.unavailableTitle));
        expect(await second.page.getByRole("textbox").count()).toBe(0);
        expect(await aiRequestsWithText(late)).toEqual([]);
      } finally {
        await first.close();
        await second.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.chat.public
  it(
    "refuses a bot, in the page and without it, before anything is saved or sent to a model",
    async () => {
      const chat = await createPublicChat();
      const text = unique("Buy my links");

      // Without the page there is no answer from the check's script.
      for (const path of ["/messages", "/uploads", `/conversations/${randomUUID()}/chat`]) {
        const response = await fetch(chatApi(chat, path), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text }),
        });
        expect([response.status, await response.json()], path).toMatchObject([
          403,
          { error: "bot_detected" },
        ]);
      }

      const browser = chat.page.context().browser()!;
      const context = await browser.newContext({ userAgent: "MOCK_BOT crawler" });
      try {
        const page = await context.newPage();
        await openChat(page, chat);
        await ask(page, text);
        await waitForText(page, uiText(chatMessages.botBlocked));
      } finally {
        await context.close();
      }
      expect(await readConversations(chat.project.organizationId)).toEqual([]);
      expect(await aiRequestsWithText(text)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
