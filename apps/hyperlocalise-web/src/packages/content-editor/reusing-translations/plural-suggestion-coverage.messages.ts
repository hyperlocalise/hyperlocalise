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

export const pluralSuggestionCoverageMessages = defineMessages({
  suggestionFillsSomeForms: {
    defaultMessage: "Fills {filled} only. Using it keeps the text already in {missing}.",
    id: "Img3CIYXY/",
    description:
      "Under a translation memory match or AI suggestion for a plural that lacks some forms the target language needs. {filled} and {missing} are lists of plural form names such as 'one, other' and 'few, many'",
  },
});
