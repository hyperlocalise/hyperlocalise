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

export const notifySendFieldsMessages = defineMessages({
  sendLabel: {
    defaultMessage: "Send",
    id: "l93be/Tf9z",
    description:
      "Label of the choice of when a Slack or email step of a workflow sends its message: every time, or gathered into one",
  },
  sendEach: {
    defaultMessage: "Each time this step runs",
    id: "cl7MLtKE5q",
    description: "Send option: a message goes out every time the workflow step runs",
  },
  sendGather: {
    defaultMessage: "One message for runs close together",
    id: "qr+kOPUB1M",
    description:
      "Send option: the messages of runs that happen within a few minutes of each other go out as one",
  },
  sendHourly: {
    defaultMessage: "A summary every hour",
    id: "ymBHPZWfzG",
    description: "Send option: the messages of the last hour go out together once an hour",
  },
  sendDaily: {
    defaultMessage: "A summary every day at",
    id: "WIUmuNJryi",
    description:
      "Send option: the messages of the day go out together at a chosen time; a time picker follows",
  },
  gatherMinutesLabel: {
    defaultMessage: "Wait this many minutes for more",
    id: "oXCTsmNSRW",
    description:
      "Label of the number of minutes a Slack or email step waits to gather messages into one",
  },
  gatherHelp: {
    defaultMessage:
      "Messages from this step within {minutes, plural, one {# minute} other {# minutes}} of the first go out as one, each on its own line.",
    id: "xUTDOQvy5t",
    description: "Help under the minutes box of the One message for runs close together option",
  },
  hourlyHelp: {
    defaultMessage: "Messages from this step are held and go out together once an hour.",
    id: "xu3cFlq2mN",
    description: "Help under the A summary every hour option",
  },
  dailyTimeLabel: {
    defaultMessage: "Time of day",
    id: "WUc++/jBw+",
    description: "Label of the time picker of the A summary every day at option",
  },
  dailyHelp: {
    defaultMessage:
      "Shown in your time zone ({timeZone}). The time can move by an hour when clocks change.",
    id: "ztneb9KpW5",
    description:
      "Help under the time picker of the daily summary option; timeZone is the name of the person's time zone, such as Europe/Paris",
  },
  dailyHelpNoZone: {
    defaultMessage: "Shown in your time zone. The time can move by an hour when clocks change.",
    id: "QOq9mE/65c",
    description:
      "Help under the time picker of the daily summary option when the time zone's name is not known",
  },
  replyInThread: {
    defaultMessage: "Reply in the thread of this run's first message",
    id: "G0aHUcanC4",
    description:
      "Checkbox of a Slack step: the message is posted as a reply under the first Slack message the same run sent to the channel",
  },
  replyInThreadHelp: {
    defaultMessage: "Keeps a run's updates together. The first message of a run starts the thread.",
    id: "9ycwhrLmVl",
    description: "Help under the Reply in the thread checkbox of a Slack step",
  },
  cardGather: {
    defaultMessage: "One message per {minutes, number} min",
    id: "62tRomIhNx",
    description:
      "On a Slack or email step's card: messages of runs within this many minutes go out as one",
  },
  cardHourly: {
    defaultMessage: "Hourly summary",
    id: "S4WTubKY4u",
    description: "On a Slack or email step's card: its messages go out together once an hour",
  },
  cardDaily: {
    defaultMessage: "Daily summary",
    id: "uhcXJcbyqu",
    description: "On a Slack or email step's card: its messages go out together once a day",
  },
});
