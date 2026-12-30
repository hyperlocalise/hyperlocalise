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

export const evalBadgesMessages = defineMessages({
  waiting: {
    defaultMessage: "Waiting",
    id: "7xGUv+YZg2",
    description: "Status of an eval that starts when another one ends",
  },
  preparing: {
    defaultMessage: "Preparing",
    id: "OUuKEuBYhp",
    description: "Status of an eval that is picking its strings and examples",
  },
  running: {
    defaultMessage: "Running",
    id: "2sVbYyu/ZC",
    description: "Status of an eval whose strings are being translated and compared",
  },
  failed: {
    defaultMessage: "Failed",
    id: "N9KIq1iApO",
    description: "Status of an eval that stopped with an error",
  },
  cancelled: {
    defaultMessage: "Cancelled",
    id: "iWm0EXTsss",
    description: "Status of an eval that people cancelled",
  },
  better: {
    defaultMessage: "New version is better",
    id: "OOC6RDl2OA",
    description: "Result of an eval that compared a new version with the current one",
  },
  worse: {
    defaultMessage: "New version is worse",
    id: "RlynaGw2Q/",
    description: "Result of an eval that compared a new version with the current one",
  },
  no_clear_difference: {
    defaultMessage: "No clear difference",
    id: "TcCaIh1rVR",
    description: "Result of an eval in which neither version won clearly",
  },
  unreliable: {
    defaultMessage: "Result not reliable",
    id: "s2yFb9aNLa",
    description: "Result of an eval whose AI judge chose differently from people",
  },
  too_few: {
    defaultMessage: "Too few to tell",
    id: "3etPKLL8hQ",
    description: "Result of an eval in which too few strings had a winner",
  },
});
