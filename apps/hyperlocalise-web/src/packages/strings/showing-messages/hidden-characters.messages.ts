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
import { defineMessages, type MessageDescriptor } from "react-intl";

import type { HiddenCharacterKind } from "./hidden-characters";

/** The name of each hidden character, shown when people point at its mark. */
export const hiddenCharacterMessages = defineMessages({
  noBreakSpace: {
    defaultMessage: "Non-breaking space",
    id: "t94ECRisN+",
    description: "Name of a hidden character in a translation, shown on hover",
  },
  narrowNoBreakSpace: {
    defaultMessage: "Narrow non-breaking space",
    id: "Mx1mUmkhDh",
    description: "Name of a hidden character in a translation, shown on hover",
  },
  otherSpace: {
    defaultMessage: "Space of another width",
    id: "JmOt+trzm9",
    description:
      "Name of a hidden character in a translation, shown on hover: a space that is wider or thinner than the ordinary one",
  },
  tab: {
    defaultMessage: "Tab",
    id: "2tG4HtBeHW",
    description: "Name of a hidden character in a translation, shown on hover: the tab character",
  },
  softHyphen: {
    defaultMessage: "Soft hyphen",
    id: "3iUsyYjfXP",
    description:
      "Name of a hidden character in a translation, shown on hover: a hyphen that only shows where the line breaks",
  },
  zeroWidthSpace: {
    defaultMessage: "Zero-width space",
    id: "UPD+dZrfCT",
    description: "Name of a hidden character in a translation, shown on hover",
  },
  zeroWidthNoBreak: {
    defaultMessage: "Zero-width non-breaking space",
    id: "dPTAWaJPxt",
    description: "Name of a hidden character in a translation, shown on hover",
  },
  directionMark: {
    defaultMessage: "Text direction mark",
    id: "NggwePpbCN",
    description:
      "Name of a hidden character in a translation, shown on hover: it turns the text left to right or right to left",
  },
  space: {
    defaultMessage: "Space",
    id: "0SrJk7TcKY",
    description: "Name of a hidden character in a translation, shown on hover: an ordinary space",
  },
  fullWidthSpace: {
    defaultMessage: "Full-width space",
    id: "mLJi91no2A",
    description:
      "Name of a hidden character in a translation, shown on hover: the wide space of Japanese and Chinese",
  },
  joiner: {
    defaultMessage: "Zero-width joiner or non-joiner",
    id: "dHb2ByNTeO",
    description:
      "Name of a hidden character in a translation, shown on hover: it joins two letters or keeps them apart",
  },
  lineBreak: {
    defaultMessage: "Line break",
    id: "dzsSeCOm8e",
    description: "Name of a hidden character in a translation, shown on hover",
  },
}) satisfies Record<HiddenCharacterKind, MessageDescriptor>;
