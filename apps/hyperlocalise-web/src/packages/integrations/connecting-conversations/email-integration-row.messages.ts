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

export const emailIntegrationRowMessages = defineMessages({
  name: {
    defaultMessage: "Email",
    id: "b+pVg94kFI",
    description: "Email agent integration name on the integrations page",
  },
  descriptionReady: {
    defaultMessage:
      "Inbound address ready. Send files or images with a target language to translate by email.",
    id: "lWsEWOz8r0",
    description: "Email integration description when an inbound address exists",
  },
  descriptionNotReady: {
    defaultMessage:
      "Turn on the email agent to receive a unique workspace address for translation requests.",
    id: "/nJQ/SlnfV",
    description: "Email integration description before an inbound address is generated",
  },
  panelInstructions: {
    defaultMessage:
      "Send documents, spreadsheets, JSON, text files, or images with a target language. Source language is optional, and style notes apply to file translations.",
    id: "a917ExUu0o",
    description: "Instructions in the email agent settings panel",
  },
  enableEmailAgentAriaLabel: {
    defaultMessage: "Turn on email agent",
    id: "H86C657YI2",
    description: "Aria label for the email agent enable switch",
  },
  loadError: {
    defaultMessage: "Couldn't load the email agent settings.",
    id: "4AFUGUObFY",
    description: "Error message when email agent settings fail to load",
  },
  intakeAddressAriaLabel: {
    defaultMessage: "Email agent intake address",
    id: "EyTy76luBD",
    description: "Aria label for the read-only inbound email address field",
  },
  placeholderUnavailable: {
    defaultMessage: "Email agent settings unavailable",
    id: "GM92+KcSLv",
    description: "Placeholder when email agent settings failed to load",
  },
  placeholderEnable: {
    defaultMessage: "Turn on email agent to generate inbox address",
    id: "4GIimW+2tq",
    description: "Placeholder before the email agent is enabled",
  },
  copyAriaLabel: {
    defaultMessage: "Copy email address",
    id: "2jyWXfstrf",
    description: "Aria label for the copy inbound email address button",
  },
  updateFailedToast: {
    defaultMessage: "Couldn't update the email agent",
    id: "4vK6p0BmQH",
    description: "Toast when enabling or disabling the email agent fails",
  },
});
