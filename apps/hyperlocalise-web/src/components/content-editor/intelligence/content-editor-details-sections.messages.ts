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

export const contentEditorDetailsSectionsMessages = defineMessages({
  collapse: {
    defaultMessage: "Collapse {title}",
    id: "WG63syyeG6",
    description:
      "Accessible label of a Content Editor Details tab section header that hides the section; {title} is the section name",
  },
  expand: {
    defaultMessage: "Expand {title}",
    id: "H+XG4cy5ZV",
    description:
      "Accessible label of a collapsed Content Editor Details tab section header that shows the section again; {title} is the section name",
  },
  jumpLabel: {
    defaultMessage: "Jump to section",
    id: "OEgZTHEZuP",
    description:
      "Accessible label of the row of chips at the top of the Content Editor Details tab that scroll to each section",
  },
  chipTm: {
    defaultMessage: "TM",
    id: "hs2oFTm7Mf",
    description: "Jump chip that scrolls the Details tab to the translation memory matches",
  },
  chipContext: {
    defaultMessage: "Context",
    id: "EySTnGhZSs",
    description: "Jump chip that scrolls the Details tab to the file context",
  },
  chipKey: {
    defaultMessage: "Key",
    id: "YLfLcPA2AC",
    description: "Jump chip that scrolls the Details tab to the string key's tags and design link",
  },
  chipVisual: {
    defaultMessage: "Visual",
    id: "h9gPTpKEE3",
    description: "Jump chip that scrolls the Details tab to the string's screenshots",
  },
  chipSource: {
    defaultMessage: "Source",
    id: "Ke1LEiKAVv",
    description: "Jump chip that scrolls the Details tab to the source text editor",
  },
  chipLimit: {
    defaultMessage: "Limit",
    id: "G5yjGtpnyv",
    description: "Jump chip that scrolls the Details tab to the character limit",
  },
  chipAgent: {
    defaultMessage: "Repo",
    id: "4RgH64khYv",
    description:
      "Jump chip that scrolls the Details tab to the context found in the code repository",
  },
});
