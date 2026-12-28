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

export const createFlagDialogMessages = defineMessages({
  flagKeyPlaceholder: {
    defaultMessage: "Flag key, such as japan-checkout-cta",
    id: "Z9esbVLaDR",
    description: "Placeholder of the key of a new Hyperlab flag. Keep the example as it is",
  },
  flagNotePlaceholder: {
    defaultMessage: "What it changes, and where",
    id: "MdGxyuutQV",
    description: "Placeholder of the description of a new Hyperlab flag",
  },
  createFlag: {
    defaultMessage: "New flag",
    id: "f4o99PocbD",
    description: "Primary action to create a flag",
  },
  createFlagTitle: {
    defaultMessage: "New flag",
    id: "Zr6ABmqsLb",
    description: "Dialog title for creating a flag",
  },
  flagKindHint: {
    defaultMessage:
      "Use a test flag when you want to try versions. Use an always-on setting for a value the site should always read.",
    id: "LJMSAlSEpI",
    description: "Hint explaining flag kinds",
  },
  filterKind: {
    defaultMessage: "Type",
    id: "NXzeVvv+5F",
    description: "Filter and column of the Hyperlab flag library for the kind of flag",
  },
  columnFlag: {
    defaultMessage: "Flag key",
    id: "88xzI23M4h",
    description: "Flag library column",
  },
  description: {
    defaultMessage: "Description",
    id: "16+ugPlssq",
    description: "Label of the description field of a flag",
  },
  createFlagIntro: {
    defaultMessage: "Workspace flags can be used across projects.",
    id: "DjPOpHLFju",
    description: "Description of the dialog for creating a flag",
  },
  createFlagKeyHint: {
    defaultMessage: "Use a stable key. You cannot rename it later.",
    id: "pYxcwHBiNW",
    description: "Hint of the key field for a new flag",
  },
  flagKeyProblem: {
    defaultMessage: "Use lowercase letters, numbers, dots, dashes and underscores.",
    id: "EJmimlUKPa",
    description: "Error for a flag key with other characters",
  },
  createFlagFailed: {
    defaultMessage: "The flag was not created. Check your connection and try again.",
    id: "NRaCQ9eExF",
    description: "Error when creating a flag failed",
  },
});
