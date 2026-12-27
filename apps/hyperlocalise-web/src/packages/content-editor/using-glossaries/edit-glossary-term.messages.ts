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

export const editGlossaryTermMessages = defineMessages({
  title: {
    defaultMessage: "Edit {language} term",
    id: "NAF1X1XLQR",
    description:
      "Title of the dialog that changes one glossary term beside the string. {language} is the name of the term's language, such as French",
  },
  editTerm: {
    defaultMessage: "Edit {term}",
    id: "ax6VKATi8t",
    description: "Name of the pencil button beside a glossary term, for screen readers",
  },
  description: {
    defaultMessage: "Your changes apply wherever this glossary is used.",
    id: "BeImuR5Edj",
    description: "Line under the title of the dialog that changes a glossary term",
  },
  save: {
    defaultMessage: "Save",
    id: "PYf5+DV3qC",
    description: "Button that saves a changed glossary term",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the term",
    id: "y7QFl4fwa+",
    description: "Error when saving a glossary term from the editor fails",
  },
  loadFailed: {
    defaultMessage: "Couldn't load the term",
    id: "SG2lVgEITs",
    description: "Error when the dialog that changes a glossary term can't load it",
  },
  termGone: {
    defaultMessage: "This term was deleted",
    id: "g/i0kdOERH",
    description:
      "Shown in the dialog that changes a glossary term when somebody deleted the term in the meantime",
  },
  termLabel: {
    defaultMessage: "Term",
    id: "IHFW4c/b+1",
    description: "Name and placeholder of the field with the text of a glossary term",
  },
  termRequired: {
    defaultMessage: "Enter the term, or delete it",
    id: "aHI4GlZWLp",
    description: "Error under the empty field of a glossary term",
  },
  noteLabel: {
    defaultMessage: "Note",
    id: "G9wbY5mS2I",
    description: "Name of the field with the note of a glossary term",
  },
  notePlaceholder: {
    defaultMessage: "How to use this term. Shown beside the string, but not to vendors",
    id: "XXuqtRb+2q",
    description: "Placeholder of the note on a glossary term",
  },
  deleteTerm: {
    defaultMessage: "Delete term",
    id: "czq6TYJp9+",
    description: "Button that deletes one glossary term, also in the question before it",
  },
  deleteConcept: {
    defaultMessage: "Delete concept",
    id: "fJ4NYq9F7Q",
    description:
      "Button that deletes a glossary concept with all its terms, also in the question before it",
  },
  deleteTitle: {
    defaultMessage: "Delete {name}?",
    id: "ctqE3Wgeim",
    description: "Question before a glossary term is deleted. {name} is the term",
  },
  deleteTermDescription: {
    defaultMessage:
      "The concept's other terms stay, and the string you are working on doesn't change.",
    id: "M8fMe8aowD",
    description: "Text of the question before one glossary term is deleted",
  },
  deleteTermWarning: {
    defaultMessage: "To get it back, restore it from the concept's history.",
    id: "ENsMLZgqKq",
    description: "Warning in the question before one glossary term is deleted",
  },
  deleteConceptDescription: {
    defaultMessage:
      "It is the concept's only {language} term, so the whole concept goes, with its terms in every language.",
    id: "1ITpDd3kJf",
    description:
      "Text of the question before a glossary concept is deleted because its last source term goes. {language} is the glossary's source language",
  },
  deleteTermFailed: {
    defaultMessage: "Couldn't delete the term",
    id: "BsS595gX+2",
    description: "Error when deleting a glossary term from the editor fails",
  },
  deleteConceptFailed: {
    defaultMessage: "Couldn't delete the concept",
    id: "fKQDB6IabR",
    description: "Error when deleting a glossary concept from the editor fails",
  },
});
