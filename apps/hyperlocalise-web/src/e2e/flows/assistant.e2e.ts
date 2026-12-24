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
/**
 * What the assistant does in a chat. The AI mock (docker/ai-mock-e2e/server.mjs) plays the model: it
 * reads the message and calls the assistant's real tools. MOCK_AI_HOLD_<name> in a message stops its
 * reply after the first words, "Mock reply to:", until the test releases it.
 */
import { randomUUID } from "node:crypto";

import { asc, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { conversationMessageListMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/conversation-message-list.messages";
import { conversationPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/conversation-panel.messages";
import { replyComposerMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/reply-composer.messages";
import { chatDockMessages } from "@/components/app-shell/chat-dock/chat-dock.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { aiRequestsWithText, releaseHeldReply } from "../helpers/ai-provider-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { waitForFileJob } from "../helpers/file-job-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createTeam, setProjectTeam } from "../helpers/library-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const REPLY_TIMEOUT_MS = 60_000;
/** What a held reply shows at least. It ends anywhere after this. */
const FIRST_WORDS = "Mock reply to:";

const label = () => randomUUID().slice(0, 8);

async function signInAsAdmin() {
  const page = getE2ePage();
  await page.context().clearCookies();
  return { page, admin: await loginAsAdmin(page) };
}

/** Opens a new chat, and returns once a message can be typed. */
async function openNewChat(page: Page, identity: EmulatorIdentity) {
  await page.goto(e2eUrl(organizationPath(identity.organizationSlug, "/inbox/new")), {
    waitUntil: "load",
    timeout: 60_000,
  });
  await page
    .getByPlaceholder(uiText(chatDockMessages.emptyComposer))
    .waitFor({ state: "visible", timeout: 60_000 });
}

/** Types in the chat's message box, whatever it says while it is empty, and sends. */
async function send(page: Page, text: string) {
  await page.locator('textarea[name="message"]').fill(text);
  await page
    .getByRole("button", { name: uiText(replyComposerMessages.sendReply), exact: true })
    .click();
}

/** The chat's ID, once the page has opened the chat that a first message started. */
async function openedChatId(page: Page) {
  await page.waitForURL(/\/inbox\/[0-9a-f-]{36}/, { timeout: REPLY_TIMEOUT_MS });
  return /\/inbox\/([0-9a-f-]{36})/.exec(page.url())![1]!;
}

function waitForText(page: Page, text: string) {
  return page.getByText(text).first().waitFor({ state: "visible", timeout: REPLY_TIMEOUT_MS });
}

function stopButton(page: Page) {
  return page.getByRole("button", { name: uiText(replyComposerMessages.stop), exact: true });
}

/** The chat's saved messages, oldest first, as "user" or "agent" and the text. */
async function readMessages(conversationId: string) {
  const messages = schema.interactionMessages;
  const rows = await db
    .select({ from: messages.senderType, text: messages.text })
    .from(messages)
    .where(eq(messages.interactionId, conversationId))
    .orderBy(asc(messages.createdAt));
  return rows.map(({ from, text }) => `${from}: ${text}`);
}

async function readRunStatuses(conversationId: string) {
  const rows = await db
    .select({ status: schema.conversationRuns.status })
    .from(schema.conversationRuns)
    .where(eq(schema.conversationRuns.interactionId, conversationId))
    .orderBy(asc(schema.conversationRuns.createdAt));
  return rows.map(({ status }) => status);
}

async function readConversation(conversationId: string) {
  const [conversation] = await db
    .select({ projectId: schema.interactions.projectId })
    .from(schema.interactions)
    .where(eq(schema.interactions.id, conversationId));
  return conversation!;
}

async function readChatJobs(conversationId: string) {
  return db
    .select({
      id: schema.jobs.id,
      projectId: schema.jobs.projectId,
      input: schema.jobs.inputPayload,
    })
    .from(schema.jobs)
    .where(eq(schema.jobs.interactionId, conversationId));
}

describe("the assistant at work", () => {
  useE2eBrowser();

  // @journey flow.chat.work
  it(
    "translates an attached file in the project the message names",
    async () => {
      const { page, admin } = await signInAsAdmin();
      const project = await provisionNativeProjectFixture(admin, "Chat website E2E");
      await provisionNativeProjectFixture(admin, "Chat app E2E");
      const filename = `checkout-${label()}.json`;

      await openNewChat(page, admin);
      const [chooser] = await Promise.all([
        page.waitForEvent("filechooser"),
        page
          .getByRole("button", { name: uiText(replyComposerMessages.addAttachments), exact: true })
          .click(),
      ]);
      await chooser.setFiles({
        name: filename,
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify({ pay: "Pay now", cancel: "Cancel order" })),
      });
      await waitForText(page, filename);
      await send(page, `Please translate this to French in ${project.projectName}`);
      await waitForText(page, `I queued ${filename} for fr-FR.`);

      const conversationId = await openedChatId(page);
      expect(await readConversation(conversationId)).toEqual({ projectId: project.projectId });
      const jobs = await readChatJobs(conversationId);
      expect(jobs).toHaveLength(1);
      expect(jobs[0]).toMatchObject({
        projectId: project.projectId,
        input: { fileFormat: "json", targetLocales: ["fr-FR"] },
      });
      expect(await waitForFileJob(jobs[0]!.id)).toMatchObject({
        status: "succeeded",
        lastError: null,
      });

      // The chat shows the job, and still does after a reload.
      await page.reload({ waitUntil: "load" });
      await waitForText(page, `I queued ${filename} for fr-FR.`);
      await waitForText(page, uiText(conversationPanelMessages.linkedJobsCount, { count: 1 }));
      expect(await readChatJobs(conversationId)).toHaveLength(1);
      expect(await readRunStatuses(conversationId)).toEqual(["completed"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.chat.work
  it(
    "sends a follow-up once, after the reply that was still being written",
    async () => {
      const { page, admin } = await signInAsAdmin();
      const hold = label();
      const first = `first ${label()}, MOCK_AI_HOLD_${hold} please`;
      const followUp = `second ${label()}`;

      await openNewChat(page, admin);
      await send(page, first);
      await stopButton(page).waitFor({ state: "visible", timeout: REPLY_TIMEOUT_MS });
      const conversationId = await openedChatId(page);
      await send(page, followUp);

      // It waits in the list above the message box, and nothing was sent yet.
      const queued = page.getByRole("region", {
        name: uiText(replyComposerMessages.queuedHeading),
      });
      await queued.getByText(followUp).waitFor({ state: "visible", timeout: 30_000 });
      expect(await readMessages(conversationId)).toEqual([`user: ${first}`]);

      await releaseHeldReply(hold);
      await waitForText(page, `Mock reply to: ${followUp}`);
      await queued.waitFor({ state: "hidden", timeout: 30_000 });
      const conversation = [
        `user: ${first}`,
        `agent: Mock reply to: ${first}`,
        `user: ${followUp}`,
        `agent: Mock reply to: ${followUp}`,
      ];
      await vi.waitFor(async () => {
        expect(await readMessages(conversationId)).toEqual(conversation);
      }, 30_000);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.chat.work
  it(
    "says that a reply failed, starts nothing, and answers the next message",
    async () => {
      const { page, admin } = await signInAsAdmin();
      await openNewChat(page, admin);
      await send(page, `break MOCK_AI_FAIL ${label()}`);
      await waitForText(page, "Sorry, I encountered an error while generating a response.");
      const conversationId = await openedChatId(page);
      await vi.waitFor(async () => {
        expect(await readRunStatuses(conversationId)).toEqual(["failed"]);
      }, 30_000);

      const next = `try again ${label()}`;
      await send(page, next);
      await waitForText(page, `Mock reply to: ${next}`);
      await vi.waitFor(async () => {
        expect(await readRunStatuses(conversationId)).toEqual(["failed", "completed"]);
      }, 30_000);
      expect(await readChatJobs(conversationId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.chat.work
  it(
    "does for a translator only what the translator may do",
    async () => {
      const { page, admin } = await signInAsAdmin();
      await provisionNativeProjectFixture(admin, "Chat open E2E");
      const hidden = await provisionNativeProjectFixture(admin, "Chat hidden E2E");
      const teamId = await createTeam(hidden.organizationId, `Hidden team ${label()}`);
      await setProjectTeam(hidden.projectId, teamId);
      const translator = await provisionWorkspaceMember(admin, "translator");
      await page.context().clearCookies();
      await loginAsIdentity(page, translator);

      // The names of the projects that the assistant finds are the translator's own.
      await openNewChat(page, translator);
      await send(page, "MOCK_AI_CALL_TOOL list_projects {}");
      await waitForText(page, "The tool returned:");
      const conversationId = await openedChatId(page);
      const listed = (await readMessages(conversationId)).at(-1);
      expect(listed).not.toContain(hidden.projectName);

      // The project of another team can't be read or attached by its ID either.
      for (const tool of ["get_project_context", "update_interaction_project"]) {
        const asked = `MOCK_AI_CALL_TOOL ${tool} ${JSON.stringify({ projectId: hidden.projectId })}`;
        const count = (await readMessages(conversationId)).length;
        await send(page, asked);
        const answer = await vi.waitFor(async () => {
          const messages = await readMessages(conversationId);
          expect(messages).toHaveLength(count + 2);
          return messages.at(-1)!;
        }, REPLY_TIMEOUT_MS);
        expect(answer).toContain("The tool returned:");
        expect(answer).not.toContain(hidden.projectName);
        expect(answer).toMatch(/not found/i);
      }
      expect((await readConversation(conversationId)).projectId).not.toBe(hidden.projectId);

      // Only managers may read the guidelines.
      const asked = 'MOCK_AI_CALL_TOOL get_knowledge_memory {"query":"tone"}';
      await send(page, asked);
      await vi.waitFor(async () => {
        expect((await readMessages(conversationId)).at(-1)).toContain(
          "You do not have permission to read organization guideline documents.",
        );
      }, REPLY_TIMEOUT_MS);
      expect(await readChatJobs(conversationId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("stopping and reloading a reply", () => {
  useE2eBrowser();

  // @journey flow.chat.stop
  it(
    "keeps what a stopped reply had, and answers the next message",
    async () => {
      const { page, admin } = await signInAsAdmin();
      const hold = label();
      const first = `long ${label()} MOCK_AI_HOLD_${hold} the end`;

      await openNewChat(page, admin);
      await send(page, first);
      await waitForText(page, FIRST_WORDS);
      const conversationId = await openedChatId(page);
      await stopButton(page).click();
      await waitForText(page, uiText(conversationMessageListMessages.stoppedMarker));
      await stopButton(page).waitFor({ state: "hidden", timeout: 30_000 });
      await vi.waitFor(async () => {
        expect(await readRunStatuses(conversationId)).toEqual(["interrupted"]);
      }, 30_000);
      const [, stopped] = await readMessages(conversationId);
      expect(stopped).toMatch(/^agent: Mock reply to:/);
      expect(stopped).not.toContain("the end");

      // What the model would still have said does not come back.
      await releaseHeldReply(hold);
      const next = `next ${label()}`;
      await send(page, next);
      await waitForText(page, `Mock reply to: ${next}`);
      await vi.waitFor(async () => {
        expect(await readMessages(conversationId)).toEqual([
          `user: ${first}`,
          stopped,
          `user: ${next}`,
          `agent: Mock reply to: ${next}`,
        ]);
      }, 30_000);
      expect(await readRunStatuses(conversationId)).toEqual(["interrupted", "completed"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.chat.stop
  it(
    "finishes a reply through a reload, once",
    async () => {
      const { page, admin } = await signInAsAdmin();
      const hold = label();
      const message = `reload ${label()} MOCK_AI_HOLD_${hold} the end`;
      const reply = `Mock reply to: ${message}`;

      await openNewChat(page, admin);
      await send(page, message);
      await waitForText(page, FIRST_WORDS);
      const conversationId = await openedChatId(page);

      await page.reload({ waitUntil: "load" });
      // The reply is still being written, and the page has what there is of it.
      await waitForText(page, FIRST_WORDS);
      await stopButton(page).waitFor({ state: "visible", timeout: 30_000 });
      await releaseHeldReply(hold);
      await waitForText(page, reply);
      await stopButton(page).waitFor({ state: "hidden", timeout: 30_000 });

      await page.reload({ waitUntil: "load" });
      await waitForText(page, reply);
      expect(await readMessages(conversationId)).toEqual([`user: ${message}`, `agent: ${reply}`]);
      expect(await readRunStatuses(conversationId)).toEqual(["completed"]);
      // One request to classify the message, and one for the reply.
      expect(await aiRequestsWithText(message)).toHaveLength(2);
    },
    TEST_TIMEOUT_MS,
  );
});
