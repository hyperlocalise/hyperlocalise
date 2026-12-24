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
import type { Page } from "playwright";
import { expect, vi } from "vite-plus/test";

const COPIED = { timeout: 15_000, interval: 250 };

/** Replaces the clipboard with a box the test can read, so no permission is needed. */
export async function captureClipboard(page: Page) {
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          (window as unknown as { copiedText?: string }).copiedText = text;
        },
      },
    });
  });
}

/** Waits for text that the page copied after `captureClipboard`. */
export async function readCapturedClipboard(page: Page) {
  let text: string | undefined;
  await vi.waitFor(async () => {
    text = await page.evaluate(() => (window as unknown as { copiedText?: string }).copiedText);
    expect(text).toBeTruthy();
  }, COPIED);
  return text!;
}
