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
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";

import { uiText } from "./ui-text";

const UI_TIMEOUT_MS = 30_000;

/**
 * Waits until the page says that an action worked, such as `doneMarkMessages.saved`. The mark beside
 * the control goes after two seconds, so this reads what screen readers hear, which stays longer.
 */
export async function waitForDone(
  page: Page,
  message: MessageDescriptor,
  values?: Parameters<typeof uiText>[1],
) {
  await page
    .locator("[data-ui-sdk-announcer]")
    .getByText(uiText(message, values), { exact: true })
    .waitFor({ state: "attached", timeout: UI_TIMEOUT_MS });
}

/** The same, for an action that shows a toast instead when it takes people to another page. */
export async function waitForDoneOrToast(page: Page, message: MessageDescriptor) {
  const text = uiText(message);
  await page
    .locator("[data-ui-sdk-announcer]")
    .getByText(text, { exact: true })
    .or(page.locator("[data-sonner-toast]").filter({ hasText: text }))
    .first()
    .waitFor({ state: "attached", timeout: UI_TIMEOUT_MS });
}

/** The line in the bar of selected rows that says what an action did to them. */
export function selectionResult(page: Page | Locator, text: string | RegExp) {
  return page.locator('[data-slot="selection-result"]').filter({ hasText: text });
}
