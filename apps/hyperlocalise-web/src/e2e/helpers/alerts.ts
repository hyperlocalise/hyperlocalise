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

/**
 * The page's alerts, without the empty route announcer Next.js always mounts with role="alert".
 * Playwright's role query finds the announcer inside its shadow root, so a bare
 * `getByRole("alert")` counts one alert on every page.
 */
export function errorAlerts(page: Page) {
  return page.getByRole("alert").and(page.locator(":not(#__next-route-announcer__)"));
}
