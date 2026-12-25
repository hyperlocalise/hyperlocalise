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
/** Where a proposed term came from. */
export type GlossaryProposalSource = "contributor" | "content_editor" | "qa_check" | "import";

/** A term that waits for a glossary manager. */
export type GlossaryProposal = {
  termId: string;
  /** The first term of the concept it joins or starts. */
  primaryTerm: string;
  /** Whether the term joins a concept already in the glossary or starts a new one. */
  kind: "add_term" | "new_concept";
  term: string;
  locale: string;
  status: string;
  forbidden: boolean;
  source: GlossaryProposalSource;
  reason: string | null;
  proposedBy: { userId: string; displayName: string; avatarUrl: string | null } | null;
  createdAt: string;
};

export type GlossaryRejectReason = "already_in_glossary" | "wrong_meaning" | "style_guide_conflict";

export type GlossaryProposalRejection = { reasonCode?: GlossaryRejectReason; note?: string };

export type GlossaryProposalReview = {
  termIds: string[];
  decision: "approve" | "reject";
} & GlossaryProposalRejection;

/** A term that someone suggests, with its translation. */
export type GlossaryTermSuggestion = {
  sourceTerm: string;
  translation: string;
  locale: string;
  reason?: string;
};
