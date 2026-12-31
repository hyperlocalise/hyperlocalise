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

export const jobFiguresMessages = defineMessages({
  open: {
    defaultMessage: "Open jobs",
    id: "lKwDHLm1VW",
    description: "Figure above a list of jobs: how many are not finished",
  },
  dueSoon: {
    defaultMessage: "Due in 7 days",
    id: "ccr35W0VD/",
    description: "Figure above a list of jobs: how many are due within the next seven days",
  },
  overdue: {
    defaultMessage: "Overdue",
    id: "SlpkmwvNHJ",
    description: "Figure above a list of jobs: how many are past their due date",
  },
  atLeast: {
    defaultMessage: "{count}+",
    id: "jyatAKysYD",
    description:
      "A figure above a list of jobs when there are more than could be counted, such as 100+",
  },
});
