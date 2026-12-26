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
import path from "node:path";
import { fileURLToPath } from "node:url";

import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const TEST_UTILS = "@storybook/addon-vitest/internal/test-utils";
const phoneTestUtils = path.join(rootDir, ".storybook/phone-test-utils.ts");

/** Shows each page at rest, without the `play` that tests it on a wide screen. */
const withoutPlay = {
  name: "phone-stories-without-play",
  enforce: "pre" as const,
  resolveId(id: string, importer?: string) {
    return id === TEST_UTILS && importer !== phoneTestUtils ? phoneTestUtils : undefined;
  },
};

// Opens every page story at 375px with a touch screen, and fails on what breaks the phone rules in
// DESIGN.md. The checks are in .storybook/phone-page.ts.
export default defineConfig({
  plugins: [
    withoutPlay,
    storybookTest({
      configDir: path.join(rootDir, ".storybook"),
      initialGlobals: { viewport: { value: "phone", isRotated: false } },
    }),
  ],
  optimizeDeps: { force: true },
  resolve: { tsconfigPaths: true },
  test: {
    name: "phone",
    isolate: false,
    testTimeout: 30_000,
    env: { VITE_STORYBOOK_A11Y_TEST: "off", VITE_STORYBOOK_PHONE_TEST: "true" },
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({
        launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
        contextOptions: { hasTouch: true, isMobile: true },
      }),
      instances: [{ browser: "chromium" }],
    },
  },
});
