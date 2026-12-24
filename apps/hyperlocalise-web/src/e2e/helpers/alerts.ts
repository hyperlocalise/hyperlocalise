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
import { failureNoticeMessages } from "@/components/ui/failure-notice.messages";
import type { Page } from "playwright";

import { uiText } from "./ui-text";

const UI_TIMEOUT_MS = 30_000;

/**
 * The page's alerts, without the empty route announcer Next.js always mounts with role="alert".
 * Playwright's role query finds the announcer inside its shadow root, so a bare
 * `getByRole("alert")` counts one alert on every page.
 */
export function errorAlerts(page: Page) {
  return page.getByRole("alert").and(page.locator(":not(#__next-route-announcer__)"));
}

/**
 * Waits until the page says beside the control, or in the open dialog, that an action failed. A
 * title shows without its full stop. `reason` is what the same alert must also say.
 */
export async function expectFailure(page: Page, text: string | RegExp, reason?: string | RegExp) {
  await errorAlerts(page)
    .filter({ hasText: withoutFullStop(text), visible: true })
    .filter({ hasText: reason })
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Closes the open failure notice, so that the next one is not mistaken for it. */
export async function closeFailure(page: Page) {
  const notice = page.locator('[data-slot="failure-notice"]').filter({ visible: true });
  await notice
    .getByRole("button", { name: uiText(failureNoticeMessages.dismiss), exact: true })
    .click({ timeout: UI_TIMEOUT_MS });
  await notice.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

function withoutFullStop(text: string | RegExp) {
  return typeof text === "string"
    ? text.replace(/\.$/, "")
    : new RegExp(text.source.replace(/\\\.$/, ""), text.flags);
}
