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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { tokenMock } = vi.hoisted(() => ({ tokenMock: vi.fn() }));

vi.mock("@/lib/agents/slack/post-channel-message", () => ({
  getSlackBotTokenForOrganization: tokenMock,
}));

import { getSlackThreadUrl, parseSlackThreadId } from "./slack-thread";

const input = { organizationId: "org-1", threadId: "slack:C0123456789:1700000000.000100" };
const fetchMock = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  tokenMock.mockResolvedValue("xoxb-test");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseSlackThreadId", () => {
  it("reads a thread and refuses anything else", () => {
    expect(parseSlackThreadId(input.threadId)).toEqual({
      channelId: "C0123456789",
      threadTs: "1700000000.000100",
    });
    expect(parseSlackThreadId("slack:C0123456789:")).toBeNull();
    expect(parseSlackThreadId("github:acme/app:12")).toBeNull();
    expect(parseSlackThreadId(null)).toBeNull();
  });
});

describe("getSlackThreadUrl", () => {
  it("asks Slack for the link", async () => {
    const permalink = "https://acme.slack.com/archives/C0123456789/p1700000000000100";
    fetchMock.mockResolvedValueOnce(Response.json({ ok: true, permalink }));

    await expect(getSlackThreadUrl(input)).resolves.toBe(permalink);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(
      "https://slack.com/api/chat.getPermalink?channel=C0123456789&message_ts=1700000000.000100",
    );
    expect(init.headers).toEqual({ Authorization: "Bearer xoxb-test" });
  });

  it.each([
    ["refuses", () => Promise.resolve(Response.json({ ok: false, error: "message_not_found" }))],
    ["cannot be reached", () => Promise.reject(new Error("fetch failed"))],
  ])("builds the link itself when Slack %s", async (_case, answer) => {
    fetchMock.mockImplementationOnce(answer);
    await expect(getSlackThreadUrl(input)).resolves.toBe(
      "https://slack.com/archives/C0123456789/p1700000000000100",
    );
  });
});
