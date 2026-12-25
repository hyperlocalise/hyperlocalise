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
/** Chats with the assistant in the Inbox and in the panel at the foot of the page. */
import { asc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";

import { replyComposerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/reply-composer.messages";
import { chatDockMessages } from "@/components/app-shell/chat-dock/chat-dock.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import type { EmulatorIdentity } from "./emulator-identity";
import type { UploadFile } from "./screenshot-fixture";
import { uiText } from "./ui-text";

export const REPLY_TIMEOUT_MS = 60_000;

/** Opens a new chat, and returns once a message can be typed. */
export async function openNewChat(page: Page, identity: EmulatorIdentity) {
  await page.goto(e2eUrl(organizationPath(identity.organizationSlug, "/inbox/new")), {
    waitUntil: "load",
    timeout: 60_000,
  });
  await page
    .getByPlaceholder(uiText(chatDockMessages.emptyComposer))
    .waitFor({ state: "visible", timeout: 60_000 });
}

/** Types in the chat's message box, whatever it says while it is empty, and sends. */
export async function send(page: Page, text: string) {
  await page.locator('textarea[name="message"]').fill(text);
  await page
    .getByRole("button", { name: uiText(replyComposerMessages.sendReply), exact: true })
    .click();
}

/** The chat's ID, once the page has opened the chat that a first message started. */
export async function openedChatId(page: Page) {
  await page.waitForURL(/\/inbox\/[0-9a-f-]{36}/, { timeout: REPLY_TIMEOUT_MS });
  return /\/inbox\/([0-9a-f-]{36})/.exec(page.url())![1]!;
}

export function waitForText(page: Page, text: string) {
  return page.getByText(text).first().waitFor({ state: "visible", timeout: REPLY_TIMEOUT_MS });
}

export function stopButton(page: Page) {
  return page.getByRole("button", { name: uiText(replyComposerMessages.stop), exact: true });
}

/** The chat's saved messages, oldest first, as "user" or "agent" and the text. */
export async function readMessages(conversationId: string) {
  const messages = schema.interactionMessages;
  const rows = await db
    .select({ from: messages.senderType, text: messages.text })
    .from(messages)
    .where(eq(messages.interactionId, conversationId))
    .orderBy(asc(messages.createdAt));
  return rows.map(({ from, text }) => `${from}: ${text}`);
}

export async function readRunStatuses(conversationId: string) {
  const rows = await db
    .select({ status: schema.conversationRuns.status })
    .from(schema.conversationRuns)
    .where(eq(schema.conversationRuns.interactionId, conversationId))
    .orderBy(asc(schema.conversationRuns.createdAt));
  return rows.map(({ status }) => status);
}

export async function readConversation(conversationId: string) {
  const [conversation] = await db
    .select({ projectId: schema.interactions.projectId })
    .from(schema.interactions)
    .where(eq(schema.interactions.id, conversationId));
  return conversation!;
}

export async function readChatJobs(conversationId: string) {
  return db
    .select({
      id: schema.jobs.id,
      projectId: schema.jobs.projectId,
      input: schema.jobs.inputPayload,
    })
    .from(schema.jobs)
    .where(eq(schema.jobs.interactionId, conversationId));
}

/** Attaches a file to the message being written in this chat. */
export async function attachFile(page: Page, chat: Page | Locator, file: UploadFile) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    chat
      .getByRole("button", { name: uiText(replyComposerMessages.addAttachments), exact: true })
      .click(),
  ]);
  await chooser.setFiles(file);
  await chat.getByText(file.name).first().waitFor({ state: "visible", timeout: REPLY_TIMEOUT_MS });
}
