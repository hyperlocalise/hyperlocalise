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

export const glossaryProposalsMessages = defineMessages({
  tab: {
    defaultMessage: "Proposals",
    id: "uazE9i2kJD",
    description: "Glossary detail tab that lists the terms waiting for review",
  },
  heading: {
    defaultMessage: "Proposed terms",
    id: "EnQaAhESZW",
    description: "Screen reader heading of the proposals tab",
  },
  proposeTerm: {
    defaultMessage: "Propose term",
    id: "rqRPoDfaaC",
    description: "Button for contributors to suggest a glossary term",
  },
  proposeDescription: {
    defaultMessage: "A glossary manager reviews your term before it is used.",
    id: "nwbNgE14gH",
    description: "Text under the Propose term heading",
  },
  sourceTerm: {
    defaultMessage: "Source term ({language})",
    id: "LL2lYQmNVN",
    description: "Label of the source term field when proposing a term",
  },
  translation: {
    defaultMessage: "Translation",
    id: "bOQsA0fgNH",
    description: "Label of the translation field when proposing a term",
  },
  language: {
    defaultMessage: "Language",
    id: "pPhi8efBnp",
    description: "Label of the language picker when proposing a term",
  },
  why: {
    defaultMessage: "Why this term?",
    id: "tkE+Md51F3",
    description: "Label of the optional note when proposing a term",
  },
  whyPlaceholder: {
    defaultMessage: "Optional. Where you saw it, or what it means.",
    id: "+PRWiZUmjK",
    description: "Placeholder of the optional note when proposing a term",
  },
  submit: {
    defaultMessage: "Send for review",
    id: "xWeL17GBv2",
    description: "Button that sends a proposed term",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "hZzXjiz4vD",
    description: "Button that closes a proposal form without sending it",
  },
  sent: {
    defaultMessage: "Term sent for review",
    id: "QGyQEiEqNQ",
    description: "Toast after a term was proposed",
  },
  sendFailed: {
    defaultMessage: "Unable to send this term",
    id: "l4Z9PV3k7+",
    description: "Toast when a proposed term could not be sent",
  },
  addsTerm: {
    defaultMessage: "Add to “{concept}” as {status}",
    id: "7xdhepz61d",
    description: "What a proposal does: adds a term with this status to a concept",
  },
  addsDraftTerm: {
    defaultMessage: "Add to “{concept}”",
    id: "/BLKBSzLJ3",
    description: "What a proposal does: adds a term to a concept",
  },
  addsConcept: {
    defaultMessage: "New concept “{concept}”",
    id: "Oj0eoAdkuU",
    description: "What a proposal does: starts a new concept",
  },
  sourceContributor: {
    defaultMessage: "Contributor",
    id: "oQUmHyP6AD",
    description: "Where a proposal came from: a person on the glossary page",
  },
  sourceContentEditor: {
    defaultMessage: "Content Editor",
    id: "wz9/Dyh9fy",
    description: "Where a proposal came from: the Content Editor. Product name.",
  },
  sourceQaCheck: {
    defaultMessage: "QA checks",
    id: "DhAhsu2v9R",
    description: "Where a proposal came from: a quality check",
  },
  sourceImport: {
    defaultMessage: "Import",
    id: "b4twaR/FI1",
    description: "Where a proposal came from: an imported file",
  },
  meta: {
    defaultMessage: "{name} · {time}",
    id: "aUeyudc+v7",
    description: "Who proposed a term and when",
  },
  someone: {
    defaultMessage: "Former member",
    id: "/dpijsJwph",
    description: "Stands in for a proposer who left the workspace",
  },
  columnTerm: {
    defaultMessage: "Proposed term",
    id: "MoucSxJdnH",
    description: "Proposals table column",
  },
  columnAdds: {
    defaultMessage: "What it adds",
    id: "pIwQYnqkut",
    description: "Proposals table column",
  },
  columnSource: {
    defaultMessage: "Source",
    id: "RgsLLszrOP",
    description: "Proposals table column",
  },
  columnProposed: {
    defaultMessage: "Proposed by",
    id: "3Rzxhj5bh7",
    description: "Proposals table column",
  },
  columnActions: {
    defaultMessage: "Decision",
    id: "C2LKfwn6le",
    description: "Proposals table column with the Approve and Reject buttons",
  },
  approve: {
    defaultMessage: "Approve",
    id: "+a4UDvit+B",
    description: "Button that approves a proposed term",
  },
  approveTerm: {
    defaultMessage: "Approve {term}",
    id: "/UhwQxdy0Z",
    description: "Accessible label of the Approve button on one proposal",
  },
  reject: {
    defaultMessage: "Reject",
    id: "ztOIDdmVc1",
    description: "Button that rejects a proposed term",
  },
  rejectTerm: {
    defaultMessage: "Reject {term}",
    id: "TSxGF0zhnJ",
    description: "Accessible label of the Reject button on one proposal",
  },
  approveSelected: {
    defaultMessage: "Approve selected",
    id: "j9c1gy0ly7",
    description: "Button that approves every selected proposal",
  },
  rejectSelected: {
    defaultMessage: "Reject selected",
    id: "MPp4zIdRup",
    description: "Button that rejects every selected proposal",
  },
  selected: {
    defaultMessage: "{count, plural, one {# term selected} other {# terms selected}}",
    id: "RigYrNxV6v",
    description: "How many proposals are selected",
  },
  clearSelection: {
    defaultMessage: "Clear selection",
    id: "WPE7uWayFA",
    description: "Button that unselects every proposal",
  },
  selectAll: {
    defaultMessage: "Select all proposals",
    id: "+qaBg9PKdo",
    description: "Accessible label of the checkbox that selects every loaded proposal",
  },
  selectTerm: {
    defaultMessage: "Select {term}",
    id: "JLjTojAXD1",
    description: "Accessible label of the checkbox of one proposal",
  },
  rejectTitle: {
    defaultMessage: "{count, plural, one {Reject this term?} other {Reject # terms?}}",
    id: "gtjMyOpKRD",
    description: "Heading of the popover that rejects proposals",
  },
  rejectDescription: {
    defaultMessage: "The person who proposed it sees your reason in their inbox.",
    id: "yZY3l+iYx0",
    description: "Text under the reject heading",
  },
  rejectReasons: {
    defaultMessage: "Reason",
    id: "CX6Lv12do3",
    description: "Accessible label of the preset reject reasons",
  },
  reasonAlready: {
    defaultMessage: "Already in glossary",
    id: "Qp0mbuwPGa",
    description: "Preset reason for rejecting a term",
  },
  reasonMeaning: {
    defaultMessage: "Wrong meaning",
    id: "2mXnDhZA89",
    description: "Preset reason for rejecting a term",
  },
  reasonStyle: {
    defaultMessage: "Style guide conflict",
    id: "N+BKbQzDX4",
    description: "Preset reason for rejecting a term",
  },
  rejectNote: {
    defaultMessage: "Note",
    id: "dO0mLLcBs1",
    description: "Label of the optional note when rejecting a term",
  },
  rejectNotePlaceholder: {
    defaultMessage: "Optional",
    id: "52Vw09/VhE",
    description: "Placeholder of the optional note when rejecting a term",
  },
  approved: {
    defaultMessage: "{count, plural, one {Term approved} other {# terms approved}}",
    id: "5aGLZ6p0IH",
    description: "Toast after proposals were approved",
  },
  rejected: {
    defaultMessage: "{count, plural, one {Term rejected} other {# terms rejected}}",
    id: "l7rVKLU2ls",
    description: "Toast after proposals were rejected",
  },
  skipped: {
    defaultMessage:
      "{count, plural, one {# term was already reviewed} other {# terms were already reviewed}}",
    id: "k0F6/GUPr2",
    description: "Extra line in the toast when someone else reviewed some of the proposals first",
  },
  reviewFailed: {
    defaultMessage: "Unable to save this decision",
    id: "JHxQjZCXRI",
    description: "Toast when proposals could not be approved or rejected",
  },
  loadFailed: {
    defaultMessage: "Unable to load proposals",
    id: "Z+jhaKvNNQ",
    description: "Error when the proposals could not be loaded",
  },
  emptyTitle: {
    defaultMessage: "No terms to review",
    id: "KfD7xgVXYS",
    description: "Empty state of the proposals tab",
  },
  emptyDescription: {
    defaultMessage: "Terms proposed by contributors and from the Content Editor show here.",
    id: "z9rY+J0TyZ",
    description: "Text of the empty proposals tab",
  },
  loadMore: {
    defaultMessage: "Load more",
    id: "YToMeLyMVY",
    description: "Button that loads more proposals",
  },
});
