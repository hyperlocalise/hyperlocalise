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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const {
  chatConstructorMock,
  createSlackAdapterMock,
  findSlackConnectorForOrganizationMock,
  getInstallationMock,
  getSlackConnectorTeamIdMock,
  initializeMock,
  postChannelMessageMock,
  postBlocksMock,
  postMessageMock,
  withBotTokenMock,
} = vi.hoisted(() => ({
  chatConstructorMock: vi.fn(),
  createSlackAdapterMock: vi.fn(() => ({ kind: "slack-adapter" })),
  findSlackConnectorForOrganizationMock: vi.fn(),
  getInstallationMock: vi.fn(),
  getSlackConnectorTeamIdMock: vi.fn(),
  initializeMock: vi.fn(),
  postChannelMessageMock: vi.fn(async (): Promise<unknown> => undefined),
  postMessageMock: vi.fn(async (): Promise<unknown> => undefined),
  postBlocksMock: vi.fn(async () => ({ ts: "1700000000.000300" })),
  withBotTokenMock: vi.fn(async <T>(_token: string, fn: () => T) => fn()),
}));

vi.mock("@/lib/env", () => ({
  env: {
    SLACK_CLIENT_ID: "test-client-id",
    SLACK_CLIENT_SECRET: "test-client-secret",
    SLACK_SIGNING_SECRET: "test-signing-secret",
  },
}));

vi.mock("@/lib/agents/runtime/state", () => ({
  createChatStateAdapter: vi.fn(() => ({ kind: "state-adapter" })),
}));

vi.mock("@/lib/agents/slack/helpers", () => ({
  findSlackConnectorForOrganization: findSlackConnectorForOrganizationMock,
  getSlackConnectorTeamId: getSlackConnectorTeamIdMock,
}));

vi.mock("@chat-adapter/slack", () => ({
  createSlackAdapter: createSlackAdapterMock,
}));

vi.mock("chat", () => ({
  Chat: class MockChat {
    constructor(config: unknown) {
      chatConstructorMock(config);
    }

    initialize() {
      return initializeMock();
    }

    getAdapter(adapterName: string) {
      return {
        adapterName,
        getInstallation: getInstallationMock,
        postChannelMessage: postChannelMessageMock,
        postMessage: postMessageMock,
        webClient: { chat: { postMessage: postBlocksMock } },
        withBotToken: withBotTokenMock,
      };
    }
  },
}));

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((promiseResolve, promiseReject) => {
    resolve = promiseResolve;
    reject = promiseReject;
  });

  return { promise, reject, resolve };
}

async function waitForInitializeCall() {
  await vi.waitFor(() => {
    expect(initializeMock.mock.calls.length).toBeGreaterThan(0);
  });
}

async function loadPostSlackChannelMessage() {
  vi.resetModules();
  return import("./post-channel-message");
}

