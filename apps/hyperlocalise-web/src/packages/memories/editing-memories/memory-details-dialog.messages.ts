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
  descriptionLabel: {
    defaultMessage: "Description",
    id: "eguz+wYJeN",
    description: "Accessible label of the description in the translation memory details dialog",
  },
  descriptionPlaceholder: {
    defaultMessage: "Add a description, such as what belongs in it",
    id: "WXPrHG9xMG",
    description: "Placeholder of the description in the translation memory details dialog",
  },
  characterCount: {
    defaultMessage: "Description: {current, number} / {max, number}",
    id: "JPKG/pRup+",
    description:
      "How many characters a translation memory description has, and how many it can have",
  },
  sourceLocalePlaceholder: {
    defaultMessage: "Choose a language",
    id: "Sk4ErJ57Ys",
    description: "What to do in the source locale of a translation memory while none is chosen",
  },
  targetLocalesLabel: {
    defaultMessage: "Target languages",
    id: "sLssVA7Ehs",
    description: "Label of the target locales in the translation memory details dialog",
  },
  targetLocalesPlaceholder: {
    defaultMessage: "Add target languages",
    id: "BzsxREGqgc",
    description: "What to do in the target locales of a translation memory while none is chosen",
  },
  title: {
    defaultMessage: "Translation memory details",
    id: "0tfbmM8x2a",
    description: "Title of the dialog that edits the name and description of a translation memory",
  },
  description: {
    defaultMessage: "Help your team know what belongs in this TM.",
    id: "NTUfQAEj10",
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
  sourceLocaleLabel: {
    defaultMessage: "Source language",
    id: "JzZpLyoelm",
    description: "Label of the source language in the translation memory details dialog",
  },
  sourceLocaleFixed: {
    defaultMessage:
      "The source language can't change after entries are added. Create a new TM to use another source.",
    id: "9B0aazdFLf",
    description: "Explains why the source language of a translation memory with entries is locked",
  },
  sourceLocalesFixed: {
    defaultMessage:
      "This TM has more than one source language. They can't change after entries are added.",
    id: "uJpygxXhnq",
    description:
      "Explains why the source languages of a translation memory with entries are locked, when there are several",
  },
  sourceLocaleHint: {
    defaultMessage: "The source language can't change after entries are added.",
    id: "UEdzPg1HYx",
    description:
      "Explains when the source language of a translation memory without entries becomes fixed",
  },
  targetLocalesHint: {
    defaultMessage: "Languages of existing entries stay in the TM, whatever you choose here.",
    id: "d/jPQ4Iq7b",
    description: "Help text under the target languages of a translation memory",
  },
  save: {
    defaultMessage: "Save changes",
    id: "jqLvPBuklZ",
    description: "Button that saves the name and description of a translation memory",
  },
  saveFailed: {
    defaultMessage: "Couldn't save the translation memory details",
    id: "A1u9tIWNrk",
    description: "Fallback error when saving the name or description of a translation memory fails",
  },
});
