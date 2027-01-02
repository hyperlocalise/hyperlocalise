// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { startLivePreview, type LivePreview } from "./client";
import { CHANNEL } from "./protocol";

const EDITOR = "https://www.hyperlocalise.com";
const PROJECT = "project_1";

type EditorSide = { port: MessagePort; received: Record<string, unknown>[] };

const opener = { closed: false, postMessage: vi.fn() };
const fetchMock = vi.fn();
let preview: LivePreview | null = null;

function verified(overrides: Record<string, unknown> = {}) {
  return Response.json({
    livePreviewSession: {
      projectId: PROJECT,
      origin: window.location.origin,
      expiresInSeconds: 600,
      ...overrides,
    },
  });
}

function start() {
  preview = startLivePreview({ projectId: PROJECT });
  return preview;
}

function connect(
  overrides: { origin?: string; source?: unknown; data?: Record<string, unknown> } = {},
): EditorSide {
  const { port1, port2 } = new MessageChannel();
  const received: Record<string, unknown>[] = [];
  port1.onmessage = (event) => received.push(event.data);
  const event = new Event("message");
  Object.assign(event, {
    origin: overrides.origin ?? EDITOR,
    source: "source" in overrides ? overrides.source : opener,
    ports: [port2],
    data: {
      channel: CHANNEL,
      version: 1,
      type: "connect",
      projectId: PROJECT,
      token: "token",
      ...overrides.data,
    },
  });
  window.dispatchEvent(event);
  return { port: port1, received };
}

const text = () => document.querySelector("p")!.textContent;
const types = (editor: EditorSide) => editor.received.map(({ type }) => type);

async function connected() {
  start();
  const editor = connect();
  await vi.waitFor(() => expect(types(editor)).toContain("strings"));
  return editor;
}

function sendDraft(editor: EditorSide, draft: string, extra: Record<string, unknown> = {}) {
  editor.port.postMessage({
    type: "texts",
    revision: 1,
    locale: "fr",
    activeId: "s1",
    texts: [{ id: "s1", text: draft }],
    ...extra,
  });
}

/** Long enough for a message that must do nothing to have done something. */
const pause = () => new Promise((resolve) => setTimeout(resolve, 80));

describe("startLivePreview", () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    document.body.innerHTML = `<p data-i18n-key="cta">Buy now</p>`;
    opener.closed = false;
    opener.postMessage.mockReset();
    fetchMock.mockReset().mockImplementation(async () => verified());
    vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(window, "opener", { value: opener, configurable: true, writable: true });
  });
  afterEach(() => {
    preview?.stop();
    preview = null;
    vi.unstubAllGlobals();
  });

  it("does nothing on a page no editor opened", async () => {
    window.opener = null;
    start();
    const editor = connect({ source: null });
    await pause();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(editor.received).toEqual([]);
  });

  it("greets only the editor's origin and lists the page's strings once connected", async () => {
    const editor = await connected();

    expect(opener.postMessage).toHaveBeenCalledWith(
      { channel: CHANNEL, version: 1, type: "hello", projectId: PROJECT },
      EDITOR,
    );
    expect(editor.received).toEqual([
      { type: "ready" },
      { type: "strings", strings: [{ id: "s1", key: "cta", count: 1 }] },
    ]);
    expect(preview!.status).toBe("connected");
  });

  it.each([
    ["another origin", { origin: "https://evil.example" }],
    ["another window", { source: {} }],
    ["another project", { data: { projectId: "project_2" } }],
    ["another version", { data: { version: 2 } }],
    ["an unknown field", { data: { extra: true } }],
    ["no token", { data: { token: "" } }],
  ])("ignores a connect message from or with %s", async (_name, overrides) => {
    start();
    const editor = connect(overrides);
    await pause();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(editor.received).toEqual([]);
    expect(preview!.status).toBe("idle");
  });

  it.each([
    ["the server refuses it", () => Response.json({ error: "x" }, { status: 401 }), "unauthorized"],
    ["it is for another project", () => verified({ projectId: "project_2" }), "unauthorized"],
    ["it is for another origin", () => verified({ origin: "https://a.test" }), "unauthorized"],
    ["it has no lifetime", () => verified({ expiresInSeconds: 0 }), "unauthorized"],
    ["the server fails", () => new Response("", { status: 500 }), "unavailable"],
    ["the server can't be reached", () => Promise.reject(new TypeError("network")), "unavailable"],
  ])("refuses a session when %s", async (_name, answer, reason) => {
    fetchMock.mockImplementation(async () => answer());
    start();
    const editor = connect();
    await vi.waitFor(() => expect(editor.received).toEqual([{ type: "refused", reason }]));
    sendDraft(editor, "Acheter");
    await pause();

    expect(text()).toBe("Buy now");
    expect(preview!.status).toBe("idle");
  });

  it("shows drafts, reports the layout and restores the page on disconnect", async () => {
    const editor = await connected();
    sendDraft(editor, "Acheter");
    await vi.waitFor(() => expect(types(editor)).toContain("layout"));

    expect(text()).toBe("Acheter");
    expect(editor.received.at(-1)).toMatchObject({ type: "layout", revision: 1, id: "s1" });

    editor.port.postMessage({ type: "disconnect" });
    await vi.waitFor(() => expect(text()).toBe("Buy now"));
    expect(preview!.status).toBe("idle");
  });

  it.each([
    ["an unknown type", { type: "eval" }],
    ["an unknown field", { html: "<b>" }],
    ["a text that is not text", { texts: [{ id: "s1", text: 1 }] }],
    ["a bad revision", { revision: "2" }],
    ["an old revision", { revision: 0 }],
  ])("ignores a message with %s", async (_name, extra) => {
    const editor = await connected();
    sendDraft(editor, "Acheter", extra);
    await pause();

    expect(text()).toBe("Buy now");
    expect(preview!.status).toBe("connected");
  });

  it("restores the page when the session expires", async () => {
    fetchMock.mockImplementation(async () => verified({ expiresInSeconds: 0.3 }));
    const editor = await connected();
    sendDraft(editor, "Acheter");
    await vi.waitFor(() => expect(text()).toBe("Acheter"));
    await vi.waitFor(() => expect(types(editor)).toContain("bye"));

    expect(text()).toBe("Buy now");
  });

  it("runs on with a renewed session, and ends when the renewal is refused", async () => {
    fetchMock.mockImplementationOnce(async () => verified({ expiresInSeconds: 0.3 }));
    const editor = await connected();
    editor.port.postMessage({ type: "renew", token: "next" });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(preview!.status).toBe("connected");

    fetchMock.mockImplementation(async () => new Response("", { status: 401 }));
    editor.port.postMessage({ type: "renew", token: "last" });
    await vi.waitFor(() => expect(types(editor)).toContain("refused"));
    expect(preview!.status).toBe("idle");
  });

  it("restores the page when the editor's window closes", async () => {
    const editor = await connected();
    sendDraft(editor, "Acheter");
    await vi.waitFor(() => expect(text()).toBe("Acheter"));

    opener.closed = true;
    await vi.waitFor(() => expect(text()).toBe("Buy now"), { timeout: 2_000 });
  });

  it("says goodbye when the page goes away, and hello when it comes back", async () => {
    const editor = await connected();
    window.dispatchEvent(new Event("pagehide"));
    await vi.waitFor(() => expect(types(editor)).toContain("bye"));

    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    expect(opener.postMessage).toHaveBeenCalledTimes(2);
  });
});
