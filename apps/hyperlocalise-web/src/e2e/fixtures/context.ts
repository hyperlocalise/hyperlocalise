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
import type { Browser, BrowserContext, BrowserContextOptions } from "playwright";

/**
 * How long a click, fill or element wait waits when the test sets no timeout. The element is
 * already on the page or comes from the browser's own work, so waiting longer only delays the
 * failure. Waits that include server work set their own, longer timeout.
 */
export const E2E_ACTION_TIMEOUT_MS = 10_000;
/** How long a page load waits when the test sets no timeout: the server can be slow under load. */
export const E2E_NAVIGATION_TIMEOUT_MS = 60_000;

/** A browser context with the e2e default timeouts. Use it for every context a flow opens. */
export async function newE2eContext(
  browser: Browser,
  options?: BrowserContextOptions,
): Promise<BrowserContext> {
  const context = await browser.newContext(options);
  context.setDefaultTimeout(E2E_ACTION_TIMEOUT_MS);
  context.setDefaultNavigationTimeout(E2E_NAVIGATION_TIMEOUT_MS);
  return context;
}
