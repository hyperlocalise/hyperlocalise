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

import { selectionBarMessages } from "@/components/ui/selection-bar.messages";

import { uiText } from "./ui-text";

/** The bar that acts on the selected rows of a list. With `count`, only while that many are selected. */
export function selectionBar(page: Page, count?: number): Locator {
  const bar = page.getByRole("toolbar", { name: uiText(selectionBarMessages.label), exact: true });
  return count === undefined
    ? bar
    : bar.filter({
        has: page.getByText(uiText(selectionBarMessages.selected, { count }), { exact: true }),
      });
}

/** Selects every row the list offers. `total` is how many that is. */
export async function selectAllRows(page: Page, total: number) {
  await selectionBar(page)
    .getByRole("button", { name: uiText(selectionBarMessages.selectAll, { total }), exact: true })
    .click();
}

export async function clearSelection(page: Page) {
  await selectionBar(page)
    .getByRole("button", { name: uiText(selectionBarMessages.clearSelection), exact: true })
    .click();
}
