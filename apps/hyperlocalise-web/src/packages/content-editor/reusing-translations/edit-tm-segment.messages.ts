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
  editTmSegmentCancel: {
    defaultMessage: "Cancel",
    id: "ltNQ+N6Q+g",
    description: "Cancel button on the edit TM segment dialog",
  },
  editTmSegmentSaved: {
    defaultMessage: "TM segment saved",
    id: "cqINPDvh7d",
    description: "Toast after a TM segment is saved from the content editor",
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
  editTmSegmentTargetLocale: {
    defaultMessage: "Language",
    id: "dNHH1fTCnU",
    description: "Label for the language picker on the edit TM segment dialog",
  },
  deleteTmLocale: {
    defaultMessage: "Delete locale",
    id: "BtlJ9IYjPk",
    description: "Accessible label for deleting one locale from a TM segment",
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
  deleteTmLocaleDeleted: {
    defaultMessage: "Locale removed from the TM",
    id: "ocmWKpLcUN",
    description: "Toast after a TM locale is deleted from the content editor",
  },
  deleteTmLocaleFailed: {
    defaultMessage: "Couldn't delete this locale from the TM",
    id: "dp+pz60G2T",
    description: "Fallback error when deleting a TM locale from the content editor fails",
  },
});
