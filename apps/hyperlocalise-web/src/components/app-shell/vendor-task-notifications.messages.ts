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
    defaultMessage:
      "{count, plural, =0 {Task updates} one {Task updates, # unread} other {Task updates, # unread}}",
    id: "T2HhPzLtE9",
    description: "Accessible label for the vendor header button that lists task updates",
  },
  title: {
    defaultMessage: "Task updates",
    id: "b3nf5JMDkn",
    description: "Heading of the vendor task updates menu",
  },
  empty: {
    defaultMessage: "No task updates yet",
    id: "/XjRwZn+we",
    description: "Shown in the vendor task updates menu when there are none",
  },
  markAllRead: {
    defaultMessage: "Mark all read",
    id: "aU0JfXfmuT",
    description: "Button in the vendor task updates menu that marks every update read",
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
});
