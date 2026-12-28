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

export const contentEditorImportDialogMessages = defineMessages({
  title: {
    defaultMessage: "Import bilingual file",
    id: "VzLClJsLg0",
    description: "Title of the Content Editor bilingual import dialog",
  },
  description: {
    defaultMessage:
      "Updates the {locale} translations of this queue from a file you exported here. Keys are matched, and empty translations are skipped.",
    id: "Xx9Wvvdjm9",
    description:
      "Description of the Content Editor bilingual import dialog. {locale} is the current target locale",
  },
  fileTypes: {
    defaultMessage: "CSV, DOCX, TMX, XLIFF or XLSX",
    id: "uMrQhlHLOT",
    description: "Hint in the drop area of the bilingual import dialog: the file types it takes",
  },
  done: {
    defaultMessage: "Done",
    id: "+JINYR1SI1",
    description: "Button that closes the bilingual import dialog once it lists what was imported",
  },
  import: {
    defaultMessage: "Import",
    id: "jPLbJdtewx",
    description: "Starts the bilingual file import",
  },
  importFailed: {
    defaultMessage: "Couldn't import the bilingual file.",
    id: "B3+L2GKTUb",
    description: "Toast when bilingual import fails",
  },
  noneImported: {
    defaultMessage: "No matching translations were imported.",
    id: "R7DirRTdeG",
    description: "Toast when bilingual import matches no keys",
  },
  importSuccess: {
    defaultMessage:
      "{imported, plural, one {Imported # translation.} other {Imported # translations.}}",
    id: "h7ecP3kpVa",
    description: "Toast after bilingual import. {imported} is the number of saved translations",
  },
  importUnchanged: {
    defaultMessage:
      "{unchanged, plural, one {Left # unchanged row as it was.} other {Left # unchanged rows as they were.}}",
    id: "dqobvAelbr",
    description:
      "Follow-on toast text after bilingual import. {unchanged} is rows whose text matched the current translation, so their status was kept",
  },
  importQaMustFix: {
    defaultMessage:
      "{count, plural, one {Did not save # row that fails a QA check the project requires fixing: {keys}.} other {Did not save # rows that fail a QA check the project requires fixing: {keys}.}}",
    id: "pomIVqCP7U",
    description:
      "Follow-on toast text after bilingual import. {count} is rows not saved because they fail a must-fix QA check, such as the character limit; {keys} lists some of their string keys",
  },
  importProtected: {
    defaultMessage:
      "{count, plural, one {Left # row alone: locked, hidden, already approved or the same as the source.} other {Left # rows alone: locked, hidden, already approved or the same as the source.}}",
    id: "geme+SkIah",
    description:
      "Follow-on toast text after bilingual import. {count} is rows the import protections skipped",
  },
  importSkipped: {
    defaultMessage:
      "{skipped, plural, one {Skipped # unmatched or empty row.} other {Skipped # unmatched or empty rows.}}",
    id: "kzjEnGFmtM",
    description:
      "Follow-on toast text after bilingual import. {skipped} is unmatched or empty rows",
  },
  importTagMismatch: {
    defaultMessage:
      "{count, plural, one {Skipped # row whose inline tags don’t match the source, so the file would show the source text: {keys}.} other {Skipped # rows whose inline tags don’t match the source, so the file would show the source text: {keys}.}}",
    id: "/OerHtrI5Q",
    description:
      "Follow-on toast text after bilingual import. {count} is rows whose formatting tags (such as links or bold) were removed, added or changed by the translator; {keys} lists some of their string keys",
  },
  importTagMismatchMore: {
    defaultMessage: "{count, plural, one {and # more} other {and # more}}",
    id: "HDl4vYsI6l",
    description:
      "Bilingual import toast: appended to the list of string keys with mismatched tags when there are more than shown. {count} is how many are not listed",
  },
});
