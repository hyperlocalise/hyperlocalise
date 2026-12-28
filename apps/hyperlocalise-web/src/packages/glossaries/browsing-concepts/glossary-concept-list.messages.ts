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

export const glossaryConceptListMessages = defineMessages({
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
  updatedColumn: {
    defaultMessage: "Modified",
    id: "I0L6lwmaqL",
    description: "Concepts table column header for when the concept last changed",
  },
  termWithStatus: {
    defaultMessage: "{term} ({status})",
    id: "uIUia1yJgQ",
    description:
      "A glossary term and how it may be used, such as Log in (Forbidden), in a list of terms",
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
      "{count, plural, one {Couldn't update # term} other {Couldn't update # terms}} in {language}. The concepts are still selected.",
    id: "riDtt71DmG",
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
      "{count, plural, one {Its terms} other {Their terms}} in every language are deleted from {glossaryName} too, and projects that use this glossary stop matching them.",
    id: "mU9SGj4clP",
    description: "Description of the dialog that confirms deleting selected concepts",
  },
  deleteDialogTermCount: {
    defaultMessage: "{count, plural, one {# term is deleted} other {# terms are deleted}}",
    id: "8s22MEBbWc",
    description: "Heading in the delete dialog, above the list of the selected concepts",
  },
  deleteDialogConcept: {
    defaultMessage: "{name} · {count, plural, one {# term} other {# terms}}",
    id: "elGEAjzszP",
    description: "One concept listed in the delete dialog, with the number of its terms",
  },
  deleteDialogWarning: {
    defaultMessage:
      "You can't undo this. Export the glossary first if you might need these terms again.",
    id: "33+7UV7PUd",
    description: "Warning in the dialog that confirms deleting selected concepts",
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
      "{count, plural, one {Couldn't delete # concept. It is still selected.} other {Couldn't delete # concepts. They are still selected.}}",
    id: "PS/c+04pC2",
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
  filterLastModifiedLabel: {
    defaultMessage: "Last modified",
    id: "cQSqlKCiLK",
    description: "Label for the last modified filter",
  },
  lastModified24h: {
    defaultMessage: "Last 24 hours",
    id: "FTQusXXeii",
    description: "Last modified preset for the past 24 hours",
  },
  lastModified7d: {
    defaultMessage: "Last 7 days",
    id: "T+wNPndB+u",
    description: "Last modified preset for the past 7 days",
  },
  lastModified30d: {
    defaultMessage: "Last 30 days",
    id: "zPBtoUzMcl",
    description: "Last modified preset for the past 30 days",
  },
  filterStatusLabel: {
    defaultMessage: "Status",
    id: "bWmtHKaMZX",
    description: "Label for the term status filter",
  },
  filterTypeLabel: {
    defaultMessage: "Type",
    id: "q7SdbOvVNG",
    description: "Label for the term type filter",
  },
  filterGenderLabel: {
    defaultMessage: "Gender",
    id: "Ou1XbnhiV6",
    description: "Label for the term gender filter",
  },
  filterAuthorLabel: {
    defaultMessage: "Author",
    id: "0bOKrrr5rc",
    description: "Label for the concept author filter",
  },
  filterPartOfSpeechLabel: {
    defaultMessage: "Part of speech",
    id: "wobLh+Wm0f",
    description: "Label for the part of speech filter",
  },
  filterLanguageLabel: {
    defaultMessage: "Language",
    id: "5yHjmdoTP6",
    description: "Filter menu field for the language a concept has a term in",
  },
  searchConceptsLabel: {
    defaultMessage: "Search concepts",
    id: "iDUmWNeRZ7",
    description: "Accessible label for the concept search input",
  },
  refreshingConcepts: {
    defaultMessage: "Refreshing concepts…",
    id: "1g8M6J7skz",
    description: "Loading signal shown while the concept list refetches",
  },
  previousPage: {
    defaultMessage: "Previous",
    id: "hwSDOPvp/l",
    description: "Previous page button",
  },
  nextPage: {
    defaultMessage: "Next",
    id: "wDyvFZ3QEZ",
    description: "Next page button",
  },
  searchConceptsPlaceholder: {
    defaultMessage: "Search concepts",
    id: "xv78aoTwI/",
    description: "Placeholder for the concept search input",
  },
  noConcepts: {
    defaultMessage: "No concepts yet.",
    id: "x34JY9BvGw",
    description: "Empty state for a glossary with no native concepts",
  },
  importGlossary: {
    defaultMessage: "Import glossary",
    id: "xhz41Pr74m",
    description: "Button to import a glossary file",
  },
  conceptsTitle: {
    defaultMessage: "Concepts",
    id: "jI9SFqJ4/5",
    description: "Section title for the native glossary concept table",
  },
  loadConceptsFailed: {
    defaultMessage: "Couldn't load concepts",
    id: "3hExeUKz7y",
    description: "Fallback error when glossary concepts fail to load",
  },
  addConcept: {
    defaultMessage: "Add concept",
    id: "C3/uLnFZyi",
    description: "Button to add a glossary concept",
  },
  definitionLabel: {
    defaultMessage: "Definition",
    id: "hz4nxyNP9X",
    description: "Label for the concept definition",
  },
  subjectLabel: {
    defaultMessage: "Subject",
    id: "5Bc+gFzN2N",
    description: "Label for concept subject metadata",
  },
});
