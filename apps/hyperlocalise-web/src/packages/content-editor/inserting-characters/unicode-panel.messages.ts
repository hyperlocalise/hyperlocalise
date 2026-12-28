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

export const contentEditorUnicodePanelMessages = defineMessages({
  title: {
    defaultMessage: "Unicode table",
    id: "PpU1kY1S8O",
    description: "Section heading for the CAT unicode character table",
  },
  category: {
    defaultMessage: "Commonly used",
    id: "MFyr6tzoKS",
    description: "Category label for translator-essential unicode characters",
  },
  searchPlaceholder: {
    defaultMessage: "Search symbols",
    id: "JXQ6OP7JfI",
    description: "Placeholder for filtering the CAT unicode character table",
  },
  searchAria: {
    defaultMessage: "Search unicode symbols",
    id: "aQyJu30/D6",
    description: "Accessible label for the CAT unicode character search field",
  },
  emptySearch: {
    defaultMessage: "No symbols match “{query}”.",
    id: "fzFR5CZA1L",
    description: "Empty state when unicode character search has no matches",
  },
  insertAria: {
    defaultMessage: "Insert {name}, {code}",
    id: "bHNXIi2X6c",
    description: "Accessible label for a unicode character button in the CAT table",
  },
});
