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
/** A link to another query, seen from this one. */
export type IssueRelationshipPresentedKind =
  | "related"
  | "blocks"
  | "blocked_by"
  | "duplicate_of"
  | "duplicate";

export type IssueRelationship = {
  id: string;
  presentedKind: IssueRelationshipPresentedKind;
  otherIssue: { issueId: string; projectId: string; title: string; status: string };
  createdAt: string;
};

/** What someone can choose. The other end of a duplicate shows as "duplicate". */
export type IssueRelationshipRequestKind = "related" | "blocks" | "blocked_by" | "duplicate_of";

/** A query that can be linked. */
export type IssueSearchResult = {
  issueId: string;
  projectId: string;
  title: string;
  status: string;
};

/** Looks for a query to link while someone types. */
export type IssueRelationshipSearch = {
  /** The text to look for, or null when nobody is looking. */
  onSearch: (query: string | null) => void;
  results: IssueSearchResult[];
  isSearching: boolean;
};
