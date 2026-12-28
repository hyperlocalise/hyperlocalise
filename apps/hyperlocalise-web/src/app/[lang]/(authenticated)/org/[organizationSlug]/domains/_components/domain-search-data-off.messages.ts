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

export const domainSearchDataOffMessages = defineMessages({
  title: {
    defaultMessage: "Search data is not turned on",
    id: "TWIMZx9laX",
    description:
      "Title of the overview, keyword and rank pages of a domain when the workspace does not have search data",
  },
  description: {
    defaultMessage:
      "Ask us to turn on the overview, keyword research and rank tracking for this workspace. Search Console and the localisation audit work without them.",
    id: "RmPDobUtmp",
    description:
      "Explanation on the overview, keyword and rank pages of a domain when the workspace does not have search data",
  },
  contact: {
    defaultMessage: "Contact support",
    id: "L3opCMRLDq",
    description:
      "Email link on the overview, keyword and rank pages of a domain when search data is not turned on",
  },
});
