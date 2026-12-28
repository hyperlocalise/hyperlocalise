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

export const workloadMessages = defineMessages({
  openJobs: {
    defaultMessage: "{count, plural, =0 {No open jobs} one {# open job} other {# open jobs}}",
    id: "LdRpnxvf63",
    description: "Under a person's name in a list of people: how many jobs they have to do",
  },
  overdue: {
    defaultMessage: "{count, number} overdue",
    id: "r5qy3h7v6Y",
    description: "After a person's open jobs: how many of them are past their due date",
  },
  dueSoon: {
    defaultMessage: "{count, number} due soon",
    id: "2EYNOGqY2N",
    description: "After a person's open jobs: how many of them are due within 24 hours",
  },
});
