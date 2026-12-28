"use client";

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

export const stringFileViewerMessages = defineMessages({
  failed: {
    defaultMessage: "Couldn't show this file",
    id: "Eok922JZwO",
    description: "Title of the notice when a file's preview did not load",
  },
  failedReason: {
    defaultMessage: "You can still translate its strings.",
    id: "0lQjLpE4fU",
    description: "Reason under the notice when a file's preview did not load",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "vfiEZSb0ju",
    description: "Button that loads a file's preview again",
  },
  cut: {
    defaultMessage: "Only the start of the file is shown.",
    id: "fTxD5UqdFL",
    description: "Above the preview of a very long file",
  },
  empty: {
    defaultMessage: "This file is empty",
    id: "JJqhAqMdPP",
    description: "Shown in place of the preview of a file with nothing in it",
  },
  time: {
    defaultMessage: "Time",
    id: "YDI/kGWwcC",
    description: "Column of a subtitle file's preview: when a subtitle is on screen",
  },
  subtitle: {
    defaultMessage: "Subtitle",
    id: "FATmS2sLgH",
    description: "Column of a subtitle file's preview: the text of a subtitle",
  },
  untranslated: {
    defaultMessage: "Untranslated",
    id: "cA7b8Od7f1",
    description: "In a file's preview, above a text that shows its source as it has no translation",
  },
});
