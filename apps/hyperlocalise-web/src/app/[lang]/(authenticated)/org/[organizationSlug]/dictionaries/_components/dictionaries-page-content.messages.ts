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

export const dictionariesPageContentMessages = defineMessages({
  loadFailed: {
    defaultMessage: "Couldn't load dictionaries.",
    id: "00A0rbyOSD",
    description: "Error when the dictionaries list cannot be loaded",
  },
  createFailed: {
    defaultMessage: "Couldn't create the dictionary.",
    id: "IlAmGwTjji",
    description: "Error when creating a spellcheck dictionary fails",
  },
  nameRequired: {
    defaultMessage: "Enter a name.",
    id: "YbMmg9p0CC",
    description: "Validation error for an empty dictionary name",
  },
});
