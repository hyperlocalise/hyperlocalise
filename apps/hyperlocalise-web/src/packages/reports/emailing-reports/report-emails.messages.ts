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

export const reportEmailsMessages = defineMessages({
  open: {
    id: "0ddiKYYkKw",
    defaultMessage: "Email this report",
    description:
      "Button on the Reports page that opens the schedule for getting the report by email",
  },
  title: {
    id: "T8IA3SJq/9",
    defaultMessage: "Get this report by email",
    description: "Title of the dialog that schedules the open report as an email to oneself",
  },
  description: {
    id: "e/g6Wcfk9R",
    defaultMessage:
      "Hyperlocalise sends you the open report with its filters, the main figures and a CSV file. Only you get it.",
    description: "Text under the title of the dialog that schedules a report as an email",
  },
  report: {
    defaultMessage: "Report",
    id: "t5KfVtslOW",
    description: "Label of the report that will be sent by email, with its filters",
  },
  saveFailed: {
    defaultMessage: "Couldn't schedule the email",
    id: "etA8rWLHur",
    description: "Title of the notice when a report email could not be scheduled or changed",
  },
  stopFailed: {
    defaultMessage: "Couldn't stop the email",
    id: "UcPbn+ymEP",
    description: "Title of the notice when a report email could not be stopped",
  },
  frequency: {
    id: "bKda5iYGWi",
    defaultMessage: "How often",
    description: "Label of the field that sets how often a report comes by email",
  },
  daily: {
    id: "7sgHorx2ls",
    defaultMessage: "Every day",
    description: "How often a report comes by email",
  },
  weekly: {
    id: "JKNvltjM3x",
    defaultMessage: "Every week",
    description: "How often a report comes by email",
  },
  monthly: {
    id: "RUMuavNRPt",
    defaultMessage: "Every month",
    description: "How often a report comes by email",
  },
  weekday: {
    id: "1768jYFa6t",
    defaultMessage: "Day",
    description: "Label of the field that sets the day of the week a report comes by email",
  },
  dailyCovers: {
    id: "KBJeDo9MSr",
    defaultMessage: "Comes each morning and covers the day before.",
    description: "What a daily report email covers",
  },
  weeklyCovers: {
    id: "05JIbzTQbK",
    defaultMessage: "Comes in the morning and covers the 7 days before.",
    description: "What a weekly report email covers",
  },
  monthlyCovers: {
    id: "yeIDvfDKYJ",
    defaultMessage: "Comes on the morning of the 1st and covers the month before.",
    description: "What a monthly report email covers",
  },
  budgetsCover: {
    id: "vCwhmeRFOl",
    defaultMessage: "Comes in the morning and shows the budgets as they are then.",
    description: "What a report email about budgets covers, whichever schedule it has",
  },
  schedule: {
    id: "a5JdAHVtyT",
    defaultMessage: "Schedule email",
    description: "Button that starts sending the open report by email",
  },
  save: {
    id: "3uBgHzSOC3",
    defaultMessage: "Save schedule",
    description: "Button that changes when the open report comes by email",
  },
  scheduled: {
    defaultMessage: "Scheduled for {date}",
    id: "BrtkVHrE23",
    description:
      "Shown for two seconds beside the button that schedules report emails, after a schedule was saved; date has the day and time of the next email",
  },
  listTitle: {
    id: "g2EomyE+tS",
    defaultMessage: "Your report emails",
    description: "Heading of the list of reports the person gets by email",
  },
  daySchedule: {
    id: "didO6QsS2E",
    defaultMessage: "{report}, every day",
    description: "A daily report email in the list; report is its name, such as Word counts",
  },
  weekSchedule: {
    id: "oztK6ZXrKi",
    defaultMessage: "{report}, every {weekday}",
    description: "A weekly report email in the list; weekday is the name of a day, such as Monday",
  },
  monthSchedule: {
    id: "43s7DfNpws",
    defaultMessage: "{report}, on the 1st of every month",
    description: "A monthly report email in the list; report is its name, such as Word counts",
  },
  next: {
    id: "S8zM/AeiE/",
    defaultMessage: "Next: {date}",
    description: "When the next email of a scheduled report comes; date has the day and time",
  },
  wholeWorkspace: {
    id: "LJAqxHowGV",
    defaultMessage: "All projects",
    description: "What a report email covers when no project is chosen",
  },
  deletedProject: {
    id: "NSqbmum61Z",
    defaultMessage: "Deleted project",
    description: "Shown for a report email whose project no longer exists",
  },
  oneTask: {
    id: "gCC65E0Scz",
    defaultMessage: "One task",
    description: "Shown for a report email that is narrowed to a single task",
  },
  moreFilters: {
    id: "lUDJYjWWvX",
    defaultMessage: "More filters",
    description: "Shown for a report email that is narrowed by AI usage details, such as a model",
  },
  stop: {
    id: "PcTKh2oJ5w",
    defaultMessage: "Stop",
    description: "Button that stops a scheduled report email",
  },
  stopLabel: {
    id: "OMKOcCoXvF",
    defaultMessage: "Stop: {schedule}",
    description:
      "Accessible name of the button that stops a report email; schedule is its name and how often it comes",
  },
  stopped: {
    defaultMessage: "Stopped",
    id: "IODRSSGs5a",
    description:
      "Shown for two seconds in the row of a scheduled report email after it was stopped",
  },
  failed: {
    id: "hOFD7occvF",
    defaultMessage: "The last one couldn't be sent.",
    description: "Problem shown on a scheduled report email whose last email was not sent",
  },
  failedProject: {
    id: "HLA0bg5XPW",
    defaultMessage: "The last one was not sent because its project no longer exists.",
    description: "Problem shown on a scheduled report email whose project was deleted",
  },
  failedAddress: {
    id: "qd1wh4F+lu",
    defaultMessage: "The last one couldn't be sent to your email address.",
    description: "Problem shown on a scheduled report email that the email service refused to send",
  },
});
