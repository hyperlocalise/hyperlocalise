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

export const videoTextListMessages = defineMessages({
  goTo: {
    defaultMessage: "Go to text {index}, at {time}",
    id: "+XvIo5D8Bc",
    description: "Button in the list of texts of a video that shows the moment of one text",
  },
  remove: {
    defaultMessage: "Remove text {index}",
    id: "F7wkzO14iu",
    description: "Button that takes one text out of the list of texts of a video",
  },
  emptySource: {
    defaultMessage: "Type what the video says",
    id: "+Z60pqDQSH",
    description: "Placeholder of the original text of a text that people add to a video by hand",
  },
  longer: {
    defaultMessage: "{percent} longer than the original. It may not fit or be readable in time.",
    id: "lMcWoxtYiU",
    description: "Below a translation that is much longer than the text it replaces in a video",
  },
  keys: {
    defaultMessage:
      "<enter></enter> next text, <newLine></newLine> new line, <escape></escape> back to the video",
    id: "9eAAwbHMsn",
    description: "Keys that work in a translation field. The tags show the keys",
  },
});
