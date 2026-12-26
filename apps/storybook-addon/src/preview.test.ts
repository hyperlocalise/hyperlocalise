import { beforeEach, describe, expect, it } from "vite-plus/test";

import { createHyperlocalisePreview, type PreviewContext } from "./preview";
import { STATE_GLOBAL, type HyperlocaliseCanvasGlobal } from "./state";

type Listener = (...args: unknown[]) => void;

class FakeChannel {
  private listeners = new Map<string, Listener[]>();

  on(event: string, listener: Listener): void {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
  }

  emit(event: string, payload?: unknown): void {
    for (const listener of this.listeners.get(event) ?? []) listener(payload);
  }

  phase(storyId: string, newPhase: string): void {
    this.emit("storyRenderPhaseChanged", { storyId, newPhase, renderId: 1 });
  }
}

function story(id: string, hyperlocalise?: unknown, viewMode = "story"): PreviewContext {
  return {
    id,
    title: "Checkout/Pay",
    name: id,
    viewMode,
    parameters: hyperlocalise === undefined ? {} : { hyperlocalise },
  };
}

function state() {
  return (globalThis as unknown as Record<string, HyperlocaliseCanvasGlobal>)[STATE_GLOBAL]!.state;
}

/** Storybook's order for one render: phases, then `beforeEach` after loading, then completion. */
function render(
  channel: FakeChannel,
  preview: ReturnType<typeof createHyperlocalisePreview>,
  context: PreviewContext,
) {
  channel.phase(context.id, "preparing");
  channel.phase(context.id, "loading");
  preview.beforeEach(context);
  channel.phase(context.id, "rendering");
}

describe("preview state", () => {
  let channel: FakeChannel;
  let preview: ReturnType<typeof createHyperlocalisePreview>;

  beforeEach(() => {
    delete (globalThis as Record<string, unknown>)[STATE_GLOBAL];
    channel = new FakeChannel();
    preview = createHyperlocalisePreview(() => channel);
  });

  it("starts empty", () => {
    expect(state()).toBeNull();
  });

  it("is pending until the story completes, then ready with its settings", () => {
    render(channel, preview, story("a--one", { viewports: [375] }));
    expect(state()).toEqual({ status: "pending", storyId: "a--one" });

    channel.phase("a--one", "completed");
    expect(state()).toMatchObject({
      status: "ready",
      storyId: "a--one",
      settings: { storyId: "a--one", viewports: [{ width: 375, height: null }] },
    });
  });

  it("never reports the previous story's settings after a switch", () => {
    render(channel, preview, story("a--one", { viewports: [375] }));
    channel.phase("a--one", "completed");

    channel.phase("a--two", "preparing");
    expect(state()).toEqual({ status: "pending", storyId: "a--two" });

    // A late event from the story that is no longer shown changes nothing.
    channel.phase("a--one", "completed");
    channel.phase("a--one", "errored");
    expect(state()).toEqual({ status: "pending", storyId: "a--two" });

    channel.phase("a--two", "loading");
    preview.beforeEach(story("a--two", { viewports: [768] }));
    channel.phase("a--two", "completed");
    expect(state()).toMatchObject({
      status: "ready",
      storyId: "a--two",
      settings: { viewports: [{ width: 768 }] },
    });
  });

  it("goes back to pending when the same story re-renders", () => {
    render(channel, preview, story("a--one"));
    channel.phase("a--one", "completed");
    channel.phase("a--one", "loading");
    expect(state()).toEqual({ status: "pending", storyId: "a--one" });
  });

  it("reports invalid configuration as soon as it is read, and keeps it after rendering", () => {
    render(channel, preview, story("a--one", { viewports: "wide" }));
    expect(state()).toEqual({
      status: "invalid",
      storyId: "a--one",
      problems: [
        {
          code: "invalid_type",
          path: "hyperlocalise.viewports",
          message: "must be an array, not a string",
        },
      ],
    });
    channel.phase("a--one", "completed");
    channel.phase("a--one", "errored");
    expect(state()?.status).toBe("invalid");
  });

  it("reports render errors as failed, with the error message", () => {
    render(channel, preview, story("a--one"));
    channel.emit("storyThrewException", { name: "Error", message: "Boom" });
    channel.phase("a--one", "errored");
    expect(state()).toEqual({ status: "failed", storyId: "a--one", error: { message: "Boom" } });
  });

  it("reports a story that fails before beforeEach", () => {
    channel.phase("a--one", "preparing");
    channel.emit("storyErrored", { title: "Missing export", description: "…" });
    channel.phase("a--one", "errored");
    expect(state()).toEqual({
      status: "failed",
      storyId: "a--one",
      error: { message: "Missing export" },
    });
  });

  it("reports a play function error even when Storybook goes on to complete", () => {
    render(channel, preview, story("a--one"));
    channel.emit("playFunctionThrewException", { message: "expected button" });
    channel.phase("a--one", "completed");
    expect(state()).toEqual({
      status: "failed",
      storyId: "a--one",
      error: { message: "expected button" },
    });
  });

  it("ignores stories rendered on docs pages", () => {
    preview.beforeEach(story("a--one", { viewports: "wide" }, "docs"));
    expect(state()).toBeNull();
  });

  it("works when beforeEach runs before the first phase event is seen", () => {
    preview.beforeEach(story("a--one"));
    channel.phase("a--one", "completed");
    expect(state()?.status).toBe("ready");
  });

  it("publishes a copy that later changes do not mutate", () => {
    render(channel, preview, story("a--one"));
    channel.phase("a--one", "completed");
    const ready = state();
    channel.phase("a--one", "loading");
    expect(ready?.status).toBe("ready");
  });
});
