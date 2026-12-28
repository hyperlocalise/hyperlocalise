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

export const glossaryConceptEditorMessages = defineMessages({
  termActionsColumn: {
    defaultMessage: "Actions",
    id: "iJugkYnd2S",
    description: "Screen reader name of the terms table column that holds each term's buttons",
  },
  partOfSpeechLabel: {
    defaultMessage: "Part of speech",
    id: "r1aEK84u1V",
    description: "Label for the part of speech field on a glossary term form",
  },
  descriptionLabel: {
    defaultMessage: "Description",
    id: "zXcAMcp/DE",
    description: "Label for the description field on a glossary term form",
  },
  addTerm: {
    defaultMessage: "Add term",
    id: "inRpXeF/YP",
    description: "Button to add a new glossary term",
  },
  searchTermLanguage: {
    defaultMessage: "Search languages…",
    id: "hxwhfTpK2W",
    description: "Name and placeholder of the search in the list of languages for a new term",
  },
  noTermLanguage: {
    defaultMessage: "No language of this glossary matches.",
    id: "SbJg33e5k2",
    description: "Shown when the search in the list of languages for a new term finds nothing",
  },
  cancelTermLanguage: {
    defaultMessage: "Cancel",
    id: "cTa4cuCthf",
    description: "Button that closes the list of languages for a new term",
  },
  chooseTermLanguage: {
    defaultMessage: "Choose a language",
    id: "ihy++kxglc",
    description: "Title for the locale picker used when adding a concept term",
  },
  chooseTermLanguageDescription: {
    defaultMessage: "Choose the language for the new term.",
    id: "75hJUfKEfF",
    description: "Description for the locale picker used when adding a concept term",
  },
  cancelEdit: {
    defaultMessage: "Cancel edit",
    id: "eV8dpp9Cb+",
    description: "Button to cancel editing a glossary term",
  },
  addTermPageTitle: {
    defaultMessage: "Add term",
    id: "tR+cJJ4wc9",
    description: "Page heading when creating a glossary concept",
  },
  editTermPageTitle: {
    defaultMessage: "Edit term",
    id: "lbZP0S5tVx",
    description: "Page heading when editing a glossary concept",
  },
  cancelTermAction: {
    defaultMessage: "Cancel",
    id: "msTuG6Yraq",
    description: "Cancel action on a glossary concept form",
  },
  saveTerm: {
    defaultMessage: "Save term",
    id: "1rtruNzW5C",
    description: "Save action when creating a glossary concept",
  },
  saveChanges: {
    defaultMessage: "Save changes",
    id: "psv0Q+hDMw",
    description: "Save action when editing a glossary concept",
  },
  deleteTerm: {
    defaultMessage: "Delete",
    id: "ntLrh30Crw",
    description: "Button to delete a glossary term",
  },
  saveConceptFailed: {
    defaultMessage: "Couldn't save the concept",
    id: "gn15IgaNYH",
    description: "Fallback error when a glossary concept save fails",
  },
  deleteConceptFailed: {
    defaultMessage: "Couldn't delete the concept",
    id: "Ha+dMA4XZa",
    description: "Fallback error when a glossary concept deletion fails",
  },
  addConcept: {
    defaultMessage: "Add concept",
    id: "C3/uLnFZyi",
    description: "Button to add a glossary concept",
  },
  termReviewTitle: {
    defaultMessage: "Term review",
    id: "NgUUkBOObr",
    description: "Heading for the selected glossary term review panel",
  },
  usageLabel: {
    defaultMessage: "Usage",
    id: "wSuzhKYDWn",
    description: "Label for term usage in the glossary review panel",
  },
  keepAsDraft: {
    defaultMessage: "Keep as draft",
    id: "hzZ8PuBWZ1",
    description: "Keep the selected glossary term in draft status",
  },
  approveTerm: {
    defaultMessage: "Approve term",
    id: "TVY6667CK3",
    description: "Approve the selected glossary term",
  },
  filterLanguages: {
    defaultMessage: "Filter languages...",
    id: "52PUHNXgoK",
    description: "Filter input for concept editor language groups",
  },
  primaryTermLabel: {
    defaultMessage: "Primary term",
    id: "YDRK9UoH9i",
    description: "Label for the concept primary term",
  },
  subjectLabel: {
    defaultMessage: "Subject",
    id: "5Bc+gFzN2N",
    description: "Label for concept subject metadata",
  },
  definitionLabel: {
    defaultMessage: "Definition",
    id: "hz4nxyNP9X",
    description: "Label for the concept definition",
  },
  translatableLabel: {
    defaultMessage: "Translatable",
    id: "BERSauR8KR",
    description: "Label for the concept translatable toggle",
  },
  noteLabel: {
    defaultMessage: "Note",
    id: "PO+O1tp1vE",
    description: "Label for concept notes",
  },
  pictureLabel: {
    defaultMessage: "Picture",
    id: "T1IS90teSd",
    description: "Label for the picture of a glossary concept",
  },
  dropPicture: {
    defaultMessage: "Drop a picture here",
    id: "wdNG3zQpJA",
    description: "Title of the area where people add a picture to a glossary concept",
  },
  pictureHint: {
    defaultMessage: "PNG, JPEG or WebP, up to {limit}. Translators see it beside the string.",
    id: "YAO+VJY4NH",
    description:
      "Below the area where people add a picture to a glossary concept. Limit is a size, such as 5 MB",
  },
  addingPicture: {
    defaultMessage: "Adding…",
    id: "r13WQaoUpt",
    description: "Shown while the picture of a glossary concept uploads",
  },
  replacePicture: {
    defaultMessage: "Replace",
    id: "OBmqEumGeF",
    description: "Button that picks another picture for a glossary concept",
  },
  removePicture: {
    defaultMessage: "Remove",
    id: "YnzEnaQNpj",
    description: "Button that takes the picture off a glossary concept",
  },
  pictureNotLoaded: {
    defaultMessage: "This picture can't be shown.",
    id: "qtSWcUvTcY",
    description: "In place of the picture of a glossary concept that could not be loaded",
  },
  addPictureFailed: {
    defaultMessage: "Couldn't add the picture. Try again.",
    id: "ireJQssblJ",
    description: "Error when the upload of a picture for a glossary concept failed",
  },
  urlLabel: {
    defaultMessage: "URL",
    id: "26SC3nQ3ca",
    description: "Label for concept reference URL",
  },
  termLabel: {
    defaultMessage: "Term",
    id: "4rrJOrJKWB",
    description: "Label for a locale-specific term",
  },
  genderLabel: {
    defaultMessage: "Gender",
    id: "YXXKbKuK0y",
    description: "Label for term gender metadata",
  },
  typeLabel: {
    defaultMessage: "Type",
    id: "ZeIi5DDF02",
    description: "Label for term type metadata",
  },
  statusLabel: {
    defaultMessage: "Status",
    id: "wMxGDB1lvE",
    description: "Label for term status metadata",
  },
  deleteConcept: {
    defaultMessage: "Delete concept",
    id: "YhT90BZluB",
    description: "Destructive action to delete a glossary concept",
  },
  confirmDeleteConceptTitle: {
    defaultMessage: "Delete {name}?",
    id: "o3S1fklkZy",
    description: "Title of the dialog shown before a glossary concept is deleted",
  },
  confirmDeleteConceptDescription: {
    defaultMessage:
      "Its terms in every language are deleted too, and projects that use this glossary stop matching them.",
    id: "BOXZxAkH4V",
    description: "Text of the dialog shown before a glossary concept is deleted",
  },
  expandTerm: {
    defaultMessage: "Expand term details",
    id: "k15HfZEC8T",
    description: "Accessible label for expanding a glossary term row",
  },
  collapseTerm: {
    defaultMessage: "Collapse term details",
    id: "Hw68LI4OZD",
    description: "Accessible label for collapsing a glossary term row",
  },
  termDescriptionPlaceholder: {
    defaultMessage: "Definition, context, or example sentence",
    id: "ykDxLMM1xO",
    description: "Placeholder for term-level glossary description",
  },
  termUrlPlaceholder: {
    defaultMessage: "https://example.com",
    id: "QmSbWirtRR",
    description: "Placeholder for a term reference URL",
  },
  termNotePlaceholder: {
    defaultMessage: "How to use this term. Shown beside the string, but not to vendors",
    id: "LzahwfdDVf",
    description:
      "Placeholder of the note on a glossary term. Translators see the note in the Content Editor; vendors, who can't open the glossary, don't",
  },
  pronunciationLabel: {
    defaultMessage: "Pronunciation",
    id: "0PdGbrcVsw",
    description: "Label for the field that spells out how speech should say a glossary term",
  },
  termPronunciationPlaceholder: {
    defaultMessage: "How voice-overs say it, e.g. hyper-LOW-ka-lize",
    id: "cXM/74jMXc",
    description:
      "Placeholder for a glossary term's pronunciation, used by text-to-speech and dubbing",
  },
  openTermUrl: {
    defaultMessage: "Open term URL",
    id: "/2Rg3XAZX2",
    description: "Accessible label for opening a term reference URL",
  },
  sourceBadge: {
    defaultMessage: "SOURCE",
    id: "GwJAxTSF4k",
    description: "Badge identifying the glossary source locale",
  },
  conceptDeleted: {
    defaultMessage: "Concept deleted",
    id: "Iv8yvtAAwu",
    description: "Toast after a concept is deleted",
  },
  conceptHistory: {
    defaultMessage: "History",
    id: "ufywqQTZ5p",
    description: "Button that opens every change made to a concept",
  },
  conceptSentForReview: {
    defaultMessage: "Term sent for review",
    id: "Auf8VmTRdo",
    description: "Toast after a contributor added a concept that a glossary manager must approve",
  },
  previousTerms: {
    defaultMessage: "Previous terms",
    id: "4O7jD7s3+q",
    description: "Button that goes to the previous page of terms in a glossary concept",
  },
  nextTerms: {
    defaultMessage: "Next terms",
    id: "t/SmxnfZtw",
    description: "Button that goes to the next page of terms in a glossary concept",
  },
  termsShownOfTotal: {
    defaultMessage: "{shown, number} of {total, number}",
    id: "hf4rT0HAvd",
    description: "How many of the terms of a glossary concept are on this page",
  },
  termRemovedOnSave: {
    defaultMessage: "Deleted when you save",
    id: "ia42ZUHBGs",
    description:
      "Shown beside a term that was marked for deletion and goes when the concept is saved",
  },
  undoRemoveTerm: {
    defaultMessage: "Undo deleting {term}",
    id: "m5c1VuWYvz",
    description:
      "Name for screen readers of the Undo button beside a term that goes when the concept is saved",
  },
  viewOnly: {
    defaultMessage: "Ask an admin or localization manager to change this glossary.",
    id: "9Pfv0b6Afx",
    description:
      "Follows 'View only.' under the title of a glossary concept, for people who can't change it",
  },
});
