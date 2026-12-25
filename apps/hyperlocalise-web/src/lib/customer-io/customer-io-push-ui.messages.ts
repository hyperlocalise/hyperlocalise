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

export const customerIoPushUiMessages = defineMessages({
  pushButton: {
    id: "UcFNsQbu4I",
    defaultMessage: "Push to Customer.io",
    description:
      "Button that opens the dialog to write approved message translations to Customer.io",
  },
  pushQueued: {
    id: "uBFnquvWXR",
    defaultMessage: "Customer.io push queued",
    description: "Toast after a Customer.io push automation run is queued",
  },
  pushFailed: {
    id: "yeKs7ikdNk",
    defaultMessage: "Couldn't start the Customer.io push",
    description: "Toast when queuing a Customer.io push automation run fails",
  },
  selectItemsTitle: {
    id: "OF4drUQGOe",
    defaultMessage: "Push to Customer.io",
    description: "Title of the Content editor dialog for choosing Customer.io messages to push",
  },
  selectItemsDescription: {
    id: "KTXDebCn+0",
    defaultMessage:
      "Choose which mapped messages to update with approved translations. This only writes content and never sends.",
    description: "Description of the Customer.io message picker dialog",
  },
  pushPolicyOverwrite: {
    id: "ZAH2OIgqxD",
    defaultMessage: "Overwrite Customer.io locales when the remote locale is newer.",
    description: "Explains the selected automation overwrites newer Customer.io locales on push",
  },
  pushPolicyKeepRemote: {
    id: "cXxIDbMkgJ",
    defaultMessage: "Keep Customer.io locales that teammates edited after the last push.",
    description: "Explains the selected automation keeps newer Customer.io locales",
  },
  searchItemsLabel: {
    id: "Ea8ZaaJ1HR",
    defaultMessage: "Search messages",
    description: "Accessible label for the Customer.io message search field",
  },
  loadingItems: {
    id: "oCa8hcO5ye",
    defaultMessage: "Loading messages",
    description: "Shown while mapped Customer.io messages load",
  },
  loadItemsError: {
    id: "Peh5VkGftf",
    defaultMessage: "Couldn't load messages",
    description: "Error when mapped Customer.io messages fail to load",
  },
  noItems: {
    id: "bLPlFAaHJw",
    defaultMessage: "No mapped messages",
    description: "Empty state when a Customer.io automation has no mapped messages",
  },
  noMatchingItems: {
    id: "Celg5IKRG3",
    defaultMessage: "No matching messages",
    description: "Empty state when message search matches nothing",
  },
  pushSelectedItems: {
    id: "NPbgrkRohR",
    defaultMessage: "Push {count, plural, one {# message} other {# messages}}",
    description: "Confirm pushing the selected Customer.io messages",
  },
});
