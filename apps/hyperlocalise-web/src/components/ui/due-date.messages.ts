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

export const dueDateMessages = defineMessages({
  due: {
    defaultMessage: "Due",
    id: "fs7Vqhkqen",
    description: "Read by screen readers for the calendar icon before a due date, such as Dec 27",
  },
  overdue: {
    defaultMessage: "Overdue, {date}",
    id: "POOFT/4gfq",
    description: "A due date that has passed while the work is still open, such as Overdue, Dec 20",
  },
  today: {
    defaultMessage: "Today",
    id: "3odLnds2/E",
    description: "Due date of work that is due by the end of today, after a calendar icon",
  },
  todayAt: {
    defaultMessage: "Today, {time}",
    id: "8v9ebX0X7q",
    description: "Due date of work that is due today at a set time, such as Today, 5:00 PM",
  },
  tomorrow: {
    defaultMessage: "Tomorrow",
    id: "uKMxufYId5",
    description: "Due date of work that is due by the end of tomorrow, after a calendar icon",
  },
  tomorrowAt: {
    defaultMessage: "Tomorrow, {time}",
    id: "WvE1X7db/3",
    description: "Due date of work that is due tomorrow at a set time, such as Tomorrow, 9:00 AM",
  },
  exact: {
    defaultMessage: "{date} ({distance})",
    id: "1D7e/ipszD",
    description:
      "Tooltip of a due date: the full date and time, then how far away it is, such as Dec 27, 2026, 5:00 PM (in 3 days)",
  },
});
