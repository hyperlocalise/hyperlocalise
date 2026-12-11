import {
  hyperlocaliseScreenshot,
  type HyperlocaliseScreenshotOptions,
  type HyperlocaliseScreenshotResult,
  type PageLike,
} from "./playwright";

/** The parts of the Storybook test-runner context the helper uses. */
export interface StoryContextLike {
  id: string;
  title: string;
  name: string;
}

export interface StorybookScreenshotOptions extends HyperlocaliseScreenshotOptions {
  /** Names the screenshot. Default: `<title>/<name>`, for example `Checkout/Pay button`. */
  screenshotName?: (context: StoryContextLike) => string;
}

/** Captures the story the Storybook test-runner just rendered, with its key markers. */
export function hyperlocaliseStoryScreenshot(
  page: PageLike,
  context: StoryContextLike,
  options: StorybookScreenshotOptions = {},
): Promise<HyperlocaliseScreenshotResult> {
  const { screenshotName, ...rest } = options;
  const name = screenshotName ? screenshotName(context) : `${context.title}/${context.name}`;
  return hyperlocaliseScreenshot(page, name, { selector: "#storybook-root", ...rest });
}

/**
 * Test-runner hooks that capture every story. Spread them into `.storybook/test-runner.ts`:
 *
 * ```ts
 * const config: TestRunnerConfig = { ...hyperlocaliseTestRunner() };
 * export default config;
 * ```
 */
export function hyperlocaliseTestRunner(options: StorybookScreenshotOptions = {}): {
  postVisit(page: PageLike, context: StoryContextLike): Promise<void>;
} {
  return {
    async postVisit(page, context) {
      await hyperlocaliseStoryScreenshot(page, context, options);
    },
  };
}
