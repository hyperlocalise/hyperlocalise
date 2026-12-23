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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { WebChatPage } from "./web-chat-page";

const CHAT_PATH = "*/api/public/web-chat/:organizationSlug/:automationId";
const SIGNED_PUT_URL = "https://storage.example/web-chat-image";
const REPLY = "That button should read “Pay now”. I have filed an issue for the French string.";

const screenshotSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="140">
  <rect width="240" height="140" fill="#e2e8f0"/>
  <rect x="60" y="52" width="120" height="36" rx="8" fill="#475569"/>
</svg>`;
const screenshotUrl = `data:image/svg+xml,${encodeURIComponent(screenshotSvg)}`;

type StoryMessage = {
  id: string;
  conversationId: string;
  senderType: "user" | "agent";
  text: string;
  attachments: Array<{ id: string; filename: string; contentType: string; url: string }> | null;
  createdAt: string;
};

function storyMessage(
  id: string,
  senderType: StoryMessage["senderType"],
  text: string,
  attachments: StoryMessage["attachments"] = null,
): StoryMessage {
  return {
    id,
    conversationId: "conversation_1",
    senderType,
    text,
    attachments,
    createdAt: "2026-12-14T09:00:00.000Z",
  };
}

const screenshotAttachment = {
  id: "file_1",
  filename: "checkout.png",
  contentType: "image/png",
  url: screenshotUrl,
};

const conversation = [
  storyMessage("message_1", "user", "Which tone should we use for error messages?"),
  storyMessage("message_2", "agent", "Plain and calm. Say what happened, then what to do next."),
  storyMessage("message_3", "user", "Is this button right?", [screenshotAttachment]),
  storyMessage("message_4", "agent", REPLY),
];

function conversationHandler(messages: () => StoryMessage[]) {
  return http.get(`${CHAT_PATH}/conversation`, () =>
    HttpResponse.json({
      conversation: messages().length > 0 ? { id: "conversation_1", title: "Chat" } : null,
      messages: messages(),
    }),
  );
}

function uploadHandlers(putStatus = 200) {
  return [
    http.post(`${CHAT_PATH}/uploads`, () =>
      HttpResponse.json({
        uploads: [
          {
            uploadId: "upload_1",
            upload: { method: "PUT", url: SIGNED_PUT_URL, headers: null, expiresAt: "" },
          },
        ],
      }),
    ),
    http.put(SIGNED_PUT_URL, () => new HttpResponse(null, { status: putStatus })),
  ];
}

/** A chat that keeps what is sent to it, as the server does. */
function workingChatHandlers() {
  let messages: StoryMessage[] = [];
  return [
    conversationHandler(() => messages),
    ...uploadHandlers(),
    http.post(`${CHAT_PATH}/messages`, async ({ request }) => {
      const body = (await request.json()) as { text: string; uploadIds: string[] };
      const message = storyMessage(
        "message_1",
        "user",
        body.text,
        body.uploadIds.length > 0 ? [screenshotAttachment] : null,
      );
      messages = [message, storyMessage("message_2", "agent", REPLY)];
      return HttpResponse.json({ conversation: { id: "conversation_1" }, message });
    }),
    http.post(`${CHAT_PATH}/conversations/:conversationId/chat`, () => {
      const chunks = [
        { type: "start" },
        { type: "text-start", id: "text_1" },
        { type: "text-delta", id: "text_1", delta: REPLY },
        { type: "text-end", id: "text_1" },
        { type: "finish" },
      ];
      const events = chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("");
      return new HttpResponse(`${events}data: [DONE]\n\n`, {
        headers: { "Content-Type": "text/event-stream" },
      });
    }),
  ];
}

const meta = {
  title: "App/Public chat/Web chat page",
  component: WebChatPage,
  parameters: { layout: "fullscreen" },
  // Each story has its own automation, so one story's cached conversation is not another's.
  args: {
    organizationSlug: "acme",
    automationId: "automation_empty",
    agentName: "Localisation helper",
    organizationName: "Acme",
    status: "active",
  },
} satisfies Meta<typeof WebChatPage>;

export default meta;

type Story = StoryObj<typeof meta>;

async function attachScreenshot(canvasElement: HTMLElement) {
  const input = canvasElement.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("file input missing");
  await userEvent.upload(input, new File([screenshotSvg], "checkout.png", { type: "image/png" }));
}

export const Empty: Story = {
  parameters: { msw: { handlers: [conversationHandler(() => [])] } },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(
        canvas.getByText("Ask a question to start chatting with Localisation helper."),
      ).toBeVisible(),
    );
    await expect(canvas.getByRole("button", { name: "Send" })).toBeDisabled();
  },
};

export const Conversation: Story = {
  args: { automationId: "automation_conversation" },
  parameters: { msw: { handlers: [conversationHandler(() => conversation)] } },
  play: async ({ canvas }) => {
    await waitFor(async () => expect(await canvas.findByText(REPLY)).toBeVisible());
    await waitFor(() => expect(canvas.getByAltText("checkout.png")).toBeVisible());
  },
};

export const ImageAttached: Story = {
  args: { automationId: "automation_attached" },
  parameters: { msw: { handlers: [conversationHandler(() => [])] } },
  play: async ({ canvas, canvasElement }) => {
    await attachScreenshot(canvasElement);
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Remove checkout.png" })).toBeVisible(),
    );
    await expect(canvas.getByRole("button", { name: "Send" })).toBeEnabled();
  },
};

export const SendsAnImage: Story = {
  args: { automationId: "automation_send" },
  parameters: { msw: { handlers: workingChatHandlers() } },
  play: async ({ canvas, canvasElement }) => {
    const composer = canvas.getByPlaceholderText("Write a message…");
    await userEvent.type(composer, "Is this right?");
    await expect(composer).toHaveValue("Is this right?");
    await attachScreenshot(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Send" }));
    await waitFor(async () => expect(await canvas.findByText("Is this right?")).toBeVisible());
    await waitFor(async () => expect(await canvas.findByText(REPLY)).toBeVisible());
    await expect(canvas.queryByRole("button", { name: "Remove checkout.png" })).toBeNull();
  },
};

export const Sending: Story = {
  args: { automationId: "automation_sending" },
  parameters: {
    msw: {
      handlers: [
        http.post(`${CHAT_PATH}/uploads`, async () => {
          await delay("infinite");
          return new HttpResponse(null);
        }),
        conversationHandler(() => []),
      ],
    },
  },
  play: async ({ canvas, canvasElement }) => {
    await attachScreenshot(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Send" }));
    await expect(await canvas.findByRole("button", { name: "Sending…" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Attach image" })).toBeDisabled();
  },
};

export const ImageUploadFails: Story = {
  args: { automationId: "automation_upload_fails" },
  parameters: {
    msw: { handlers: [...uploadHandlers(403), conversationHandler(() => [])] },
  },
  play: async ({ canvas, canvasElement }) => {
    await attachScreenshot(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Send" }));
    const body = within(document.body);
    await waitFor(() =>
      expect(body.getByText("Unable to send that message right now.")).toBeVisible(),
    );
  },
};

export const Paused: Story = {
  args: { automationId: "automation_paused", status: "paused" },
  parameters: { msw: { handlers: [conversationHandler(() => [])] } },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("This chat is paused")).toBeVisible());
    await expect(canvas.queryByRole("button", { name: "Send" })).toBeNull();
  },
};

export const LoadError: Story = {
  args: { automationId: "automation_load_error" },
  parameters: {
    msw: {
      handlers: [
        http.get(`${CHAT_PATH}/conversation`, () =>
          HttpResponse.json({ error: "internal_error" }, { status: 500 }),
        ),
      ],
    },
  },
  play: async ({ canvas }) => {
    await waitFor(
      () => expect(canvas.getByText("Unable to load this conversation.")).toBeVisible(),
      { timeout: 15_000 },
    );
  },
};
