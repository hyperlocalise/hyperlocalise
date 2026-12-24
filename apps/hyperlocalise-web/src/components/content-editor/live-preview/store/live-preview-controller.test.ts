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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { LIVE_PREVIEW_CHANNEL } from "@/lib/visual-context/live-preview-protocol";

import { LivePreviewController, type LivePreviewSessionResult } from "./live-preview-controller";
import { LivePreviewStore } from "./live-preview-store";

const SITE = "https://staging.example.com/{locale}/shop";
const ORIGIN = "https://staging.example.com";
const SESSION = { ok: true, token: "token", expiresInSeconds: 600 } as const;
const COUNTS = {
  fits: 0,
  clipped: 1,
  ellipsis: 0,
  overflow: 0,
  existing: 0,
  unknown: 0,
  unsupported: 0,
};

const page = { closed: false, focus: vi.fn(), postMessage: vi.fn() };
const createSession = vi.fn<(origin: string) => Promise<LivePreviewSessionResult>>();
let store: LivePreviewStore;
let controller: LivePreviewController;

function hello(overrides: { origin?: string; source?: unknown; data?: object } = {}) {
  window.dispatchEvent(
    Object.assign(new Event("message"), {
      origin: ORIGIN,
      source: page,
      data: {
        channel: LIVE_PREVIEW_CHANNEL,
        version: 1,
        type: "hello",
        projectId: "project_1",
        ...overrides.data,
      },
      ...("origin" in overrides ? { origin: overrides.origin } : {}),
      ...("source" in overrides ? { source: overrides.source } : {}),
    }),
  );
}

/** Opens the window and connects its page, the way the SDK does. */
async function connect() {
  const calls = page.postMessage.mock.calls.length;
  hello();
  await vi.waitFor(() => expect(page.postMessage).toHaveBeenCalledTimes(calls + 1));
  const [message, targetOrigin, [port]] = page.postMessage.mock.calls.at(-1) as [
    unknown,
    string,
    [MessagePort],
  ];
  const received: Record<string, unknown>[] = [];
  port.onmessage = (event) => received.push(event.data);
  port.postMessage({ type: "ready" });
  port.postMessage({ type: "strings", strings: [{ id: "s1", key: "cta", count: 2 }] });
  await vi.waitFor(() => expect(store.strings).not.toBeNull());
  return { message, targetOrigin, port, received };
}

