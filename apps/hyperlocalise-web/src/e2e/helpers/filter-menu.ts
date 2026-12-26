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

/** The Filter menu above a list. */
import type { Page } from "playwright";

/** Picks a value in the Filter menu, or takes it off when it is on. */
export async function toggleFilter(page: Page, field: string, value: string | RegExp) {
  // The first is the toolbar's own; the row of active filters has one too.
  await page
    .getByRole("button", { name: /^Filter( \d+)?$/ })
    .first()
    .click();
  // A field's name is followed by the value it has.
  await page.getByRole("menuitem", { name: new RegExp(`^${field}`) }).click();
  const option = { name: value, exact: true };
  await page
    .getByRole("menuitemradio", option)
    .or(page.getByRole("menuitemcheckbox", option))
    .click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
}
