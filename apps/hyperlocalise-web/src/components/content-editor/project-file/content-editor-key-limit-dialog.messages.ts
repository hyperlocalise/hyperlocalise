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

export const contentEditorKeyLimitDialogMessages = defineMessages({
  title: {
    defaultMessage: "Character limit for {count, plural, one {# string} other {# strings}}",
    id: "Vj9O9NltSY",
    description: "Title of the dialog that sets one character limit on the ticked strings",
  },
  description: {
    defaultMessage:
      "Each string gets this limit, in every language. Leave it empty to remove the limit.",
    id: "KdWBTTsGhb",
    description: "Explains the bulk character limit dialog",
  },
  descriptionWithoutLimit: {
    defaultMessage: "Each string gets this limit, in every language.",
    id: "smywGiIw0Q",
    description: "Explains the bulk character limit dialog when no ticked string has a limit yet",
  },
  label: {
    defaultMessage: "Most characters",
    id: "ll4xX0zOhM",
    description: "Label of the number field: the most characters a translation may have",
  },
  save: {
    defaultMessage: "Set limit",
    id: "21Jd62KE5A",
    description: "Saves the character limit on the ticked strings",
  },
  remove: {
    defaultMessage: "Remove limit",
    id: "jmIq6TgV6U",
    description:
      "Saves the dialog while its field is empty, which removes the character limit from the ticked strings",
  },
  saving: {
    defaultMessage: "Saving the character limit",
    id: "teb/MLBOxo",
    description: "Label beside a count of strings and a bar while the limit is saved on many",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the character limit.",
    id: "AwvCrlmPvj",
    description: "Error when saving one character limit on the ticked strings fails",
  },
  limitRequired: {
    defaultMessage: "Enter how many characters the text may have.",
    id: "zc/Pbrf2TN",
    description: "Error when a length limit is saved without a number",
  },
});
