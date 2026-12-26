/**
 * Helpers for the capture runner. They take a Playwright `Page` (or anything with the same
 * `waitForFunction`) and do not import Playwright.
 */
import type { HyperlocaliseStorySettings } from "./parameters";
import { STATE_GLOBAL, type HyperlocaliseStoryState } from "./state";

export const DEFAULT_WAIT_TIMEOUT_MS = 30_000;

/** The `Page` methods the helpers use. */
export interface PageLike {
  waitForFunction<Arg>(
    pageFunction: (arg: Arg) => unknown,
    arg: Arg,
    options?: { timeout?: number; polling?: number | "raf" },
  ): Promise<{ jsonValue(): Promise<unknown>; dispose(): Promise<void> }>;
}

export type SettledStoryState = Exclude<HyperlocaliseStoryState, { status: "pending" }>;

export interface WaitOptions {
  timeout?: number;
}

/**
 * Waits until the canvas has finished the story `storyId`, then returns its state:
 * `ready` with the settings, `invalid` with the configuration problems, or `failed` with the
 * render error. The state of any other story is never returned, so a story switch cannot give
 * stale settings. Rejects with Playwright's timeout error when the addon is not registered or
 * the story never settles.
 */
export async function waitForStoryState(
  page: PageLike,
  storyId: string,
  options: WaitOptions = {},
): Promise<SettledStoryState> {
  const handle = await page.waitForFunction(
    ({ globalName, id }) => {
      const state = (
        window as unknown as Record<
          string,
          { state?: { storyId?: string; status?: string } } | undefined
        >
      )[globalName]?.state;
      return state && state.storyId === id && state.status !== "pending" ? state : null;
    },
    { globalName: STATE_GLOBAL, id: storyId },
    { timeout: options.timeout ?? DEFAULT_WAIT_TIMEOUT_MS },
  );
  try {
    return (await handle.jsonValue()) as SettledStoryState;
  } finally {
    await handle.dispose();
  }
}

export class HyperlocaliseStoryError extends Error {
  constructor(readonly state: Exclude<SettledStoryState, { status: "ready" }>) {
    super(
      state.status === "invalid"
        ? `Story ${state.storyId} has invalid parameters.hyperlocalise:\n${state.problems
            .map((problem) => `  ${problem.path}: ${problem.message}`)
            .join("\n")}`
        : `Story ${state.storyId} failed to render: ${state.error.message}`,
    );
    this.name = "HyperlocaliseStoryError";
  }
}

/** Like `waitForStoryState`, but returns the settings and throws `HyperlocaliseStoryError` otherwise. */
export async function waitForStorySettings(
  page: PageLike,
  storyId: string,
  options: WaitOptions = {},
): Promise<HyperlocaliseStorySettings> {
  const state = await waitForStoryState(page, storyId, options);
  if (state.status !== "ready") throw new HyperlocaliseStoryError(state);
  return state.settings;
}

/**
 * The isolated canvas URL of a story, with Storybook globals for a locale or variant, such as
 * `{ locale: "fr", theme: "dark" }`.
 */
export function storyCanvasUrl(
  storybookUrl: string,
  storyId: string,
  globals: Record<string, string> = {},
): string {
  const base = storybookUrl.endsWith("/") ? storybookUrl : `${storybookUrl}/`;
  const url = new URL("iframe.html", base);
  url.searchParams.set("id", storyId);
  url.searchParams.set("viewMode", "story");
  const entries = Object.entries(globals).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (entries.length > 0) {
    url.searchParams.set("globals", entries.map(([name, value]) => `${name}:${value}`).join(";"));
  }
  return url.toString();
}
