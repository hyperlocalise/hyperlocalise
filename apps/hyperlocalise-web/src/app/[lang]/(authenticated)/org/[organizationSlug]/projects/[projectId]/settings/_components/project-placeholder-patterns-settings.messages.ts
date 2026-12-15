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
"use client";

import { defineMessages } from "react-intl";

export const projectPlaceholderPatternsSettingsMessages = defineMessages({
  title: {
    defaultMessage: "Custom placeholder patterns",
    id: "nveSheMX+1",
    description: "Heading of the project settings section for default custom placeholder patterns",
  },
  description: {
    defaultMessage:
      "Text that matches these regular expressions is treated as a placeholder in QA, the Content Editor, and translation jobs. Every file uses them unless it sets its own in its placeholder format.",
    id: "1ErpByjCWP",
    description:
      "Description of the project settings section for default custom placeholder patterns",
  },
  label: {
    defaultMessage: "Patterns",
    id: "OjswSNDSVr",
    description: "Label for the project's custom placeholder patterns field",
  },
  hint: {
    defaultMessage:
      "One regular expression per line, up to {max}. Lookaround and backreferences are not supported.",
    id: "IYooMMiRzo",
    description: "Help text under the project's custom placeholder patterns field",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the custom placeholder patterns.",
    id: "T15UGi+FOf",
    description: "Error shown when the project's custom placeholder patterns fail to load",
  },
  saved: {
    defaultMessage: "Custom placeholder patterns saved.",
    id: "6VFJirLJpz",
    description: "Toast shown after the project's custom placeholder patterns are saved",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the custom placeholder patterns.",
    id: "Gp+V1pEWxy",
    description: "Error shown when the project's custom placeholder patterns fail to save",
  },
  save: {
    defaultMessage: "Save patterns",
    id: "4e+XXUGVZQ",
    description: "Button that saves the project's custom placeholder patterns",
  },
});
