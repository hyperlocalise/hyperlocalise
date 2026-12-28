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

import { textSettingMessages } from "@/components/settings/text-setting.messages";

import { uiText } from "./ui-text";

/** The Save or Cancel inside a text setting. They are only there while its text is changed. */
export function textSettingButton(scope: Page | Locator, action: "save" | "cancel", label: string) {
  return scope.getByRole("button", {
    name: uiText(textSettingMessages[action], { label, hidden: (chunks) => chunks.join("") }),
    exact: true,
  });
}
