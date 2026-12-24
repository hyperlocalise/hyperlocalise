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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createApiClient } from "@/lib/api-client";

import { createChatRunApi } from "./chat-run-api";

const conversationUrl = "/api/orgs/acme/conversations/conv_1/chat";

function stubFetch(response: Response) {
  const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function createApi() {
  return createChatRunApi(createApiClient(), "acme");
}

describe("createChatRunApi", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("starts a turn with the message and the string that was focused", async () => {
    const fetchMock = stubFetch(new Response("data: [DONE]\n\n"));
    const pageContext = {
      kind: "content-editor-segment" as const,
      segmentId: "seg-1",
      key: "home.welcome",
      sourceText: "Welcome",
    };

    await createApi().startRun({
      conversationId: "conv_1",
      messageId: "msg_1",
      text: "Hello",
      pageContext,
      signal: new AbortController().signal,
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(conversationUrl);
    expect(JSON.parse(init?.body as string)).toMatchObject({
      pageContext,
      messages: [{ id: "msg_1", role: "user", parts: [{ type: "text", text: "Hello" }] }],
    });
  });

  it("leaves the page context out when no string was focused", async () => {
    const fetchMock = stubFetch(new Response("data: [DONE]\n\n"));

    await createApi().startRun({
      conversationId: "conv_1",
      messageId: "msg_1",
      text: "Hello",
      signal: new AbortController().signal,
    });

    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init?.body as string)).not.toHaveProperty("pageContext");
  });

  it("reads no turn as null", async () => {
    stubFetch(Response.json({ run: null }));
    await expect(createApi().getRun("conv_1")).resolves.toBeNull();
  });

  it.each([
    [202, true],
    [404, false],
  ])("answers a stop request with status %i as %s", async (status, stopped) => {
    stubFetch(Response.json({}, { status }));
    await expect(createApi().cancelRun("conv_1")).resolves.toBe(stopped);
  });

  it("fails when the stop request is refused", async () => {
    stubFetch(Response.json({ error: "forbidden" }, { status: 403 }));
    await expect(createApi().cancelRun("conv_1")).rejects.toThrow();
  });
});
