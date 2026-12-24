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

export const memoryDetailsDialogMessages = defineMessages({
  title: {
    defaultMessage: "Memory details",
    id: "r/0/6neDj6",
    description: "Title of the dialog that edits the name and description of a translation memory",
  },
  description: {
    defaultMessage: "Help your team know what belongs in this memory.",
    id: "MZqN8V0gx2",
    description: "Help text at the top of the dialog that edits a translation memory",
  },
  nameLabel: {
    defaultMessage: "Name",
    id: "EWpnpBKx8g",
    description: "Label of the name field in the translation memory details dialog",
  },
  nameRequired: {
    defaultMessage: "Enter a name.",
    id: "DOjRTxApCC",
    description: "Error under the name of a translation memory when it is empty",
  },
  nameTooLong: {
    defaultMessage: "Use {max, number} characters or fewer.",
    id: "cji+YncRrb",
    description:
      "Error under a field of the translation memory details dialog when its text is too long",
  },
  descriptionLabel: {
    defaultMessage: "Description (optional)",
    id: "eEdGSqVZZd",
    description: "Label of the description field in the translation memory details dialog",
  },
  characterCount: {
    defaultMessage: "{current, number} / {max, number}",
    id: "Ybq8zJL6TN",
    description:
      "How many characters a translation memory description has, and how many it can have",
  },
  sourceLocaleLabel: {
    defaultMessage: "Source locale",
    id: "wNR+edaR+K",
    description: "Label of the source language in the translation memory details dialog",
  },
  sourceLocaleFixed: {
    defaultMessage:
      "The source locale can't change after entries are added. Create a new memory to use another source.",
    id: "Qtv0udfMUi",
    description: "Explains why the source language of a translation memory with entries is locked",
  },
  sourceLocalesFixed: {
    defaultMessage:
      "This memory has more than one source locale. They can't change after entries are added.",
    id: "Jsq9xH9fVv",
    description:
      "Explains why the source languages of a translation memory with entries are locked, when there are several",
  },
  sourceLocaleHint: {
    defaultMessage: "The source locale can't change after entries are added.",
    id: "JIiM+pJW5e",
    description:
      "Explains when the source language of a translation memory without entries becomes fixed",
  },
  targetLocalesHint: {
    defaultMessage: "Languages of existing entries stay in the memory, whatever you choose here.",
    id: "tOtdyq21MM",
    description: "Help text under the target languages of a translation memory",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "CDSaGXN5CL",
    description: "Button that closes the translation memory details dialog without saving",
  },
  save: {
    defaultMessage: "Save changes",
    id: "jqLvPBuklZ",
    description: "Button that saves the name and description of a translation memory",
  },
  saving: {
    defaultMessage: "Saving...",
    id: "kcQNytOJxr",
    description: "Button label while the details of a translation memory are saved",
  },
  saved: {
    defaultMessage: "Memory details saved",
    id: "UZoGuigw90",
    description: "Toast after the name or description of a translation memory is saved",
  },
  saveFailed: {
    defaultMessage: "Unable to save the memory details",
    id: "qCfJHfbVUb",
    description: "Fallback error when saving the name or description of a translation memory fails",
  },
});
