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
import type { TestContext } from "vite-plus/test";

// @ts-expect-error -- the package has no types for what its own plugin imports
import * as testUtils from "@storybook/addon-vitest/internal/test-utils";

type Annotations = { play?: unknown; title?: string; parameters?: { layout?: string } };
type StoryTest = { story: Annotations; meta: Annotations };

const { convertToFilePath, testStory } = testUtils as {
  convertToFilePath: (url: string) => string;
  testStory: (test: StoryTest) => (context: TestContext) => Promise<void>;
};

/** Pages only. Components on their own have no phone layout to check. */
const OTHER_STORIES = /^(UI|Marketing|Emails)\//i;

function testPageAtRest({ story, meta, ...test }: StoryTest): ReturnType<typeof testStory> {
  const layout = story.parameters?.layout ?? meta.parameters?.layout;
  if (layout !== "fullscreen" || OTHER_STORIES.test(meta.title ?? "")) {
    return async (context) => context.skip();
  }
  // A `play` is written for a wide screen, and the check wants the page as people first see it.
  return testStory({
    ...test,
    story: { ...story, play: undefined },
    meta: { ...meta, play: undefined },
  });
}

// What the Storybook plugin imports in place of its own `testStory`: see vite.phone-stories.config.ts.
export { convertToFilePath, testPageAtRest as testStory };
