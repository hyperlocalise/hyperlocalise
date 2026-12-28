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
import type { MessageDescriptor } from "react-intl";
import type { Page } from "playwright";

import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";

import { uiText } from "./ui-text";

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The Filter button above a list, whose name gains the number of filters that are on. */
export function listFilterButton(page: Page, activeCount?: number) {
  const name = escapeRegExp(uiText(viewToolbarMessages.filterAriaLabel));
  const count = activeCount === undefined ? "( \\d+)?" : activeCount === 0 ? "" : ` ${activeCount}`;
  // The row of active filters ends with a Filter button too, further down the page.
  return page.getByRole("button", { name: new RegExp(`^${name}${count}$`) }).first();
}

/** Picks a value in the Filter menu above a list, which applies it, then closes the menu. */
export async function chooseListFilter(page: Page, field: MessageDescriptor, option: string) {
  const name = { name: option, exact: true };
  const fieldItem = page.getByRole("menuitem", {
    name: new RegExp(`^${escapeRegExp(uiText(field))}`),
  });
  await listFilterButton(page).click();
  // Click without moving the mouse, because hovering another field opens that one instead.
  await fieldItem.dispatchEvent("click");
  await page.getByRole("menuitemradio", name).or(page.getByRole("menuitemcheckbox", name)).click();
  // The first Escape goes back to the fields, and the second closes the menu.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await fieldItem.waitFor({ state: "hidden", timeout: 10_000 });
}

/** Takes one filter off with its X in the row of active filters. */
export async function removeListFilter(page: Page, field: MessageDescriptor) {
  const name = uiText(viewToolbarMessages.removeFilter, { field: uiText(field) });
  await page.getByRole("button", { name, exact: true }).click();
}
