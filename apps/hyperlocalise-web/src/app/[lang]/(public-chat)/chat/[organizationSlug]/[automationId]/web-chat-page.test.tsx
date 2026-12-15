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
// @vitest-environment happy-dom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import { WebChatPage } from "./web-chat-page";

const BASE = "/api/public/web-chat/acme/auto_1";
const PUT_URL = "https://s3.example/put";

type Reply = () => Response | Promise<Response>;

function streamedReply(text: string) {
  const chunks = [
    { type: "start" },
    { type: "text-start", id: "t1" },
    { type: "text-delta", id: "t1", delta: text },
    { type: "text-end", id: "t1" },
    { type: "finish" },
  ];
  return new Response(
    `${chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("")}data: [DONE]\n\n`,
    { headers: { "content-type": "text/event-stream" } },
  );
}

function message(id: string, senderType: "user" | "agent", text: string) {
  return { id, conversationId: "conv_1", senderType, text, attachments: null, createdAt: "" };
}

let replies: Record<string, Reply>;
let sent: Array<{ path: string; body: unknown }>;

function bodySentTo(path: string) {
  return sent.find((request) => request.path === path)?.body;
}

function renderPage(status: "active" | "paused" = "active") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <WebChatPage
          organizationSlug="acme"
          automationId="auto_1"
          agentName="Helper"
          organizationName="Acme"
          status={status}
        />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

async function attach(files: File[]) {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  await userEvent.setup({ applyAccept: false }).upload(input, files);
}

beforeEach(() => {
  toastError.mockReset();
  sent = [];
  let stored = [] as ReturnType<typeof message>[];
  replies = {
    [`${BASE}/conversation`]: () => Response.json({ conversation: null, messages: stored }),
    [`${BASE}/uploads`]: () =>
      Response.json({
        uploads: [
          {
            uploadId: "upload-1",
            upload: { url: PUT_URL, method: "PUT", headers: null, expiresAt: "" },
          },
        ],
      }),
    [PUT_URL]: () => new Response(null, { status: 200 }),
    [`${BASE}/messages`]: () => {
      stored = [message("m1", "user", "Hi"), message("m2", "agent", "Hello there")];
      return Response.json({ conversation: { id: "conv_1" }, message: stored[0] });
    },
    [`${BASE}/conversations/conv_1/chat`]: () => streamedReply("Hello there"),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      sent.push({
        path,
        body: typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : init?.body,
      });
      const reply = replies[path];
      if (!reply) throw new Error(`unexpected request to ${path}`);
      return reply();
    }),
  );
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:preview");
  vi.spyOn(URL, "revokeObjectURL").mockReturnValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("WebChatPage", () => {
  it("has no composer while the agent is paused", () => {
    renderPage("paused");
    expect(screen.getByText("This chat is paused")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send" })).not.toBeInTheDocument();
  });

  it("says when the conversation cannot be loaded", async () => {
    replies[`${BASE}/conversation`] = () => Response.json({ error: "internal" }, { status: 500 });
    renderPage();
    expect(await screen.findByText("Unable to load this conversation.")).toBeInTheDocument();
  });

  it("sends text as JSON and shows the saved reply", async () => {
    renderPage();
    const composer = await screen.findByPlaceholderText("Write a message…");
    await userEvent.type(composer, " Hi {Enter}");

    expect(await screen.findByText("Hello there")).toBeInTheDocument();
    expect(bodySentTo(`${BASE}/messages`)).toEqual({ text: "Hi", uploadIds: [] });
    expect(bodySentTo(`${BASE}/uploads`)).toBeUndefined();
    expect(composer).toHaveValue("");
  });

  it("uploads images first and sends their uploadIds", async () => {
    renderPage();
    const image = new File(["png!"], "shot.png", { type: "image/png" });
    await attach([image, new File(["x"], "notes.txt", { type: "text/plain" })]);
    expect(screen.getByAltText("shot.png")).toBeInTheDocument();
    expect(screen.queryByAltText("notes.txt")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("Hello there")).toBeInTheDocument();
    expect(bodySentTo(`${BASE}/uploads`)).toEqual({
      files: [{ filename: "shot.png", contentType: "image/png", byteSize: 4 }],
    });
    expect(bodySentTo(PUT_URL)).toBe(image);
    expect(bodySentTo(`${BASE}/messages`)).toEqual({ text: "", uploadIds: ["upload-1"] });
  });

  it("drops an image removed before sending", async () => {
    renderPage();
    await attach([new File(["png!"], "shot.png", { type: "image/png" })]);
    await userEvent.click(screen.getByRole("button", { name: "Remove shot.png" }));
    expect(screen.queryByAltText("shot.png")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
  });

  it("sends no message when storage refuses the image", async () => {
    replies[PUT_URL] = () => new Response(null, { status: 403 });
    renderPage();
    await attach([new File(["png!"], "shot.png", { type: "image/png" })]);
    await userEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Unable to send that message right now."),
    );
    expect(bodySentTo(`${BASE}/messages`)).toBeUndefined();
  });

  it("explains a request blocked as automated traffic", async () => {
    replies[`${BASE}/messages`] = () => Response.json({ error: "bot_detected" }, { status: 403 });
    renderPage();
    await userEvent.type(await screen.findByPlaceholderText("Write a message…"), "Hi{Enter}");
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Automated traffic is not allowed on this chat."),
    );
  });
});
