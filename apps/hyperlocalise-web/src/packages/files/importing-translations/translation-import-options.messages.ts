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

export const translationImportOptionsMessages = defineMessages({
  approve: {
    defaultMessage: "Approve",
    id: "MYMH53S4ZI",
    description:
      "Label of the import option that picks which imported rows are approved: changed rows, all rows, or none",
  },
  approveNone: {
    defaultMessage: "None",
    id: "yILyJOAt/9",
    description: "Import option that approves nothing, so changed rows still need review",
  },
  approveNoneHelp: {
    defaultMessage:
      "Rows whose text changed need review in the Content Editor. Unchanged rows keep their status.",
    id: "+ogsuzfpEX",
    description: "Help text under the import approval option when None is picked",
  },
  approveChanged: {
    defaultMessage: "Changed rows",
    id: "O6f69vTmb0",
    description:
      "Import option that approves only rows whose text differs from the current translation",
  },
  approveChangedHelp: {
    defaultMessage:
      "Rows whose text changed are approved. Unchanged rows keep their status and label.",
    id: "STVKwF53nP",
    description: "Help text under the import approval option when Changed rows is picked",
  },
  approveAll: {
    defaultMessage: "All rows",
    id: "8Mm54Id+jP",
    description: "Import option that approves every imported row, including unchanged ones",
  },
  approveAllHelp: {
    defaultMessage:
      "Every row is approved and ready to download, including rows the file did not change.",
    id: "KOCZjZNDW3",
    description: "Help text under the import approval option when All rows is picked",
  },
  approvedText: {
    defaultMessage: "Approved text",
    id: "74G/g+3+95",
    description:
      "Label of the import option that picks what happens to translations that are already approved: keep them or replace them",
  },
  keepApproved: {
    defaultMessage: "Keep it",
    id: "X4teADkIS0",
    description: "Import option: translations that are already approved keep their text",
  },
  keepApprovedHelp: {
    defaultMessage: "Translations that are already approved keep their text.",
    id: "nZHsRqjlfz",
    description: "Help text under the Approved text option when Keep it is picked",
  },
  replaceApproved: {
    defaultMessage: "Replace it",
    id: "sBi2PB470q",
    description: "Import option: the file replaces translations that are already approved",
  },
  replaceApprovedHelp: {
    defaultMessage: "The file replaces translations that are already approved.",
    id: "1KUisfZ3uM",
    description: "Help text under the Approved text option when Replace it is picked",
  },
  sameAsSource: {
    defaultMessage: "Same as source",
    id: "rC6de3Xqze",
    description:
      "Label of the import option that picks what happens to rows whose translation is the same as the source text: skip them or import them",
  },
  skipSame: {
    defaultMessage: "Skip them",
    id: "+lgqH4BFKz",
    description:
      "Import option: rows whose translation is the same as the source text are left out",
  },
  skipSameHelp: {
    defaultMessage: "Rows left untranslated in the file are skipped.",
    id: "pCRt6TCmbx",
    description: "Help text under the Same as source option when Skip them is picked",
  },
  importSame: {
    defaultMessage: "Import them",
    id: "jkNkSQ3U8f",
    description:
      "Import option: rows whose translation is the same as the source text are imported",
  },
  importSameHelp: {
    defaultMessage: "Rows whose translation matches the source text are imported too.",
    id: "H3ToEgEnla",
    description: "Help text under the Same as source option when Import them is picked",
  },
  reviewOnly: {
    defaultMessage:
      "Imported translations wait for review. Only reviewers and managers can approve on import.",
    id: "8nM9HROkrL",
    description:
      "Note shown under the import options to people whose role cannot approve translations",
  },
});
