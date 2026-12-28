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

import { copyOnceDialogMessages as messages } from "@/components/ui/copy-once-dialog.messages";

import { uiText } from "./ui-text";

const UI_TIMEOUT_MS = 30_000;

/** Reads the key or secret from the dialog that shows it once, and closes the dialog. */
export async function takeShownOnce(page: Page, dialogName: string) {
  const dialog = page.getByRole("dialog", { name: dialogName });
  await dialog.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  const secret = await dialog.locator('[data-slot="copy-field"] [dir="ltr"]').innerText();
  await dialog.getByRole("button", { name: uiText(messages.done), exact: true }).click();
  // It was read, not copied, so the page asks first.
  await page
    .getByRole("alertdialog", { name: uiText(messages.dismissTitle) })
    .getByRole("button", { name: uiText(messages.dismiss), exact: true })
    .click();
  await dialog.waitFor({ state: "hidden" });
  return secret;
}
