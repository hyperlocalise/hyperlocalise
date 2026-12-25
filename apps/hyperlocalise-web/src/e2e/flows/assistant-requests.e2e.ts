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
 * What people ask the assistant for: an image or a video in another language, how the code uses a
 * string, and several things at once in the panel at the foot of the page. The AI mock
 * (docker/ai-mock-e2e/server.mjs) plays the model. It calls the assistant's real tools, and really
 * searches the repository that the app cloned from the GitHub mock.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { repositorySelectorMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/repository-selector.messages";
import { conversationMessageListMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/inbox/_components/conversation-message-list.messages";
import { chatDockMessages } from "@/components/app-shell/chat-dock/chat-dock.messages";

import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { releaseHeldReply } from "../helpers/ai-provider-fixture";
import {
  attachFile,
  openedChatId,
  openNewChat,
  readChatJobs,
  readMessages,
  readRunStatuses,
  REPLY_TIMEOUT_MS,
  send,
  stopButton,
  waitForText,
} from "../helpers/chat-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import {
  downloadJobOutput,
  signInToNewWorkspace,
  waitForFileJob,
} from "../helpers/file-job-fixture";
import {
  connectGithub,
  createGithubRepositories,
  enableGithubRepositories,
  type GithubRepository,
} from "../helpers/github-fixture";
import { pngWithText, textInPng } from "../helpers/image-file";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { uiText } from "../helpers/ui-text";
import { mp4WithText, textInMp4 } from "../helpers/video-file";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const FRENCH = "fr-FR";
/** What a held reply shows at least. It ends anywhere after this. */
const FIRST_WORDS = "Mock reply to:";

const label = () => randomUUID().slice(0, 8);

const dockButton = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

/** Starts a chat in the panel at the foot of the page. */
async function openDockChat(page: Page) {
  await dockButton(page, uiText(chatDockMessages.newChat)).click();
  await page
    .getByPlaceholder(uiText(chatDockMessages.emptyComposer))
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** The panel's tab for the chat that started with this message. */
function dockTab(page: Page, message: string) {
  return page
    .getByRole("group", { name: uiText(chatDockMessages.tabListAriaLabel) })
    .getByRole("button", { name: message });
}

async function signInAsAdmin() {
  const page = getE2ePage();
  await page.context().clearCookies();
  return { page, admin: await loginAsAdmin(page) };
}

describe("asking for an image or a video in another language", () => {
  useE2eBrowser();

  // @journey flow.chat.media
  it(
    "translates the image and the short video that were attached",
    async () => {
      const { identity, secret } = await signInToNewWorkspace();
      const page = getE2ePage();
      const project = await provisionNativeProjectFixture(identity, "Chat media E2E");
      const image = `banner-${label()}.png`;
      const video = `tour-${label()}.mp4`;

      await openNewChat(page, identity);
      await attachFile(page, page, {
        name: image,
        mimeType: "image/png",
        buffer: Buffer.from(pngWithText(`Summer sale ${image}`)),
      });
      await attachFile(page, page, {
        name: video,
        mimeType: "video/mp4",
        buffer: Buffer.from(mp4WithText(`Welcome to ${video}`)),
      });
      await send(page, `Localize these to French in ${project.projectName}`);
      await waitForText(page, `I queued ${image} for ${FRENCH}.`);
      await waitForText(page, `I queued ${video} for ${FRENCH}.`);

      const jobs = await readChatJobs(await openedChatId(page));
      const translated = await Promise.all(
        jobs.map(async (job) => {
          const { status, lastError, outcome } = await waitForFileJob(job.id);
          expect({ status, lastError }).toEqual({ status: "succeeded", lastError: null });
          const { content } = await downloadJobOutput(secret, outcome, FRENCH);
          const { fileFormat } = job.input as { fileFormat: string };
          return [fileFormat, fileFormat === "png" ? textInPng(content) : textInMp4(content)];
        }),
      );
      expect(Object.fromEntries(translated)).toEqual({
        png: `[${FRENCH}] Summer sale ${image}`,
        mp4: `[${FRENCH}] Welcome to ${video}`,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.chat.media
  it(
    "starts from the suggestion in the panel, and makes no file from a video that is too short",
    async () => {
      const { identity } = await signInToNewWorkspace();
      const page = getE2ePage();
      const project = await provisionNativeProjectFixture(identity, "Chat video E2E");
      const video = `short-${label()}.mp4`;

      await openPage(page, `/org/${identity.organizationSlug}/projects`, "page-projects");
      await openDockChat(page);
      await dockButton(page, uiText(chatDockMessages.suggestionLocalizeVideo)).click();
      const message = page.locator('textarea[name="message"]');
      const suggestion = `${uiText(chatDockMessages.promptLocalizeVideo)} `;
      await vi.waitFor(async () => expect(await message.inputValue()).toBe(suggestion), 10_000);
      await attachFile(page, page, {
        name: video,
        mimeType: "video/mp4",
        buffer: Buffer.from(mp4WithText("Too short", 2)),
      });
      await send(page, `${suggestion}French in ${project.projectName}`);
      await waitForText(page, `I queued ${video} for ${FRENCH}.`);

      const [job, ...others] = await readChatJobs(await openedDockChatId(page));
      expect(others).toEqual([]);
      const { status, outcome } = await waitForFileJob(job!.id);
      expect(status).toBe("failed");
      expect(outcome.code).toBe("video_duration_unsupported");
      expect(outcome.outputFiles).toBeUndefined();
    },
    TEST_TIMEOUT_MS,
  );
});

/** Signs in to a workspace that has turned on these GitHub repositories. */
async function signInWithRepositories(files: Record<string, Record<string, string>>) {
  const { page, admin } = await signInAsAdmin();
  const repositories = await createGithubRepositories(files);
  await connectGithub(page, admin, repositories[0]!);
  await enableGithubRepositories(page, repositories);
  return { page, admin, repositories };
}

/** Chooses these repositories for the next messages. The first is the main one. */
async function chooseRepositories(page: Page, repositories: GithubRepository[]) {
  const selector = page.getByRole("button", {
    name: uiText(repositorySelectorMessages.repoSelectorAria),
  });
  await selector.click({ timeout: UI_TIMEOUT_MS });
  for (const { fullName } of repositories) {
    const item = page.getByRole("menuitemcheckbox", { name: fullName });
    await item.click();
    await vi.waitFor(async () => expect(await item.getAttribute("aria-checked")).toBe("true"));
  }
  await page.keyboard.press("Escape");
  await selector.getByText(repositories[0]!.fullName).waitFor({ state: "visible" });
}

const question = (text: string) => `What's the context of "${text}"?`;

describe("asking how the code uses a string", () => {
  useE2eBrowser();

  // @journey flow.chat.code
  it(
    "answers from the chosen repository, also in the next message",
    async () => {
      const cart = `Your cart ${label()}`;
      const { page, admin, repositories } = await signInWithRepositories({
        shop: { "src/header.tsx": `<Header />\n<h1>${cart}</h1>\n`, "src/total.ts": "// none\n" },
        blog: { "src/post.tsx": `<p>${cart}</p>\n` },
      });
      const [shop] = repositories;

      await openNewChat(page, admin);
      await chooseRepositories(page, [shop!]);
      await send(page, question(cart));
      const answer = `"${cart}" is in src/header.tsx:2.`;
      await waitForText(page, "src/header.tsx:2");
      const conversationId = await openedChatId(page);
      expect((await readMessages(conversationId)).map((text) => text.replaceAll("`", ""))).toEqual([
        `user: ${question(cart)}`,
        `agent: ${answer}`,
      ]);

      // The chat keeps its repository, so the person need not name it again.
      const missing = `Not there ${label()}`;
      await page.reload({ waitUntil: "load" });
      await send(page, question(missing));
      await waitForText(page, `"${missing}" is in no file.`);
      expect(await readRunStatuses(conversationId)).toEqual(["completed", "completed"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.chat.code
  it(
    "asks which repository to look in when none was chosen",
    async () => {
      const greeting = `Welcome back ${label()}`;
      const { page, admin, repositories } = await signInWithRepositories({
        shop: { "src/shop.tsx": `<p>${greeting}</p>\n` },
        blog: { "src/post.tsx": `\n\n<p>${greeting}</p>\n` },
      });
      const [shop, blog] = repositories;

      await openNewChat(page, admin);
      await send(page, question(greeting));
      const options = page.getByRole("group", {
        name: uiText(conversationMessageListMessages.clarificationOptions),
      });
      await options.waitFor({ state: "visible", timeout: REPLY_TIMEOUT_MS });
      expect((await options.getByRole("button").allInnerTexts()).toSorted()).toEqual(
        [shop!.fullName, blog!.fullName].toSorted(),
      );
      await options.getByRole("button", { name: blog!.fullName, exact: true }).click();
      await waitForText(page, "src/post.tsx:3");

      const messages = await readMessages(await openedChatId(page));
      expect(messages).toHaveLength(4);
      expect(messages[2]).toBe(`user: ${blog!.fullName}`);
      expect(messages[3]).not.toContain("src/shop.tsx");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.chat.code
  it(
    "looks in every repository chosen in the panel",
    async () => {
      const price = `Price drop ${label()}`;
      const { page, admin, repositories } = await signInWithRepositories({
        shop: { "src/shop.tsx": `<p>${price}</p>\n` },
        blog: { "src/post.tsx": `\n<p>${price}</p>\n` },
      });

      await openPage(page, `/org/${admin.organizationSlug}/projects`, "page-projects");
      await openDockChat(page);
      await chooseRepositories(page, repositories);
      await send(page, question(price));
      await waitForText(page, "src/shop.tsx:1");
      await waitForText(page, "src/post.tsx:2");
    },
    TEST_TIMEOUT_MS,
  );
});

/** The ID of the chat that is open in the panel, once its first message was sent. */
async function openedDockChatId(page: Page) {
  const link = page.getByRole("button", { name: uiText(chatDockMessages.openInInbox) });
  const href = await link
    .or(page.getByRole("link", { name: uiText(chatDockMessages.openInInbox) }))
    .getAttribute("href", { timeout: UI_TIMEOUT_MS });
  return href!.split("/").at(-1)!;
}

describe("several chats at once", () => {
  useE2eBrowser();

  // @journey flow.chat.several
  it(
    "answers in one chat while another is still answering, on every page",
    async () => {
      const { page, admin } = await signInAsAdmin();
      const hold = label();
      const slow = `slow ${label()}`;
      const slowMessage = `${slow} MOCK_AI_HOLD_${hold} the end`;
      const quick = `quick ${label()}`;

      await openPage(page, `/org/${admin.organizationSlug}/projects`, "page-projects");
      await openDockChat(page);
      await send(page, slowMessage);
      await waitForText(page, FIRST_WORDS);
      const slowId = await openedDockChatId(page);
      await openDockChat(page);
      await send(page, quick);
      await waitForText(page, `Mock reply to: ${quick}`);
      const quickId = await openedDockChatId(page);
      expect(quickId).not.toBe(slowId);
      await dockTab(page, slow)
        .getByRole("img", { name: uiText(chatDockMessages.streaming) })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // Another page has both chats, and the older one is still answering.
      await openPage(page, `/org/${admin.organizationSlug}/glossaries`, "page-glossaries");
      await waitForText(page, `Mock reply to: ${quick}`);
      await dockTab(page, slow).click();
      await waitForText(page, slowMessage);
      await stopButton(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await releaseHeldReply(hold);
      await waitForText(page, `Mock reply to: ${slowMessage}`);

      // Each chat holds only its own messages, and the older one goes on.
      const next = `next ${label()}`;
      await send(page, next);
      await waitForText(page, `Mock reply to: ${next}`);
      await vi.waitFor(async () => {
        expect(await readMessages(slowId)).toEqual([
          `user: ${slowMessage}`,
          `agent: Mock reply to: ${slowMessage}`,
          `user: ${next}`,
          `agent: Mock reply to: ${next}`,
        ]);
      }, UI_TIMEOUT_MS);
      expect(await readMessages(quickId)).toEqual([
        `user: ${quick}`,
        `agent: Mock reply to: ${quick}`,
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.chat.several
  it(
    "answers three chats at once, and the fourth when one of them is done",
    async () => {
      const { page, admin } = await signInAsAdmin();
      const holds = [label(), label(), label()];
      const fourth = `fourth ${label()}`;

      await openPage(page, `/org/${admin.organizationSlug}/projects`, "page-projects");
      for (const hold of holds) {
        await openDockChat(page);
        await send(page, `${hold} MOCK_AI_HOLD_${hold} the end`);
        await stopButton(page).waitFor({ state: "visible", timeout: REPLY_TIMEOUT_MS });
      }
      await openDockChat(page);
      await send(page, fourth);
      await waitForText(page, uiText(chatDockMessages.maxStreams, { count: 3 }));
      const fourthId = await openedDockChatId(page);
      expect(await readMessages(fourthId)).toEqual([`user: ${fourth}`]);
      expect(await readRunStatuses(fourthId)).toEqual([]);

      await dockTab(page, holds[0]!).click();
      await releaseHeldReply(holds[0]!);
      await waitForText(page, `Mock reply to: ${holds[0]} MOCK_AI_HOLD_${holds[0]} the end`);
      await stopButton(page).waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await dockTab(page, fourth).click();
      await waitForText(page, `Mock reply to: ${fourth}`);

      // The other two were not disturbed.
      for (const hold of holds.slice(1)) {
        await releaseHeldReply(hold);
        await dockTab(page, hold).click();
        await waitForText(page, `Mock reply to: ${hold} MOCK_AI_HOLD_${hold} the end`);
      }
    },
    TEST_TIMEOUT_MS,
  );
});
