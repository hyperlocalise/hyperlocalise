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

import { savedViewEditorMessages as editorMessages } from "@/packages/workspace/saving-views/saved-view-editor.messages";

import { uiText } from "./ui-text";

/** Offers to save the filters while no view holds them. Without filters it says New view. */
export function saveViewButton(page: Page) {
  return page.getByRole("button", { name: uiText(messages.saveView), exact: true });
}

/** The form for a new view, or for the saved view with this name. */
export function viewForm(page: Page, editedName?: string) {
  const form = page.getByRole("form", {
    name: editedName
      ? uiText(editorMessages.editView, { name: editedName })
      : uiText(editorMessages.newView),
    exact: true,
  });
  return {
    form,
    name: form.getByRole("textbox", { name: uiText(editorMessages.name), exact: true }),
    description: form.getByRole("textbox", {
      name: uiText(editorMessages.description),
      exact: true,
    }),
    create: form.getByRole("button", { name: uiText(editorMessages.create), exact: true }),
    save: form.getByRole("button", { name: uiText(editorMessages.save), exact: true }),
  };
}

/** Picks an icon and a color by their labels in the open form. */
export async function pickViewIcon(page: Page, { icon, color }: { icon: string; color: string }) {
  await page.getByRole("button", { name: uiText(editorMessages.icon), exact: true }).click();
  await page.getByRole("radio", { name: color, exact: true }).click();
  await page.getByRole("button", { name: icon, exact: true }).click();
  await page.keyboard.press("Escape");
}

/** A saved view in a list's toolbar. `open` is set for the view whose filters are on. */
export function savedView(page: Page, name: string, { open }: { open?: boolean } = {}) {
  return page
    .getByRole("group", { name: uiText(messages.savedViews), exact: true })
    .getByRole("button", { name, exact: true, pressed: open });
}

/** Picks an item in a saved view's own menu, such as Edit view. */
export async function chooseViewOption(page: Page, name: string, option: MessageDescriptor) {
  await page
    .getByRole("button", { name: uiText(messages.savedViewOptions, { name }), exact: true })
    .click();
  await page.getByRole("menuitem", { name: uiText(option), exact: true }).click();
}
