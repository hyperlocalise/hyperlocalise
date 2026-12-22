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

export const glossaryConceptStatusTableMessages = defineMessages({
  conceptsTab: {
    defaultMessage: "Concepts",
    id: "SZY1y/NSoL",
    description: "Glossary detail tab that lists the glossary's concepts",
  },
  activityTab: {
    defaultMessage: "Activity",
    id: "miZH1JzDap",
    description: "Glossary detail tab that opens every change made to the glossary",
  },
  sectionNavLabel: {
    defaultMessage: "Glossary sections",
    id: "J8dxr3mHcs",
    description: "Accessible label for the glossary detail tab list",
  },
  subtitleSourceLocale: {
    defaultMessage: "Source locale: {language}",
    id: "6BH+w2wUbd",
    description: "Glossary detail subtitle part naming the glossary's source language",
  },
  viewOnlyTitle: {
    defaultMessage: "View only.",
    id: "PX9wV1DTOQ",
    description: "Bold start of the banner shown to people who can only read a glossary",
  },
  viewOnlyDescription: {
    defaultMessage: "You can view this glossary. Ask a workspace admin to make changes.",
    id: "FlR+aO8lQ7",
    description: "Banner shown to people who can only read a glossary",
  },
  termsTitle: {
    defaultMessage: "Terms",
    id: "z4zuHgZE5R",
    description: "Heading above the glossary concepts table",
  },
  conceptCount: {
    defaultMessage: "{count, plural, one {# concept} other {# concepts}}",
    id: "JsHryx5ADK",
    description: "Number of concepts in the glossary, next to the Terms heading",
  },
  languagesButton: {
    defaultMessage: "Languages ({shown} of {total})",
    id: "tIZbUIUiIj",
    description: "Button that picks which languages show as table columns",
  },
  languagesMenuLabel: {
    defaultMessage: "Show languages",
    id: "+3bsgIfWXM",
    description: "Heading of the menu that picks which languages show as table columns",
  },
  termStatusLabel: {
    defaultMessage: "Term status",
    id: "aEUgpkP1mg",
    description: "Label before the term status filter chips",
  },
  allStatuses: {
    defaultMessage: "All",
    id: "H+H+q+yswa",
    description: "Term status filter chip that shows every concept",
  },
  statusPreferred: {
    defaultMessage: "Preferred",
    id: "QAbTTwWytT",
    description: "Term status: the term to use in translations",
  },
  statusAdmitted: {
    defaultMessage: "Admitted",
    id: "Xur3wbqBQi",
    description: "Term status: an accepted alternative to the preferred term",
  },
  statusDeprecated: {
    defaultMessage: "Deprecated",
    id: "USYSnPPye/",
    description: "Term status: a term that should no longer be used",
  },
  statusForbidden: {
    defaultMessage: "Forbidden",
    id: "6E93GLufBJ",
    description: "Term status: a term that must not appear in translations",
  },
  clearFilters: {
    defaultMessage: "Clear",
    id: "AQJkTWGY30",
    description: "Link that clears the term status filter, search and other filters",
  },
  selectAllOnPage: {
    defaultMessage: "Select all concepts on this page",
    id: "bn3i6uW18Y",
    description: "Accessible label for the header checkbox of the concepts table",
  },
  selectConcept: {
    defaultMessage: "Select {term}",
    id: "YcQF+9tfvH",
    description: "Accessible label for the checkbox of one concept row",
  },
  sourceTermColumn: {
    defaultMessage: "Source term · {locale}",
    id: "O3i87uooz4",
    description: "Concepts table column header for the source-language term",
  },
  reviewColumn: {
    defaultMessage: "Review",
    id: "vcVWqwoukd",
    description: "Concepts table column header for the concept's review state",
  },
  actionsColumn: {
    defaultMessage: "Actions",
    id: "a2kevV3FGM",
    description:
      "Screen reader name of the concepts table column that holds each row's menu button",
  },
  rowActions: {
    defaultMessage: "Actions for {term}",
    id: "wxSiMjU2/h",
    description: "Accessible label for the menu button on one concept row",
  },
  openConcept: {
    defaultMessage: "Open concept",
    id: "yHtm7p0Uqq",
    description: "Concept row menu item that opens the concept editor",
  },
  deleteConcept: {
    defaultMessage: "Delete concept",
    id: "cplHaLMGOM",
    description: "Concept row menu item that deletes the concept",
  },
  missingTerm: {
    defaultMessage: "Missing",
    id: "WD2GBPAHGg",
    description: "Concepts table cell for a language that has no term yet",
  },
  reviewApproved: {
    defaultMessage: "Approved",
    id: "NvwnwWzNIS",
    description: "Concept review state: approved for use",
  },
  reviewDraft: {
    defaultMessage: "Draft",
    id: "+dQ7pVO8lk",
    description: "Concept review state: proposed and waiting for review",
  },
  reviewRejected: {
    defaultMessage: "Rejected",
    id: "G70h3/qLVZ",
    description: "Concept review state: rejected in review",
  },
  reviewSuperseded: {
    defaultMessage: "Superseded",
    id: "g5ENgQXIep",
    description: "Concept review state: replaced by a newer concept",
  },
  pageRange: {
    defaultMessage: "{from}–{to} of {total} concepts",
    id: "WDMRSzDavR",
    description: "Concepts table footer: which concepts this page shows",
  },
  legendQa: {
    defaultMessage: "Deprecated and forbidden terms are flagged by QA",
    id: "f76OkKqf1/",
    description: "Concepts table footer note on how QA treats deprecated and forbidden terms",
  },
  selectedCount: {
    defaultMessage: "{count} selected",
    id: "iWd2RkacWX",
    description: "Bulk action bar: number of selected concepts",
  },
  clearSelection: {
    defaultMessage: "Clear selection",
    id: "Q7pRyhOMto",
    description: "Bulk action bar button that unselects every concept",
  },
  changeStatus: {
    defaultMessage: "Change status",
    id: "QUi5gUXp2z",
    description: "Bulk action that sets the status of the selected concepts' terms",
  },
  setStatusIn: {
    defaultMessage: "Set term status in {language}",
    id: "xEbhGe4uOZ",
    description: "Heading of the bulk change-status menu for one language",
  },
  deleteSelected: {
    defaultMessage: "Delete",
    id: "XrewBs5cRM",
    description: "Bulk action that deletes the selected concepts",
  },
  statusChanged: {
    defaultMessage: "{count, plural, one {Updated # term} other {Updated # terms}} in {language}",
    id: "Uc/LMkriB1",
    description: "Toast after the bulk status change",
  },
  alternativeTermsKept: {
    defaultMessage:
      "{count, plural, one {# alternative term kept its status} other {# alternative terms kept their statuses}}",
    id: "l2HTW/sDxO",
    description:
      "Toast detail after the bulk status change: only each concept's main term changes, other terms in the language keep their own status",
  },
  noTermsToChange: {
    defaultMessage: "The selected concepts have no {language} terms to change",
    id: "0BK+QIccF8",
    description: "Toast when the bulk status change finds no terms in the chosen language",
  },
  changeStatusFailed: {
    defaultMessage:
      "{count, plural, one {Could not update # term} other {Could not update # terms}} in {language}. The concepts are still selected.",
    id: "gCA3vQfDd+",
    description: "Toast when no term's status could be changed in a bulk change",
  },
  statusPartlyChanged: {
    defaultMessage:
      "Updated {succeeded} of {total} terms in {language}. The rest are still selected.",
    id: "kD6KPqHU2y",
    description: "Toast when some terms' statuses could not be changed in a bulk change",
  },
  statusChangeStopped: {
    defaultMessage:
      "Stopped. Updated {succeeded} of {total} terms in {language}. The rest are still selected.",
    id: "puvsqxtLhb",
    description: "Toast after the person stops a bulk status change part way",
  },
  changingStatus: {
    defaultMessage: "Updating {language} terms",
    id: "a0+x+0EYNL",
    description: "Label beside a count and bar during a bulk status change",
  },
  deleteDialogTitle: {
    defaultMessage: "{count, plural, one {Delete # concept?} other {Delete # concepts?}}",
    id: "Mp1h2F89pL",
    description: "Title of the dialog that confirms deleting selected concepts",
  },
  deleteDialogDescription: {
    defaultMessage:
      "This removes every term in every language for these concepts from {glossaryName}. Projects that use this glossary stop matching them right away.",
    id: "pZu82F9k7V",
    description: "Description of the dialog that confirms deleting selected concepts",
  },
  deleteDialogTermCount: {
    defaultMessage: "{count, plural, one {# term} other {# terms}}",
    id: "0spCOYcsym",
    description: "Number of terms a concept listed in the delete dialog has",
  },
  deleteDialogMore: {
    defaultMessage: "And {count} more: {names}",
    id: "zSFHODD+BV",
    description: "Last line of the delete dialog list naming the concepts not listed above",
  },
  deleteDialogWarning: {
    defaultMessage:
      "This can't be undone. Export the glossary first if you might need these terms again.",
    id: "0QOUEdJ4Vp",
    description: "Warning in the dialog that confirms deleting selected concepts",
  },
  deleteDialogCancel: {
    defaultMessage: "Cancel",
    id: "DZD1BC4r3i",
    description: "Button that closes the delete concepts dialog",
  },
  deleteDialogConfirm: {
    defaultMessage: "{count, plural, one {Delete # concept} other {Delete # concepts}}",
    id: "pXUSFOpTDe",
    description: "Button that deletes the selected concepts",
  },
  conceptsDeleted: {
    defaultMessage: "{count, plural, one {Deleted # concept} other {Deleted # concepts}}",
    id: "V1YUF+/34L",
    description: "Toast after the selected concepts are deleted",
  },
  deleteFailed: {
    defaultMessage:
      "{count, plural, one {Could not delete # concept. It is still selected.} other {Could not delete # concepts. They are still selected.}}",
    id: "7H5KgV/Z5l",
    description: "Toast when none of the selected concepts could be deleted",
  },
  partlyDeleted: {
    defaultMessage: "Deleted {succeeded} of {total} concepts. The rest are still selected.",
    id: "MOsstMinEE",
    description: "Toast when some selected concepts could not be deleted",
  },
  deleteStopped: {
    defaultMessage:
      "Stopped. Deleted {succeeded} of {total} concepts. The rest are still selected.",
    id: "1pcQWEeFKV",
    description: "Toast after the person stops a bulk delete part way",
  },
  deleting: {
    defaultMessage: "Deleting concepts",
    id: "9lTyXR9BAH",
    description: "Label beside a count and bar while the selected concepts are deleted",
  },
});
