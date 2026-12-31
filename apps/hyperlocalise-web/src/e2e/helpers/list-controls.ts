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

import { listEndParts, listEndTotals, type ListEndThings } from "@/components/ui/list-end.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";

import { uiText } from "./ui-text";

/** The button at the end of a list that adds the next rows. It is gone when all of them show. */
export function showMoreButton(scope: Page | Locator) {
  return scope.locator('[data-slot="list-end"]').getByRole("button");
}

/** What the end of a list says, such as "Showing 50 of 128 concepts" or "7 concepts". */
export function listEndText(
  scope: Page | Locator,
  things: ListEndThings,
  { shown, total }: { shown: number; total: number },
) {
  const message = (shown < total ? listEndParts : listEndTotals)[things];
  return scope
    .locator('[data-slot="list-end"]')
    .getByText(uiText(message, { shown, total }), { exact: true });
}

/** Picks a layout or an order in the display menu above a list. */
export async function chooseDisplay(page: Page, scope: Page | Locator, name: string) {
  await scope
    .getByRole("button", { name: uiText(viewToolbarMessages.displayAriaLabel), exact: true })
    .click();
  await page.getByRole("radio", { name, exact: true }).click();
  await page.keyboard.press("Escape");
}

/** Whether a view above a list is the one that shows. */
export async function isOpenView(view: Locator) {
  return (await view.getAttribute("aria-pressed")) === "true";
}
