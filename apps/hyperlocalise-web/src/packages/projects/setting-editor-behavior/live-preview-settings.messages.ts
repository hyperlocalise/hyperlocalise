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

export const projectLivePreviewSettingsMessages = defineMessages({
  title: {
    defaultMessage: "Live website previews",
    id: "oxs0aKb/bv",
    description:
      "Heading of the project settings section that lists the customer's staging websites for live translation previews",
  },
  description: {
    defaultMessage:
      "Translators can open these staging websites from the Content Editor and see their drafts there as they type. Each website must run the live preview SDK. Drafts are never sent to a website that isn't listed.",
    id: "fESsbtytru",
    description:
      "Description of the project settings section that lists staging websites. SDK is a small code package that the customer adds to the website",
  },
  guide: {
    defaultMessage: "How to set up a website",
    id: "bLAOmmX+MH",
    description:
      "Link in the project settings to the documentation page about adding the live preview code package to a staging website",
  },
  label: {
    defaultMessage: "Staging websites",
    id: "W0tAPhzJ3+",
    description: "Label of the field with one website address per line",
  },
  hint: {
    defaultMessage:
      "One address per line, up to {max}. Use https, or http on localhost. '{locale}' in the path stands for the target language, such as https://staging.example.com/'{locale}'.",
    id: "8RFi7KpF2E",
    description:
      "Help text under the staging websites field. {locale} in braces is typed as is by the person",
  },
  invalidLine: {
    defaultMessage: "Line {line} isn't an https address, or an http address on localhost.",
    id: "8G29szvBQX",
    description: "Error under the staging websites field about one line of it",
  },
  tooMany: {
    defaultMessage:
      "{max, plural, one {Only # website can be listed.} other {Only # websites can be listed.}}",
    id: "SnbiZidVpK",
    description: "Error under the staging websites field when it has too many lines",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the staging websites.",
    id: "guvBL082A2",
    description: "Error shown when the project's staging websites fail to load",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the staging websites.",
    id: "hXnVE3+DF0",
    description: "Error shown when the project's staging websites fail to save",
  },
  save: {
    defaultMessage: "Save websites",
    id: "NvpnOCOyHi",
    description: "Button that saves the project's staging websites for live previews",
  },
});
