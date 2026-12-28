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

export const scheduleFieldsMessages = defineMessages({
  startDateLabel: {
    defaultMessage: "Start date",
    id: "9cLs6xInYn",
    description: "Label for experiment start date",
  },
  startTimeLabel: {
    defaultMessage: "Start time",
    id: "/rt02FtsLl",
    description: "Label for experiment start time",
  },
  endDateLabel: {
    defaultMessage: "End date",
    id: "iRA8eH3NfJ",
    description: "Label for experiment end date",
  },
  endTimeLabel: {
    defaultMessage: "End time",
    id: "hm9/43e7py",
    description: "Label for experiment end time",
  },
  timezoneLabel: {
    defaultMessage: "Timezone",
    id: "g+dqlGrXPT",
    description: "Label for experiment timezone",
  },
  scheduleNonexistent: {
    defaultMessage: "That local time does not exist when clocks jump forward. Choose another time.",
    id: "hDi7lCnIQB",
    description: "Error when a scheduled wall time is skipped by DST",
  },
  scheduleAmbiguous: {
    defaultMessage: "Clocks go back at this time, so it happens twice. Choose which one you mean.",
    id: "gsDC4GaMOp",
    description: "Hint when a scheduled wall time happens twice during DST fallback",
  },
  startsLabel: {
    defaultMessage: "Starts",
    id: "0SpYQIR0az",
    description: "Schedule group",
  },
  endsLabel: {
    defaultMessage: "Ends",
    id: "ZbrWHXzgXL",
    description: "Schedule group",
  },
  scheduleOrderHint: {
    defaultMessage: "The end must be after the start.",
    id: "XPX0a+cbMt",
    description: "Shown when the end time is not after the start time",
  },
  occurrenceEarlier: {
    defaultMessage: "First time ({offset})",
    id: "G9VsPY/rPO",
    description: "The first of two occurrences of the same clock time. offset is like GMT-7",
  },
  occurrenceLater: {
    defaultMessage: "Second time ({offset})",
    id: "W1EPd3EKYt",
    description: "The second of two occurrences of the same clock time. offset is like GMT-8",
  },
  occurrenceLabel: {
    defaultMessage: "This time happens twice",
    id: "6zUdFn9qao",
    description: "Label of the choice between the two times a clock shows when clocks go back",
  },
  startDateMissing: {
    defaultMessage: "Enter the day it starts.",
    id: "t8NpXL0un0",
    description: "Under the empty field, after a press on Save changes on an experiment",
  },
  startTimeMissing: {
    defaultMessage: "Enter the time it starts.",
    id: "wqYB19Krt2",
    description: "Under the empty field, after a press on Save changes on an experiment",
  },
  endDateMissing: {
    defaultMessage: "Enter the day it ends.",
    id: "a+1fcg+nvc",
    description: "Under the empty field, after a press on Save changes on an experiment",
  },
  endTimeMissing: {
    defaultMessage: "Enter the time it ends.",
    id: "qKHfxD+uk2",
    description: "Under the empty field, after a press on Save changes on an experiment",
  },
});
