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

export const editTmSegmentMessages = defineMessages({
  editTmSegment: {
    defaultMessage: "Edit TM segment",
    id: "jEjjYeEzuW",
    description: "Button and dialog title for editing a translation memory unit",
  },
  editTmSegmentSave: {
    defaultMessage: "Save",
    id: "33oBuvwkTx",
    description: "Save button on the edit TM segment dialog",
  },
  editTmSegmentDescription: {
    defaultMessage: "Your changes apply wherever this translation memory is used.",
    id: "RNxFk1Zc1a",
    description: "Line under the title of the dialog that edits a translation memory entry",
  },
  editTmSegmentSaveFailed: {
    defaultMessage: "Couldn't save the TM segment",
    id: "agYsALmWri",
    description: "Fallback error when saving a TM segment from the content editor fails",
  },
  editTmSegmentLoadFailed: {
    defaultMessage: "Couldn't load the TM segment",
    id: "2IbtZFOGsC",
    description: "Error when the edit TM segment dialog cannot load locale variants",
  },
  editTmSegmentSourceRequired: {
    defaultMessage: "Source text is required",
    id: "Ctyr+N+gMR",
    description: "Validation error when the TM source locale field is empty",
  },
  editTmSegmentSource: {
    defaultMessage: "Source text",
    id: "oe0rM76Kq5",
    description: "Placeholder of the empty source text on the edit TM segment dialog",
  },
  editTmSegmentTranslation: {
    defaultMessage: "Translation",
    id: "ZB6xYWVgwU",
    description: "Placeholder of the empty translation on the edit TM segment dialog",
  },
  editTmSegmentTargetLocale: {
    defaultMessage: "Language",
    id: "dNHH1fTCnU",
    description: "Label for the language picker on the edit TM segment dialog",
  },
  deleteTmLocaleTitle: {
    defaultMessage: "Delete the {locale} translation from the memory?",
    id: "ca9QWNB7Bn",
    description: "Confirmation title before deleting one locale from a TM segment",
  },
  deleteTmLocaleDescription: {
    defaultMessage:
      "The other languages of this entry stay, and the string you are working on doesn't change.",
    id: "ZXpBkwMwU1",
    description: "Confirmation body before deleting one locale from a TM segment",
  },
  deleteTmLocaleConfirm: {
    defaultMessage: "Delete translation",
    id: "yJkAgKLQtK",
    description: "Confirm button for deleting one locale from a TM segment",
  },
  deleteTmLocaleFailed: {
    defaultMessage: "Couldn't delete this language from the TM",
    id: "mg0i6Z2nT/",
    description: "Fallback error when deleting a TM locale from the content editor fails",
  },
});