describe("postSlackChannelMessage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findSlackConnectorForOrganizationMock.mockResolvedValue({
      id: "connector-1",
      config: { teamId: "T123" },
    });
    getSlackConnectorTeamIdMock.mockReturnValue("T123");
    getInstallationMock.mockResolvedValue({ botToken: "xoxb-token" });
    withBotTokenMock.mockImplementation(async <T>(_token: string, fn: () => T) => fn());
    postChannelMessageMock.mockResolvedValue(undefined);
    initializeMock.mockResolvedValue(undefined);
  });

  it("returns the ts of the message it posted to the channel", async () => {
    postChannelMessageMock.mockResolvedValueOnce({
      id: "1700000000.000100",
      threadId: "slack:C123:1700000000.000100",
      raw: { ts: "1700000000.000100" },
    });
    const { postSlackChannelMessage } = await loadPostSlackChannelMessage();

    await expect(
      postSlackChannelMessage({ organizationId: "org-1", channelId: "C123", text: "hello" }),
    ).resolves.toEqual({ ts: "1700000000.000100" });
    expect(postChannelMessageMock).toHaveBeenCalledWith("slack:C123", { markdown: "hello" });
    expect(postMessageMock).not.toHaveBeenCalled();
  });

  it("posts a reply in the thread it is given", async () => {
    postMessageMock.mockResolvedValueOnce({ id: "1700000000.000200", raw: {} });
    const { postSlackChannelMessage } = await loadPostSlackChannelMessage();

    await expect(
      postSlackChannelMessage({
        organizationId: "org-1",
        channelId: "C123",
        text: "reply",
        threadTs: "1700000000.000100",
      }),
    ).resolves.toEqual({ ts: "1700000000.000200" });
    expect(postMessageMock).toHaveBeenCalledWith("slack:C123:1700000000.000100", {
      markdown: "reply",
    });
    expect(postChannelMessageMock).not.toHaveBeenCalled();
  });

  it("uploads files with the reply", async () => {
    const files = [{ data: Buffer.from("{}"), filename: "fr.json", mimeType: "application/json" }];
    const { postSlackChannelMessage } = await loadPostSlackChannelMessage();

    await postSlackChannelMessage({
      organizationId: "org-1",
      channelId: "C123",
      text: "reply",
      threadTs: "1700000000.000100",
      files,
    });
    expect(postMessageMock).toHaveBeenCalledWith("slack:C123:1700000000.000100", {
      markdown: "reply",
      files,
    });
  });

  it("posts the files first, then the text with a button under it", async () => {
    const files = [{ data: Buffer.from("{}"), filename: "fr.json" }];
    const url = "https://app.example.com/org/acme/jobs/1";
    const { postSlackChannelMessage } = await loadPostSlackChannelMessage();

    await expect(
      postSlackChannelMessage({
        organizationId: "org-1",
        channelId: "C123",
        text: "🟢 **Translated:** `a<b>.json`",
        threadTs: "1700000000.000100",
        files,
        button: { text: "Open the job", url },
      }),
    ).resolves.toEqual({ ts: "1700000000.000300" });
    expect(postMessageMock).toHaveBeenCalledWith("slack:C123:1700000000.000100", {
      markdown: "",
      files,
    });
    expect(postBlocksMock).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: "C123",
        thread_ts: "1700000000.000100",
        text: "🟢 Translated: a&lt;b&gt;.json",
        blocks: [
          { type: "markdown", text: "🟢 **Translated:** `a<b>.json`" },
          expect.objectContaining({ elements: [expect.objectContaining({ url })] }),
        ],
      }),
    );
  });

  it("shares initialization across concurrent callers before posting messages", async () => {
    const initialized = createDeferred<void>();
    initializeMock.mockReturnValueOnce(initialized.promise);
    const { postSlackChannelMessage } = await loadPostSlackChannelMessage();

    const firstPost = postSlackChannelMessage({
      organizationId: "org-1",
      channelId: "C123",
      text: "first",
    });
    await waitForInitializeCall();

    const secondPost = postSlackChannelMessage({
      organizationId: "org-1",
      channelId: "slack:C123",
      text: "second",
    });
    await Promise.resolve();

    expect(chatConstructorMock).toHaveBeenCalledOnce();
    expect(createSlackAdapterMock).toHaveBeenCalledOnce();
    expect(initializeMock).toHaveBeenCalledOnce();
    expect(postChannelMessageMock).not.toHaveBeenCalled();

    initialized.resolve();
    await Promise.all([firstPost, secondPost]);

    expect(getInstallationMock).toHaveBeenCalledWith("T123");
    expect(withBotTokenMock).toHaveBeenCalledTimes(2);
    expect(withBotTokenMock).toHaveBeenNthCalledWith(1, "xoxb-token", expect.any(Function), {
      installationId: "T123",
    });
    expect(postChannelMessageMock).toHaveBeenCalledTimes(2);
    expect(postChannelMessageMock).toHaveBeenNthCalledWith(1, "slack:C123", {
      markdown: "first",
    });
    expect(postChannelMessageMock).toHaveBeenNthCalledWith(2, "slack:C123", {
      markdown: "second",
    });
  });

  it("fails when the organization has no Slack connector team", async () => {
    getSlackConnectorTeamIdMock.mockReturnValueOnce(null);
    const { postSlackChannelMessage } = await loadPostSlackChannelMessage();

    await expect(
      postSlackChannelMessage({
        organizationId: "org-1",
        channelId: "C123",
        text: "hello",
      }),
    ).rejects.toThrow("Slack is not connected for this organization.");

    expect(getInstallationMock).not.toHaveBeenCalled();
    expect(postChannelMessageMock).not.toHaveBeenCalled();
  });

  it("fails when the Slack installation token is missing", async () => {
    getInstallationMock.mockResolvedValueOnce(null);
    const { postSlackChannelMessage } = await loadPostSlackChannelMessage();

    await expect(
      postSlackChannelMessage({
        organizationId: "org-1",
        channelId: "C123",
        text: "hello",
      }),
    ).rejects.toThrow("Slack installation not found for this organization.");

    expect(postChannelMessageMock).not.toHaveBeenCalled();
  });
});
