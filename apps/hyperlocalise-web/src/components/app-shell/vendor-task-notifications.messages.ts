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
  empty: {
    defaultMessage: "No updates about your tasks yet",
    id: "RvjSyqv17v",
    description: "Shown in the vendor's Inbox when there are none",
  },
  markAllRead: {
    defaultMessage: "Mark all read",
    id: "D3pAFeWOYT",
    description: "Button in the vendor's Inbox that marks every update read",
  },
  emailMe: {
    defaultMessage: "Email me about my tasks",
    id: "EiXsLUUfcz",
    description: "Switch in the vendor's Inbox that turns emails about their tasks on or off",
  },
  emailLoadError: {
    defaultMessage: "Could not load your email setting.",
    id: "ZmVC10035X",
    description: "Shown in the vendor's Inbox when the email setting fails to load",
  },
  emailSaveError: {
    defaultMessage: "Could not save your email setting.",
    id: "j3YcN9yWH/",
    description: "Toast when the email setting in the vendor's Inbox fails to save",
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
  cancelled: {
    defaultMessage: "Cancelled: you no longer need to work on it",
    id: "0tqFdax3jK",
    description: "Vendor task update: the task given to them was cancelled",
  },
  title: {
    defaultMessage: "Inbox",
    id: "YIcshpBjht",
    description:
      "Heading of the vendor's Inbox, a panel under the bell that lists updates about their tasks",
  },
  needsYou: {
    defaultMessage: "Needs you",
    id: "LDGoZXf/2K",
    description:
      "Heading in the vendor's Inbox over updates that ask for work: overdue tasks, strings sent back, tasks due soon",
  },
  answers: {
    defaultMessage: "Answers to your queries",
    id: "MPrWSqigrU",
    description: "Heading in the vendor's Inbox over answers to queries they created",
  },
  tasks: {
    defaultMessage: "Your tasks",
    id: "xd9j0nHJmq",
    description:
      "Heading in the vendor's Inbox over news about their tasks that asks for nothing urgent",
  },
  loading: {
    defaultMessage: "Loading your updates",
    id: "wfbgPv23yD",
    description: "Says to screen readers that the vendor's Inbox is loading",
  },
  loadError: {
    defaultMessage: "Could not load your updates.",
    id: "XyVMAjevI3",
    description: "Shown in the vendor's Inbox when the updates fail to load",
  },
  markRead: {
    defaultMessage: "Mark as read",
    id: "sarxzTCteo",
    description: "Button on the dot beside an unread update in the vendor's Inbox",
  },
  fix: {
    defaultMessage: "Fix",
    id: "L7zgu0JbKv",
    description: "Button beside a string that was sent back to the vendor; opens it in the editor",
  },
  openString: {
    defaultMessage: "Open string",
    id: "4arVHJ7g4N",
    description:
      "Button beside an answered query in the vendor's Inbox; opens the string it is about in the editor",
  },
  openTask: {
    defaultMessage: "Open task",
    id: "YK2bfb9XLk",
    description: "Button beside an update about a task in the vendor's Inbox; opens the task",
  },
  assignedBy: {
    defaultMessage: "{name} gave you this task",
    id: "mUrhxU1RBo",
    description: "Vendor task update: a person assigned the task to them",
  },
  claimed: {
    defaultMessage: "You claimed this task",
    id: "nTNZAbXnLW",
    description: "Vendor task update: a task that was free to claim is theirs now",
  },
  sentBack: {
    defaultMessage: "Sent back to you",
    id: "1ZHzwAGVix",
    description:
      "Vendor task update: a reviewer sent one of the task's strings back to them to fix; the string's name is shown above",
  },
  sentBackBy: {
    defaultMessage: "{name} sent this back",
    id: "qLHapm1z01",
    description:
      "Vendor task update: the named reviewer sent one of the task's strings back to them to fix; the string's name is shown above",
  },
  changedSince: {
    defaultMessage: "Sent back, changed since",
    id: "syn/pduneb",
    description:
      "Vendor task update: a string was sent back to them, and its translation or status has changed after that, so it needs nothing more",
  },
  queryAnswered: {
    defaultMessage: "Your query was answered",
    id: "onZWfjTRSL",
    description:
      "Vendor task update: someone answered a query they created about a string of their task; the query is shown above and the answer below",
  },
  answeredBy: {
    defaultMessage: "{name} answered",
    id: "tAoRMgNTxP",
    description:
      "Vendor task update: the named person, or the Hyperlocalise agent, answered a query they created; the query is shown above and the answer below",
  },
  dueSoon: {
    defaultMessage: "Due soon",
    id: "7UXH75Ri8Y",
    description: "Vendor task update: the task is due within a day",
  },
  dueIn: {
    defaultMessage: "Due in {duration}",
    id: "gVMAwcEZtR",
    description: "Vendor task update: how long is left, such as Due in 3 hours",
  },
  dueRemoved: {
    defaultMessage: "No longer has a due date",
    id: "IWBONlQg5r",
    description:
      "Vendor task update: the task had a due date when the update was sent and has none now",
  },
  overdue: {
    defaultMessage: "Overdue",
    id: "9iEPFpmIsu",
    description: "Vendor task update: the task is past its due date",
  },
  overdueBy: {
    defaultMessage: "Overdue by {duration}",
    id: "fab2WGAU5d",
    description: "Vendor task update: how late the task is, such as Overdue by 2 days",
  },
  done: {
    defaultMessage: "Done",
    id: "WFZ0MpGo5o",
    description: "Vendor task update: the task has been marked done since the update was sent",
  },
  moreLanguages: {
    defaultMessage: "{languages}\u00a0+{count, number}",
    id: "BYF7AuZkpH",
    description:
      "Languages of a task in the vendor's Inbox: the first two codes, then how many more, such as fr-FR, de-DE +3",
  },
  untitled: {
    defaultMessage: "Your task",
    id: "eq9Dg0ibGE",
    description: "Stands in for the name of a task or string in the vendor's Inbox that has none",
  },
});
