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
import type { MessageDescriptor } from "react-intl";

import { viewToolbarMessages as messages } from "@/components/ui/view-toolbar.messages";

import { uiText } from "./ui-text";

/** Shows only while the list has filters that no view holds. */
export function saveViewButton(page: Page) {
  return page.getByRole("button", { name: uiText(messages.saveView), exact: true });
}

/** Saves what a list shows as a new view. */
export async function saveViewAs(page: Page, name: string) {
  await saveViewButton(page).click();
  const field = page.getByLabel(uiText(messages.saveCustomViewTitle), { exact: true });
  await field.fill(name);
  await field.press("Enter");
}

/** A saved view in a list's toolbar. `open` is set for the view whose filters are on. */
export function savedView(page: Page, name: string, { open }: { open?: boolean } = {}) {
  return page
    .getByRole("group", { name: uiText(messages.savedViews), exact: true })
    .getByRole("button", { name, exact: true, pressed: open });
}

/** Picks an item in a saved view's own menu, such as Rename. */
export async function chooseViewOption(page: Page, name: string, option: MessageDescriptor) {
  await page
    .getByRole("button", { name: uiText(messages.savedViewOptions, { name }), exact: true })
    .click();
  await page.getByRole("menuitem", { name: uiText(option), exact: true }).click();
}
