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

export const jobsDownloadMessages = defineMessages({
  download: {
    defaultMessage: "Download",
    id: "lRB1wbbMxq",
    description: "Button above a list of jobs that opens a menu with the kinds of file",
  },
  csv: {
    defaultMessage: "CSV",
    id: "fYa59KYAYd",
    description: "Menu item that downloads the list of jobs as a CSV file",
  },
  excel: {
    defaultMessage: "Excel",
    id: "oSo36+GscF",
    description: "Menu item that downloads the list of jobs as an Excel file",
  },
  hint: {
    defaultMessage: "Every job that matches your filters, with the columns you see",
    id: "iOE8pG7TnR",
    description: "In the menu to download a list of jobs, says what the file will have",
  },
  preparing: {
    defaultMessage: "Reading jobs",
    id: "fFndzi1+yk",
    description: "Beside a count, while the jobs for a file are loading",
  },
});
