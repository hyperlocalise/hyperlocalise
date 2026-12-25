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

export const projectFilesTableMessages = defineMessages({
  name: {
    defaultMessage: "Name",
    id: "bbXr6Tzd1d",
    description: "Column of the project's files with the name and folder of each file",
  },
  status: {
    defaultMessage: "Status",
    id: "6Mte4h2AHP",
    description: "Column of the project's files with the work left in each file",
  },
  translated: {
    defaultMessage: "Translated",
    id: "AcoSyDwMrQ",
    description: "Column of the project's files with the translated part in percent. Keep it short",
  },
  strings: {
    defaultMessage: "Strings",
    id: "Pz0DXQPD0R",
    description: "Column of the project's files with the number of strings. Keep it short",
  },
  words: {
    defaultMessage: "Words",
    id: "lMNvZhdR/S",
    description: "Column of the project's files with the number of source words. Keep it short",
  },
  updated: {
    defaultMessage: "Updated",
    id: "m7JFqit82+",
    description: "Column of the project's files with when each file was last uploaded",
  },
});
