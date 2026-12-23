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

export const dateInputMessages = defineMessages({
  chooseDate: {
    defaultMessage: "Choose a date",
    id: "Pdv7o8dqWI",
    description:
      "Accessible name of the button that opens the calendar of a date field, and of the calendar",
  },
  today: {
    defaultMessage: "Today",
    id: "BE3LiPy0DN",
    description: "Button in the calendar of a date field that picks today",
  },
  clear: {
    defaultMessage: "Clear",
    id: "D4d7tLqitu",
    description: "Button in the calendar of a date field that removes the date",
  },
  invalid: {
    defaultMessage: "Enter a date like {example}.",
    id: "1uJnHPKQFQ",
    description:
      "Error below a date field when the text typed is not a date; the example is written the way to type it, such as 10/16/2026",
  },
  tooEarly: {
    defaultMessage: "Choose {date} or later.",
    id: "1XVx9mzTEl",
    description: "Error below a date field when the date typed is before the first one allowed",
  },
  tooLate: {
    defaultMessage: "Choose {date} or earlier.",
    id: "8mRaInf4r3",
    description: "Error below a date field when the date typed is after the last one allowed",
  },
});