describe("LivePreviewController", () => {
  beforeEach(() => {
    page.closed = false;
    page.postMessage.mockReset();
    createSession.mockReset().mockResolvedValue(SESSION);
    vi.spyOn(window, "open").mockReturnValue(page as unknown as Window);
    store = new LivePreviewStore();
    controller = new LivePreviewController(store, "project_1", createSession);
  });
  afterEach(() => {
    controller.close();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("opens the page for the language and connects it with a session for its origin", async () => {
    controller.open(SITE, "fr-FR");
    expect(String(vi.mocked(window.open).mock.calls[0]![0])).toBe(`${ORIGIN}/fr-FR/shop`);
    expect(store.status).toBe("waiting");

    const { message, targetOrigin } = await connect();
    expect(createSession).toHaveBeenCalledWith(ORIGIN);
    expect(message).toEqual({
      channel: LIVE_PREVIEW_CHANNEL,
      version: 1,
      type: "connect",
      projectId: "project_1",
      token: "token",
    });
    expect(targetOrigin).toBe(ORIGIN);
    expect(store.status).toBe("connected");
  });

  it.each([
    ["another origin", { origin: "https://evil.example" }],
    ["another window", { source: {} }],
    ["something else", { data: { type: "hi" } }],
  ])("answers no message from %s", async (_name, overrides) => {
    controller.open(SITE, "fr");
    hello(overrides);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(createSession).not.toHaveBeenCalled();
    expect(page.postMessage).not.toHaveBeenCalled();
    expect(store.status).toBe("waiting");
  });

  it.each([
    ["otherProject", { projectId: "project_2" }],
    ["otherVersion", { version: 2 }],
  ])("sends no session to a page with %s", (problem, data) => {
    controller.open(SITE, "fr");
    hello({ data });

    expect(store.problem).toBe(problem);
    expect(createSession).not.toHaveBeenCalled();
  });

  it("tells when the website may not show drafts, and sends the page nothing", async () => {
    createSession.mockResolvedValue({ ok: false, problem: "notAuthorized" });
    controller.open(SITE, "fr");
    hello();

    await vi.waitFor(() => expect(store.problem).toBe("notAuthorized"));
    expect(page.postMessage).not.toHaveBeenCalled();
  });

  it("sends each change once and keeps only the layout check of the last one", async () => {
    controller.open(SITE, "fr");
    const { port, received } = await connect();
    const draft = { locale: "fr", activeId: "s1", texts: [{ id: "s1", text: "Acheter" }] };
    controller.show(draft);
    controller.show({ ...draft });
    controller.show({ ...draft, texts: [{ id: "s1", text: "Acheter maintenant" }] });
    await vi.waitFor(() => expect(received).toHaveLength(2));
    expect(received).toMatchObject([
      { type: "texts", revision: 1 },
      { type: "texts", revision: 2, texts: [{ id: "s1", text: "Acheter maintenant" }] },
    ]);
    expect(store.activeCount).toBe(2);

    const layout = { type: "layout", id: "s1", viewportWidth: 390, counts: COUNTS };
    port.postMessage({ ...layout, revision: 1, viewportWidth: 1 });
    port.postMessage({ ...layout, revision: 2 });
    await vi.waitFor(() => expect(store.layout?.viewportWidth).toBe(390));
  });

  it("follows the window to its next page, with a new session", async () => {
    controller.open(SITE, "fr");
    const first = await connect();
    first.port.postMessage({ type: "bye" });
    await vi.waitFor(() => expect(store.status).toBe("waiting"));
    expect(store.strings).toBeNull();

    const second = await connect();
    expect(createSession).toHaveBeenCalledTimes(2);
    // The new page has seen no drafts, so the same draft is sent again.
    controller.show({ locale: "fr", activeId: null, texts: [] });
    await vi.waitFor(() => expect(second.received).toHaveLength(1));
  });

  it("disconnects the page when the editor closes or the language changes", async () => {
    controller.open(SITE, "fr");
    const { received } = await connect();
    controller.changeLocale("fr");
    expect(store.status).toBe("connected");

    controller.changeLocale("de");
    expect(store.status).toBe("idle");
    await vi.waitFor(() => expect(received).toEqual([{ type: "disconnect" }]));
    hello();
    expect(createSession).toHaveBeenCalledTimes(1);
  });

  it("says when the page refuses the session", async () => {
    controller.open(SITE, "fr");
    const { port } = await connect();
    port.postMessage({ type: "refused", reason: "unauthorized" });

    await vi.waitFor(() => expect(store.problem).toBe("notAuthorized"));
    expect(store.strings).toBeNull();
  });

  it("ignores a message that is not part of the protocol", async () => {
    controller.open(SITE, "fr");
    const { port } = await connect();
    port.postMessage({ type: "strings", strings: [{ id: "s1", key: "cta", count: "2" }] });
    port.postMessage({ type: "layout", html: "<b>" });
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(store.strings).toHaveLength(1);
    expect(store.layout).toBeNull();
  });

  it("renews the session at half its life, and ends when access is gone", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    controller.open(SITE, "fr");
    hello();
    await vi.advanceTimersByTimeAsync(0);
    const received: unknown[] = [];
    const [port] = page.postMessage.mock.calls[0]![2] as [MessagePort];
    port.onmessage = (event) => received.push(event.data);

    createSession.mockResolvedValueOnce({ ...SESSION, token: "next" });
    await vi.advanceTimersByTimeAsync(300_000);
    expect(createSession).toHaveBeenCalledTimes(2);

    createSession.mockResolvedValue({ ok: false, problem: "notAuthorized" });
    await vi.advanceTimersByTimeAsync(300_000);
    vi.useRealTimers();
    await vi.waitFor(() =>
      expect(received).toEqual([{ type: "renew", token: "next" }, { type: "disconnect" }]),
    );
    expect(store.problem).toBe("notAuthorized");
  });

  it("notices a blocked window, a slow page and a closed window", () => {
    vi.useFakeTimers();
    vi.mocked(window.open).mockReturnValueOnce(null);
    controller.open(SITE, "fr");
    expect(store.problem).toBe("popupBlocked");

    controller.open(SITE, "fr");
    vi.advanceTimersByTime(15_000);
    expect(store.isSlow).toBe(true);

    page.closed = true;
    vi.advanceTimersByTime(1_000);
    expect(store.status).toBe("idle");
    expect(store.problem).toBe("windowLost");
  });
});
