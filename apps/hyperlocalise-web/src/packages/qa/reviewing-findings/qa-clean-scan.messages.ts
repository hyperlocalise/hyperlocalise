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

export const qaCleanScanMessages = defineMessages({
  title: {
    defaultMessage: "No issues found",
    id: "XOMD3jOREs",
    description: "Title shown when a finished QA scan has no findings",
  },
  description: {
    defaultMessage: "The latest checks passed. New findings show up here after the next scan.",
    id: "/6D4Fnklv0",
    description: "Description shown when a finished QA scan has no findings",
  },
});
