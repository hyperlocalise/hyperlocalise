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

export const issueSheetPageContentMessages = defineMessages({
  sectionTitle: {
    defaultMessage: "Queries",
    id: "xotII997CO",
    description: "Section title for the project Queries page",
  },
  column: {
    defaultMessage: "Column",
    id: "QbB9yIc9Ea",
    description: "Button to open the add column dialog on the Issue Sheet page",
  },
  issue: {
    defaultMessage: "Query",
    id: "9pcRPLhFH3",
    description: "Button to open the create issue dialog on the Issue Sheet page",
  },
  summaryTotal: {
    defaultMessage: "{count} total",
    id: "ZAEjcUnwS/",
    description: "Badge showing total issue count on the Issue Sheet page",
  },
  summaryOpen: {
    defaultMessage: "{count} open",
    id: "IksPpT37Wn",
    description: "Badge showing open issue count on the Issue Sheet page",
  },
  summaryInProgress: {
    defaultMessage: "{count} in progress",
    id: "387cF7V3kv",
    description: "Badge showing in-progress issue count on the Issue Sheet page",
  },
  summaryResolved: {
    defaultMessage: "{count} resolved",
    id: "6MVGeLFs1Q",
    description: "Badge showing resolved issue count on the Issue Sheet page",
  },
  summaryMatching: {
    defaultMessage: "{count} matching",
    id: "1H3clNZiEb",
    description: "Badge showing filtered matching issue count on the Issue Sheet page",
  },
  columnIssue: {
    defaultMessage: "Query",
    id: "OWQnve7kJj",
    description: "Table column header for the issue title and details",
  },
  columnStatus: {
    defaultMessage: "Status",
    id: "FZR01zQdR+",
    description: "Table column header for issue status",
  },
  columnType: {
    defaultMessage: "Type",
    id: "mG1/3d7d9k",
    description: "Table column header for issue type",
  },
  columnLocale: {
    defaultMessage: "Language",
    id: "ONYdOkNhwb",
    description: "Table column header for target locale",
  },
  columnLink: {
    defaultMessage: "Link",
    id: "4No/FCwLf4",
    description: "Table column header for the issue link",
  },
  columnAssignee: {
    defaultMessage: "Assignee",
    id: "hVUJVF+t4e",
    description: "Table column header for issue assignee",
  },
  loadingIssues: {
    defaultMessage: "Loading queries…",
    id: "mfTJtv++51",
    description: "Loading state shown while Issue Sheet rows are fetching",
  },
  loadIssuesError: {
    defaultMessage: "Couldn't load queries.",
    id: "sPGd7YAya9",
    description: "Error state when Queries rows fail to load",
  },
  openInContentEditor: {
    defaultMessage: "Open in Content Editor",
    id: "s9vKrtKT/S",
    description: "Link label to open the related Content Editor segment for an issue",
  },
  openLink: {
    defaultMessage: "Open link",
    id: "QzVVoUN1T8",
    description: "Link label to open an external or linked issue URL",
  },
  enrichmentPlaceholder: {
    defaultMessage: "Run context later",
    id: "3u+0/ub7YY",
    description: "Placeholder for an enrichment custom column cell",
  },
  addNotePlaceholder: {
    defaultMessage: "Add note",
    id: "eG+YSYp5YT",
    description: "Placeholder for a long-text custom column cell",
  },
  updateFailed: {
    defaultMessage: "Update failed",
    id: "uZx7iljvGI",
    description: "Fallback toast when updating an Issue Sheet row fails",
  },
  cellUpdateFailed: {
    defaultMessage: "Cell update failed",
    id: "//aw3pq5aP",
    description: "Fallback toast when updating a custom Issue Sheet cell fails",
  },
  requestFailed: {
    defaultMessage: "Request failed",
    id: "v5cHP+g65A",
    description: "Fallback error when an Issue Sheet API request fails",
  },
});
