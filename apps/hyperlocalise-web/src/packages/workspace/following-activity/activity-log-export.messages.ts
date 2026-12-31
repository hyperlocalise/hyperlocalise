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

export const activityLogExportMessages = defineMessages({
  open: {
    defaultMessage: "Export",
    id: "c0nreG/SYh",
    description: "Button on the activity logs page that opens the dialog to export the log",
  },
  title: {
    defaultMessage: "Export activity log",
    id: "7/JaOd7AsL",
    description: "Title of the dialog that exports the activity log to a file",
  },
  description: {
    defaultMessage: "Export the workspace’s activity between two dates as a CSV file.",
    id: "s263ugBKO/",
    description: "Read out for the dialog that exports the activity log",
  },
  from: {
    defaultMessage: "From",
    id: "67o62lMeqC",
    description: "Label of the first day of the activity to export",
  },
  to: {
    defaultMessage: "To",
    id: "eR/p2xT2gG",
    description: "Label of the last day of the activity to export",
  },
  missingDates: {
    defaultMessage: "Choose the first and the last day.",
    id: "cllsUchMjm",
    description: "Error when a day of the activity to export is missing",
  },
  note: {
    defaultMessage: "You can leave while the file is made. It stays here for 7 days.",
    id: "y1RlcozNKN",
    description: "Beside the button that exports the activity log",
  },
  submit: {
    defaultMessage: "Export CSV",
    id: "dhTEVsNEfK",
    description: "Button that starts an export of the activity log",
  },
  close: {
    defaultMessage: "Close",
    id: "Gh4lltrs9h",
    description: "Closes the dialog of activity log exports when no new export can be made",
  },
  startFailed: {
    defaultMessage: "Couldn't export the activity log",
    id: "cw6jAcxHf0",
    description: "Title of the notice when an export of the activity log can't start",
  },
  downloadFailed: {
    defaultMessage: "Couldn't download the file",
    id: "jqpU5MAevB",
    description: "Title of the notice when the file of an activity log export can't be downloaded",
  },
  recent: {
    defaultMessage: "Recent exports",
    id: "luslbZSheh",
    description: "Heading of the list of activity log exports of the last week",
  },
  preparing: {
    defaultMessage: "Preparing",
    id: "u2KP2Xw+db",
    description: "Status of an activity log export whose file is being made",
  },
  failed: {
    defaultMessage: "Failed",
    id: "Fp79GOcQpY",
    description: "Status of an activity log export that went wrong",
  },
  cancelled: {
    defaultMessage: "Cancelled",
    id: "TVHcix/I5Y",
    description: "Status of an activity log export that was stopped",
  },
  entries: {
    defaultMessage: "{rows, plural, one {# entry} other {# entries}}",
    id: "CDnXHItgXL",
    description: "How many activity log entries an exported file has",
  },
  keptUntil: {
    defaultMessage: "Kept until {date}",
    id: "YdeovWFx6O",
    description: "The last day that the file of an activity log export can be downloaded",
  },
  download: {
    defaultMessage: "Download",
    id: "npaJX0j9zv",
    description: "Button that downloads the file of an activity log export",
  },
  downloadLabel: {
    defaultMessage: "Download {period}",
    id: "qTX2yliqia",
    description:
      "Name of the button that downloads an activity log export, for screen readers. period is the exported days, such as 1 – 31 Dec 2026",
  },
});
