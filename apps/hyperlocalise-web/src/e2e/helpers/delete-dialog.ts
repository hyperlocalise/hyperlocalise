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

import { deleteDialogMessages as messages } from "@/components/ui/delete-dialog.messages";

import { uiText } from "./ui-text";

/** The question before something is deleted, by its title, and the parts of it a test uses. */
export function deleteDialog(page: Page, { title, confirm }: { title: string; confirm: string }) {
  const dialog: Locator = page.getByRole("alertdialog", { name: title, exact: true });
  return {
    dialog,
    /** Where people type the name of a project, translation memory or glossary. */
    name: dialog.getByRole("textbox"),
    confirm: dialog.getByRole("button", { name: confirm, exact: true }),
    cancel: dialog.getByRole("button", { name: uiText(messages.cancel), exact: true }),
  };
}
