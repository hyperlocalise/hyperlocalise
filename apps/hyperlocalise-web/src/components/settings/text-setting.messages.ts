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
import { defineMessages } from "react-intl";

export const textSettingMessages = defineMessages({
  cancel: {
    defaultMessage: "Cancel <hidden>{label}</hidden>",
    id: "CXCDYn1Mh6",
    description:
      "Button inside a text field in settings that puts the saved text back. The hidden part is for screen readers and names the setting.",
  },
  cancelTooltip: {
    defaultMessage: "Cancel",
    id: "Lzw73Vvjes",
    description:
      "Tooltip of the icon inside a text field in settings that puts the saved text back.",
  },
  save: {
    defaultMessage: "Save <hidden>{label}</hidden>",
    id: "HY3dEzyp/Y",
    description:
      "Button inside a text field in settings that saves only this field. The hidden part is for screen readers and names the setting.",
  },
  saveTooltip: {
    defaultMessage: "Save",
    id: "5zHZ4FAONm",
    description: "Tooltip of the icon inside a text field in settings that saves only this field.",
  },
});
