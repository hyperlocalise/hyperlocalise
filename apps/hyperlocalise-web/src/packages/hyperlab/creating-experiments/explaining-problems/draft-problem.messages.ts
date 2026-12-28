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

export const draftProblemMessages = defineMessages({
  problemName: {
    defaultMessage: "Give the experiment a name.",
    id: "MP5CLt9ElW",
    description: "Validation message",
  },
  problemKey: {
    defaultMessage: "Use lowercase letters, numbers, dots, dashes or underscores.",
    id: "cuTCqUbcaS",
    description: "Validation message for a version name",
  },
  problemKeyTaken: {
    defaultMessage: "Another version already has this name.",
    id: "zvZTk+xrdE",
    description: "Validation message for a version name",
  },
  problemFlagKey: {
    defaultMessage: "Use lowercase letters, numbers, dots, dashes or underscores.",
    id: "1XPSFMLOQ/",
    description: "Validation message for a new flag name",
  },
  problemFlagRepeated: {
    defaultMessage: "This flag is already on this version.",
    id: "ZPnT8wBymn",
    description: "Validation message",
  },
  problemSplit: {
    defaultMessage: "The shares must add up to 100%.",
    id: "0BWAf2w2kn",
    description: "Validation message",
  },
  problemSchedule: {
    defaultMessage: "Choose a start and an end time that exist in this timezone.",
    id: "7GkBxV4Uoh",
    description: "Validation message",
  },
  problemScheduleOrder: {
    defaultMessage: "The end must be after the start.",
    id: "fiKFkEarAR",
    description: "Validation message",
  },
});
