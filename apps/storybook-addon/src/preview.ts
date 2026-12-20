/**
 * Preview annotations. Storybook loads this file in the story canvas when the addon is
 * registered. It imports nothing from Storybook, so it works with any renderer.
 *
 * The state follows Storybook's render phases for the story in the canvas:
 * `preparing`/`loading` → pending, `beforeEach` → settings resolved (or invalid),
 * `completed` → ready, `errored` → failed. Every phase event names its story, so an event
 * for a story that is no longer shown never changes the state.
 */
import { PARAMETER_KEY, resolveStorySettings, type HyperlocaliseStorySettings } from "./parameters";
import {
  STATE_EVENT,
  STATE_GLOBAL,
  STATE_VERSION,
  type HyperlocaliseCanvasGlobal,
  type HyperlocaliseStoryState,
} from "./state";

const STORY_RENDER_PHASE_CHANGED = "storyRenderPhaseChanged";
const STORY_THREW_EXCEPTION = "storyThrewException";
const STORY_ERRORED = "storyErrored";
const PLAY_FUNCTION_THREW_EXCEPTION = "playFunctionThrewException";

interface Channel {
  on(event: string, listener: (...args: any[]) => void): void;
}

interface RenderPhaseEvent {
  newPhase?: string;
  storyId?: string;
}

/** The part of Storybook's story context this addon reads. */
export interface PreviewContext {
  id: string;
  title: string;
  name: string;
  viewMode?: string;
  parameters: Record<string, unknown>;
}

interface Tracker {
  /** The story the canvas is rendering, from the latest phase event or `beforeEach`. */
  storyId: string | null;
  /** Settings of `storyId`, set by `beforeEach` and published as ready on `completed`. */
  settings: HyperlocaliseStorySettings | null;
  /** The last error message of `storyId`'s current render. */
  error: string | null;
}

function canvasGlobal(): HyperlocaliseCanvasGlobal {
  const target = globalThis as unknown as Record<string, HyperlocaliseCanvasGlobal | undefined>;
  let current = target[STATE_GLOBAL];
  if (!current || current.version !== STATE_VERSION) {
    current = { version: STATE_VERSION, state: null };
    target[STATE_GLOBAL] = current;
  }
  return current;
}

function publish(state: HyperlocaliseStoryState): void {
  // Freeze a structured copy so the runner never sees a half-updated object.
  canvasGlobal().state = JSON.parse(JSON.stringify(state)) as HyperlocaliseStoryState;
  const target = globalThis as { dispatchEvent?: (event: Event) => boolean };
  if (typeof target.dispatchEvent === "function" && typeof CustomEvent === "function") {
    target.dispatchEvent(new CustomEvent(STATE_EVENT, { detail: canvasGlobal().state }));
  }
}

function browserSelectorCheck(): ((selector: string) => boolean) | undefined {
  if (typeof document === "undefined") return undefined;
  return (selector) => {
    try {
      document.createDocumentFragment().querySelector(selector);
      return true;
    } catch {
      return false;
    }
  };
}

function errorMessage(value: unknown, fallback: string): string {
  if (value && typeof value === "object") {
    const record = value as { message?: unknown; title?: unknown; description?: unknown };
    for (const candidate of [record.message, record.title, record.description]) {
      if (typeof candidate === "string" && candidate.trim() !== "") return candidate;
    }
  }
  return typeof value === "string" && value.trim() !== "" ? value : fallback;
}

/** Creates the tracker. Exported for tests; Storybook uses the instance below. */
export function createHyperlocalisePreview(getChannel: () => Channel | undefined) {
  const tracker: Tracker = { storyId: null, settings: null, error: null };
  let subscribedTo: Channel | undefined;

  function start(storyId: string): void {
    tracker.storyId = storyId;
    tracker.settings = null;
    tracker.error = null;
    publish({ status: "pending", storyId });
  }

  function fail(message: string): void {
    const storyId = tracker.storyId;
    if (storyId === null) return;
    const state = canvasGlobal().state;
    // A configuration error is reported first: it is what the author has to fix.
    if (state?.storyId === storyId && state.status === "invalid") return;
    tracker.error ??= message;
    publish({ status: "failed", storyId, error: { message: tracker.error } });
  }

  function onPhase(event: RenderPhaseEvent): void {
    const { newPhase, storyId } = event ?? {};
    if (typeof storyId !== "string" || typeof newPhase !== "string") return;
    if (newPhase === "preparing" || newPhase === "loading") {
      if (newPhase === "loading" && tracker.storyId === storyId && tracker.error === null) {
        // `loading` follows `preparing` for the same render; keep the state pending.
        const state = canvasGlobal().state;
        if (state?.status === "pending" && state.storyId === storyId) return;
      }
      start(storyId);
      return;
    }
    if (storyId !== tracker.storyId) return;
    if (newPhase === "errored") {
      fail(`Story ${storyId} failed to render`);
      return;
    }
    if (newPhase === "completed") {
      const state = canvasGlobal().state;
      if (state?.storyId !== storyId || state.status !== "pending") return;
      if (tracker.error !== null) {
        publish({ status: "failed", storyId, error: { message: tracker.error } });
      } else if (tracker.settings) {
        publish({ status: "ready", storyId, settings: tracker.settings });
      }
    }
  }

  function subscribe(): void {
    const channel = getChannel();
    if (!channel || channel === subscribedTo) return;
    subscribedTo = channel;
    channel.on(STORY_RENDER_PHASE_CHANGED, onPhase);
    const onError = (error: unknown) => fail(errorMessage(error, "The story threw an error"));
    channel.on(STORY_THREW_EXCEPTION, onError);
    channel.on(STORY_ERRORED, onError);
    channel.on(PLAY_FUNCTION_THREW_EXCEPTION, onError);
  }

  function beforeEach(context: PreviewContext): void {
    subscribe();
    // Docs pages render many stories at once; capture loads one story in story mode.
    if (context.viewMode === "docs") return;
    if (tracker.storyId !== context.id) start(context.id);
    const result = resolveStorySettings(
      { id: context.id, title: context.title, name: context.name },
      context.parameters?.[PARAMETER_KEY],
      { isValidSelector: browserSelectorCheck() },
    );
    if (result.ok) {
      tracker.settings = result.settings;
    } else {
      tracker.settings = null;
      publish({ status: "invalid", storyId: context.id, problems: result.problems });
    }
  }

  canvasGlobal();
  subscribe();
  return { beforeEach, onPhase, tracker };
}

const preview = createHyperlocalisePreview(
  () => (globalThis as { __STORYBOOK_ADDONS_CHANNEL__?: Channel }).__STORYBOOK_ADDONS_CHANNEL__,
);

export const beforeEach = (context: PreviewContext): void => preview.beforeEach(context);

export default { beforeEach };
