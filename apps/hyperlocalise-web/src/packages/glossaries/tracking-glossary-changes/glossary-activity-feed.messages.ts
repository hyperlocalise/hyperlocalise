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

export const glossaryActivityFeedMessages = defineMessages({
  searchPlaceholder: {
    defaultMessage: "Search event details",
    id: "x9HI7zKaWm",
    description: "Glossary history search input placeholder",
  },
  emptyTitle: {
    defaultMessage: "No history yet",
    id: "Smebv4yC+R",
    description: "Glossary history empty state title",
  },
  emptyDescription: {
    defaultMessage: "Glossary imports and changes will appear here.",
    id: "DJ76ekFqdE",
    description: "Glossary history empty state description",
  },
  errorDescription: {
    defaultMessage: "Try again to load the latest glossary history.",
    id: "5ZQ992jk22",
    description: "Glossary history error state description",
  },
  unavailableTitle: {
    defaultMessage: "Glossary history is unavailable",
    id: "4rC9Np88HF",
    description: "Glossary history unavailable state title",
  },
  unavailableDescription: {
    defaultMessage: "This glossary does not expose local history.",
    id: "+kFbrUG7wz",
    description: "Glossary history unavailable state description",
  },
  invalidCursor: {
    defaultMessage: "That page is no longer valid. Showing the first page.",
    id: "BxVa0XAhsz",
    description: "Status announced when a glossary history cursor can no longer be used",
  },
  searchLabel: {
    defaultMessage: "Search history",
    id: "XX0l5kWHfE",
    description: "Glossary history search input label",
  },
  loadMore: {
    defaultMessage: "Load more",
    id: "w0sul/7gcV",
    description: "Load another page of glossary history",
  },
  errorTitle: {
    defaultMessage: "Couldn't load the glossary history",
    id: "I1omfNR3es",
    description: "Glossary history error state title",
  },
});
