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

export const chartMessages = defineMessages({
  total: {
    defaultMessage: "Total",
    id: "PGC5d8BZOg",
    description: "Last line of a chart's details for one day, week or month: its series together",
  },
  point: {
    defaultMessage: "{name}: {values}",
    id: "lniIGEIVe0",
    description:
      "What a screen reader says for one bar or point of a chart. {name} is its day, week or month, {values} the numbers, such as '1,200' or 'AI 900, Person 300'",
  },
  seriesValue: {
    defaultMessage: "{series} {value}",
    id: "j6XNxHau75",
    description: "One series and its number, read by a screen reader, such as 'AI 900'",
  },
  about: {
    defaultMessage: "about {number}",
    id: "AJqGDJPM6o",
    description: "An estimated number, read by a screen reader",
  },
});
