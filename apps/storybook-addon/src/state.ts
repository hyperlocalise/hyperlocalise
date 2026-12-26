import type { HyperlocaliseStorySettings, SettingsProblem } from "./parameters";

/**
 * The capture runner reads `window[STATE_GLOBAL]` in the story canvas (`iframe.html`).
 * The addon also dispatches `STATE_EVENT` on `window` with the state as `detail` each time
 * it changes.
 */
export const STATE_GLOBAL = "__HYPERLOCALISE_STORYBOOK__";
export const STATE_EVENT = "hyperlocalise:storystate";
export const STATE_VERSION = 1;

export type HyperlocaliseStoryState =
  /** The story is loading or rendering. Its settings are not final yet. */
  | { status: "pending"; storyId: string }
  /** The story finished rendering and its settings are valid. */
  | { status: "ready"; storyId: string; settings: HyperlocaliseStorySettings }
  /** `parameters.hyperlocalise` is invalid. Fix the story; capturing it would be wrong. */
  | { status: "invalid"; storyId: string; problems: SettingsProblem[] }
  /** The story threw while loading, rendering or playing. */
  | { status: "failed"; storyId: string; error: { message: string } };

export interface HyperlocaliseCanvasGlobal {
  version: typeof STATE_VERSION;
  state: HyperlocaliseStoryState | null;
}
