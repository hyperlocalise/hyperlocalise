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

export const reportsLayoutMessages = defineMessages({
  title: {
    id: "0OJc7+rkfv",
    defaultMessage: "Reports",
    description: "Heading of the Reports page",
  },
  recordingSince: {
    id: "XvgtToCdk/",
    defaultMessage: "Recording since {date}",
    description: "Status line of the Reports page: when Reports began recording for the workspace",
  },
  notRecording: {
    id: "C+pVy0SsnP",
    defaultMessage: "Nothing recorded yet",
    description: "Status line of the Reports page before anything has been recorded",
  },
  aboutFigures: {
    id: "w8cUj9GlZc",
    defaultMessage: "About these figures",
    description: "Accessible name of the button that explains how the Reports figures are counted",
  },
  utcDays: {
    id: "qsnlm9OO0o",
    defaultMessage: "Days and weeks use UTC.",
    description: "Note on the Reports page: days and weeks are UTC days",
  },
  groupOverview: {
    id: "kzB29vPyzq",
    defaultMessage: "Overview",
    description: "Reports tab: what was done in the chosen dates",
  },
  groupOutput: {
    id: "iZP5T1j4Xm",
    defaultMessage: "Output",
    description: "Reports tab grouping word counts and AI usage",
  },
  groupPeople: {
    id: "IhDH7jqoiK",
    defaultMessage: "People",
    description: "Reports tab grouping contributors and logged time",
  },
  groupMoney: {
    id: "zMAqAdu/oX",
    defaultMessage: "Money",
    description: "Reports tab grouping costs, cost estimates and budgets",
  },
  viewsLabel: {
    id: "vh6ruZTydJ",
    defaultMessage: "View",
    description: "Accessible name of the list of reports within one Reports tab",
  },
  ownTimeOnly: {
    id: "+FItbgGdn4",
    defaultMessage:
      "You see the time you logged and the work you finished. The other reports are for admins and localization managers.",
    description:
      "Note on the Reports page for roles that cannot see what work costs: they only see their own time and work",
  },
  freshness: {
    id: "MtHbnOz2HY",
    defaultMessage: "Counts update about every 15 minutes.",
    description: "Note on the Reports page: how recent its figures are",
  },
  languagesLink: {
    id: "h/ydXnWprX",
    defaultMessage: "For the project's state now, see Languages on the project page",
    description: "Link from a project's Reports page to the Languages panel on its overview",
  },
  summaryPending: {
    id: "c3j6tppku4",
    defaultMessage:
      "Recent work is still being counted, so the latest numbers may be a little behind.",
    description: "Note on the Reports page while recent work has not been added to the report yet",
  },
  tabsLabel: {
    id: "Rb4oe0xPau",
    defaultMessage: "Report",
    description: "Accessible name of the list of Reports tabs",
  },
});
