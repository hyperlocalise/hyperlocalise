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

export const vendorTaskNotificationsMessages = defineMessages({
  open: {
    defaultMessage: "{count, plural, =0 {Inbox} one {Inbox, # unread} other {Inbox, # unread}}",
    id: "NbLaN/MFIP",
    description: "Accessible label for the vendor header button that opens their Inbox",
  },
  title: {
    defaultMessage: "Inbox",
    id: "/RRTdC/7lI",
    description: "Heading of the vendor's Inbox, a menu that lists updates about their tasks",
  },
  empty: {
    defaultMessage: "No updates about your tasks yet",
    id: "RvjSyqv17v",
    description: "Shown in the vendor's Inbox when there are none",
  },
  unread: {
    defaultMessage: "Unread",
    id: "Q3Uy8uhWcx",
    description: "Names the dot beside an update in the vendor's Inbox that they have not read",
  },
  markAllRead: {
    defaultMessage: "Mark all read",
    id: "aU0JfXfmuT",
    description: "Button in the vendor task updates menu that marks every update read",
  },
  emailMe: {
    defaultMessage: "Email me about my tasks",
    id: "4zFHvoEhM8",
    description:
      "Switch in the vendor task updates menu that turns emails about their tasks on or off",
  },
  emailLoadError: {
    defaultMessage: "Could not load your email setting.",
    id: "NnEItA9ksv",
    description: "Shown in the vendor task updates menu when the email setting fails to load",
  },
  emailSaveError: {
    defaultMessage: "Could not save your email setting.",
    id: "izk12CIOid",
    description: "Toast when the email setting in the vendor task updates menu fails to save",
  },
  assigned: {
    defaultMessage: "You were given this task",
    id: "SZRKj9gYdJ",
    description: "Vendor task update: the task was assigned to them",
  },
  readyForReview: {
    defaultMessage: "Ready for your review",
    id: "i4A7M/kiSy",
    description: "Vendor task update: the task reached review",
  },
  opened: {
    defaultMessage: "Open: you can start now",
    id: "1Oigi78mTR",
    description: "Vendor task update: the task before this one is done, so this task opened",
  },
  available: {
    defaultMessage: "Available: you can claim it",
    id: "/hC4S3HwOU",
    description:
      "Vendor task update: a task given to the vendor's team is open and nobody has claimed it",
  },
  sentBack: {
    defaultMessage: "String sent back to you",
    id: "VOX+7ThAt+",
    description:
      "Vendor task update: a reviewer sent one of the task's strings back to them to fix; the string's name is shown above",
  },
  queryAnswered: {
    defaultMessage: "Your query was answered",
    id: "onZWfjTRSL",
    description:
      "Vendor task update: someone answered a query they created about a string of their task; the query is shown above and the answer below",
  },
  dueSoon: {
    defaultMessage: "Due soon",
    id: "7UXH75Ri8Y",
    description: "Vendor task update: the task is due within a day",
  },
  overdue: {
    defaultMessage: "Overdue",
    id: "9iEPFpmIsu",
    description: "Vendor task update: the task is past its due date",
  },
  cancelled: {
    defaultMessage: "Cancelled: you no longer need to work on it",
    id: "0tqFdax3jK",
    description: "Vendor task update: the task given to them was cancelled",
  },
});
