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

export const loopsPushUiMessages = defineMessages({
  pushButton: {
    id: "yPD8+Od4dh",
    defaultMessage: "Push to Loops",
    description: "Button that opens the dialog to write approved email translations to Loops",
  },
  pushQueued: {
    id: "Sz1yzMBXB4",
    defaultMessage: "Loops push queued",
    description: "Toast after a Loops push automation run is queued",
  },
  pushFailed: {
    id: "K9Xdcpsv8x",
    defaultMessage: "Couldn't start the Loops push",
    description: "Toast when queuing a Loops push automation run fails",
  },
  selectItemsTitle: {
    id: "ihvxkiqCHV",
    defaultMessage: "Push to Loops",
    description: "Title of the Content editor dialog for choosing Loops emails to push",
  },
  selectItemsDescription: {
    id: "eb92CLy8gS",
    defaultMessage:
      "Choose which mapped emails to update with approved translations. This creates unpublished locale copies and never changes the source email.",
    description: "Description of the Loops email picker dialog",
  },
  pushPolicyOverwrite: {
    id: "9J64wUUz8N",
    defaultMessage: "Overwrite Loops locales when the remote locale is newer.",
    description: "Explains the selected automation overwrites newer Loops locales on push",
  },
  pushPolicyKeepRemote: {
    id: "2Dmlj5N1gP",
    defaultMessage: "Keep Loops locales that teammates edited after the last push.",
    description: "Explains the selected automation keeps newer Loops locales",
  },
  searchItemsLabel: {
    id: "uM6itDTUoJ",
    defaultMessage: "Search emails",
    description: "Accessible label for the Loops email search field",
  },
  loadingItems: {
    id: "W7F+qO3UhK",
    defaultMessage: "Loading emails",
    description: "Shown while mapped Loops emails load",
  },
  loadItemsError: {
    id: "XXdQsLO6+0",
    defaultMessage: "Couldn't load emails",
    description: "Error when mapped Loops emails fail to load",
  },
  noItems: {
    id: "P5XvEFNu8x",
    defaultMessage: "No mapped emails",
    description: "Empty state when a Loops automation has no mapped emails",
  },
  noMatchingItems: {
    id: "RAdEeyvyjj",
    defaultMessage: "No matching emails",
    description: "Empty state when email search matches nothing",
  },
  pushSelectedItems: {
    id: "1aB1xRtprV",
    defaultMessage: "Push {count, plural, one {# email} other {# emails}}",
    description: "Confirm pushing the selected Loops emails",
  },
  translationsReminder: {
    id: "lRSOKRueqF",
    defaultMessage:
      "Confirm LLM translation is enabled in Loops (Settings → Sending). Copies pushed while it is off land without their language label and show EN.",
    description: "Reminder in the Loops push dialog to enable translations before pushing",
  },
});
