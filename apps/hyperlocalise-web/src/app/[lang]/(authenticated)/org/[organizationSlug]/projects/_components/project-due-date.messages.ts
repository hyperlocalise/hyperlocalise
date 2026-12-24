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

export const projectDueDateMessages = defineMessages({
  label: {
    defaultMessage: "Project due date",
    id: "RNxH+HewAr",
    description: "Accessible label of the date a whole project is due",
  },
  set: {
    defaultMessage: "Set due date",
    id: "Avxj7CoewI",
    description: "Button that picks the date a whole project is due, when it has none",
  },
  saved: {
    defaultMessage:
      "{count, plural, =0 {Saved} one {Saved, # job moved too} other {Saved, # jobs moved too}}",
    id: "SNwNeduXqN",
    description:
      "Shown for two seconds beside a project's due date after it was saved. The number is how many open jobs that were due on the old date moved to the new one.",
  },
  removed: {
    defaultMessage: "Removed",
    id: "0nKosMOU2O",
    description: "Shown for two seconds beside a project's due date after it was cleared",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the project's due date.",
    id: "XRBIz5PreU",
    description: "Error toast when a project's due date did not save",
  },
});
