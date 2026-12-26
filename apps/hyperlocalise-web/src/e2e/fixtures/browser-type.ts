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
import { chromium, firefox, webkit, type BrowserType } from "playwright";

const BROWSER_TYPES = { chromium, firefox, webkit } as const satisfies Record<string, BrowserType>;

export type E2eBrowserName = keyof typeof BROWSER_TYPES;

/** The browser the tests run in: `E2E_BROWSER`, or Chromium. */
export function e2eBrowserName(): E2eBrowserName {
  const name = process.env.E2E_BROWSER || "chromium";
  if (!Object.hasOwn(BROWSER_TYPES, name)) {
    throw new Error(
      `E2E_BROWSER is "${name}": use one of ${Object.keys(BROWSER_TYPES).join(", ")}`,
    );
  }
  return name as E2eBrowserName;
}

export function e2eBrowserType(): BrowserType {
  return BROWSER_TYPES[e2eBrowserName()];
}
