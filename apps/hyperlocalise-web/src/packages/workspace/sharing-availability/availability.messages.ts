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

export const availabilityMessages = defineMessages({
  awayNow: {
    defaultMessage: "Away until {day}",
    id: "X5f3dg6UV8",
    description:
      "Beside a person's name: they are away now, and {day} is the last day, such as 2 Jan",
  },
  awaySoon: {
    defaultMessage: "Away {days}",
    id: "6LoX9Bv4K7",
    description: "Beside a person's name: they will be away on {days}, such as 28 Dec – 2 Jan",
  },
  hasTimeNow: {
    defaultMessage: "Has time until {day}",
    id: "DTFtQlI3bS",
    description:
      "Beside a person's name: they can take on more work, and {day} is the last day, such as 2 Jan",
  },
  hasTimeSoon: {
    defaultMessage: "Has time {days}",
    id: "qWcGcZGHft",
    description:
      "Beside a person's name: they can take on more work on {days}, such as 28 Dec – 2 Jan",
  },
  button: {
    defaultMessage: "Availability",
    id: "ee6X3tA1ef",
    description: "Button on My jobs where people say when they are away or have time for work",
  },
  buttonName: {
    defaultMessage: "Availability: {state}",
    id: "6uGQplPY82",
    description:
      "Name for screen readers of the button on My jobs. {state} is such as Away until 2 Jan",
  },
  title: {
    defaultMessage: "Your availability",
    id: "+oEQg3MHeM",
    description: "Title of the dialog where people say when they are away or have time for work",
  },
  explanation: {
    defaultMessage:
      "People in all your workspaces see this when they give out work. While you are away, no job is assigned to you automatically. The jobs you already have stay yours.",
    id: "ciBxzBjKqJ",
    description: "Text under the title of the availability dialog",
  },
  kind: {
    defaultMessage: "Status",
    id: "+pJ24/hfTX",
    description:
      "Label of a choice between Away and Free for more work, in the availability dialog",
  },
  away: {
    defaultMessage: "Away",
    id: "2oSAlyGKHz",
    description: "Choice in the availability dialog: not working on these days",
  },
  hasTime: {
    defaultMessage: "Free for more work",
    id: "APYV64aPNA",
    description: "Choice in the availability dialog: has time to take on work on these days",
  },
  days: {
    defaultMessage: "Days",
    id: "2KGynsLbfS",
    description: "Label of the first and last day in the availability dialog",
  },
  firstDay: {
    defaultMessage: "First day",
    id: "zhEGK7S4bz",
    description: "Name of a date field in the availability dialog",
  },
  lastDay: {
    defaultMessage: "Last day",
    id: "FuWBPZsa46",
    description: "Name of a date field in the availability dialog",
  },
  add: {
    defaultMessage: "Add",
    id: "7cKVYB9onX",
    description: "Button that saves the days in the availability dialog",
  },
  planned: {
    defaultMessage: "Your days",
    id: "bSiEUxKWgR",
    description: "Name of the list of days someone is away or has time",
  },
  period: {
    defaultMessage: "{kind}, {days}",
    id: "hShPZfkL6w",
    description:
      "One row in the availability dialog. {kind} is Away or Free for more work, {days} such as 28 Dec 2026 – 2 Jan 2027",
  },
  remove: {
    defaultMessage: "Remove {period}",
    id: "xSXWQH2eSg",
    description: "Name of the button that removes a row. {period} is such as Away, 2 Jan 2027",
  },
  saveFailed: {
    defaultMessage: "Couldn't save your availability",
    id: "HJHkASF1pK",
    description: "Error in the availability dialog",
  },
  loadFailed: {
    defaultMessage: "Couldn't load your availability",
    id: "QZBr8D5URU",
    description: "Error in the availability dialog",
  },
  daysRequired: {
    defaultMessage: "Choose the first and the last day.",
    id: "EUu3S+kN3t",
    description: "Error when time away is added without both days",
  },
});
