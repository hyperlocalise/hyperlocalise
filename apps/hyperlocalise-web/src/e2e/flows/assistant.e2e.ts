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
 * What the assistant does in a chat. The AI mock (docker/ai-mock-e2e/server.mjs) plays the model: it
 * reads the message and calls the assistant's real tools. MOCK_AI_HOLD_<name> in a message stops its
 * reply after the first words, "Mock reply to:", until the test releases it.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { agentReactionMessages } from "@/packages/inbox/following-conversations/agent-reaction.messages";
import { conversationMessageListMessages } from "@/packages/inbox/following-conversations/conversation-message-list.messages";
import { conversationPanelMessages } from "@/packages/inbox/following-conversations/conversation-panel.messages";
import { replyComposerMessages } from "@/packages/inbox/following-conversations/reply-composer.messages";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { aiRequestsWithText, releaseHeldReply } from "../helpers/ai-provider-fixture";
import {
  attachFile,
  openedChatId,
  openNewChat,
  readChatJobs,
  readConversation,
  readMessages,
  readRunStatuses,
  REPLY_TIMEOUT_MS,
  send,
  stopButton,
  waitForText,
} from "../helpers/chat-fixture";
import { waitForFileJob } from "../helpers/file-job-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createTeam, setProjectTeam } from "../helpers/library-fixture";
import { languageName } from "../helpers/project-overview";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
/** What a held reply shows at least. It ends anywhere after this. */
const FIRST_WORDS = "Mock reply to:";

const label = () => randomUUID().slice(0, 8);

async function signInAsAdmin() {
  const page = getE2ePage();
  await page.context().clearCookies();
  return { page, admin: await loginAsAdmin(page) };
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
      await attachFile(page, page, {
        name: filename,
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify({ pay: "Pay now", cancel: "Cancel order" })),
      });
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

describe("the assistant's reactions", () => {
  useE2eBrowser();

  /** The mark on the person's message, by what it says to a screen reader. */
  const reaction = (page: Page, label: string) =>
    page.locator("[data-slot='message-reaction']").filter({ hasText: label });
  const waitForReaction = (page: Page, label: string) =>
    reaction(page, label).waitFor({ state: "visible", timeout: REPLY_TIMEOUT_MS });

  // @journey flow.chat.react
  it(
    "answers thanks with a heart only, and good news with an emoji and words",
    async () => {
      const { page, admin } = await signInAsAdmin();
      await openNewChat(page, admin);
      const thanks = `Perfect, thank you ${label()}! MOCK_AI_CALL_TOOL react {"emoji":"❤️"}`;
      await send(page, thanks);
      const heart = uiText(agentReactionMessages.heart);
      await waitForReaction(page, heart);
      const conversationId = await openedChatId(page);
      // The heart is the reply: it has no words, and the next message can be written.
      await vi.waitFor(async () => {
        expect(await readMessages(conversationId)).toEqual([`user: ${thanks}`, "agent: ❤️"]);
        expect(await readRunStatuses(conversationId)).toEqual(["completed"]);
      }, REPLY_TIMEOUT_MS);

      const news = `We launched in Japan ${label()}! MOCK_AI_CALL_TOOL react {"emoji":"🎉"}`;
      await send(page, news);
      const party = uiText(agentReactionMessages.party);
      await waitForReaction(page, party);
      await waitForText(page, "The tool returned:");
      await vi.waitFor(async () => {
        expect(await readRunStatuses(conversationId)).toEqual(["completed", "completed"]);
      }, REPLY_TIMEOUT_MS);

      // Each mark stays on its message.
      await page.reload({ waitUntil: "load" });
      await waitForReaction(page, heart);
      await waitForReaction(page, party);
      expect(await reaction(page, heart).count()).toBe(1);
      expect(await reaction(page, party).count()).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.chat.react
  it(
    "shows the flags of the languages it took on",
    async () => {
      const { page, admin } = await signInAsAdmin();
      const project = await provisionNativeProjectFixture(admin, "Chat flags E2E");
      const filename = `flags-${label()}.json`;
      await openNewChat(page, admin);
      await attachFile(page, page, {
        name: filename,
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify({ pay: "Pay now" })),
      });
      await send(page, `Please translate this to French in ${project.projectName}`);
      await waitForText(page, `I queued ${filename} for fr-FR.`);

      const tookOn = uiText(agentReactionMessages.tookOn, { languages: languageName("fr-FR") });
      await waitForReaction(page, tookOn);
      const conversationId = await openedChatId(page);
      expect(await readChatJobs(conversationId)).toHaveLength(1);

      await page.reload({ waitUntil: "load" });
      await waitForReaction(page, tookOn);
      expect(await reaction(page, tookOn).innerText()).toContain("🇫🇷");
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
