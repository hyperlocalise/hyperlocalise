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

export const alignFilesPageMessages = defineMessages({
  back: {
    defaultMessage: "Back to memory",
    id: "rhC2HaGPJA",
    description: "Link from the align files page back to the translation memory",
  },
  title: {
    defaultMessage: "Align files",
    id: "NuH/1eCjYM",
    description: "Title of the page that makes memory entries from a file and its translation",
  },
  description: {
    defaultMessage:
      "Upload a file and its translation. Their texts are paired, you check the pairs, and the ones you choose become entries of {memory}.",
    id: "xw2oxbdoHR",
    description: "Explains the align files page. {memory} is the name of the translation memory",
  },
  sourceFile: {
    defaultMessage: "Source file",
    id: "FGgdEMZFdP",
    description: "Label for the original file to align",
  },
  targetFile: {
    defaultMessage: "Translated file",
    id: "fb9SCsRdhz",
    description: "Label for the translated file to align",
  },
  sourceLocale: {
    defaultMessage: "Source language",
    id: "FBQJRh2fNJ",
    description: "Label for the language of the source file to align",
  },
  targetLocale: {
    defaultMessage: "Target language",
    id: "9UQYgYouOZ",
    description: "Label for the language of the translated file to align",
  },
  fileHint: {
    defaultMessage:
      "Documents, and localization files with keys, up to {maxMegabytes} MB. Both files need the same kind of format.",
    id: "C6psAZ8P/E",
    description: "Hint under the file areas of the align files page",
  },
  segmentationLabel: {
    defaultMessage: "Pair documents by",
    id: "EtMnzPdXKw",
    description: "Label for choosing how much text one pair holds when documents are aligned",
  },
  segmentationParagraph: {
    defaultMessage: "Paragraph",
    id: "et6WtDPFro",
    description: "Option: one pair holds one paragraph of a document",
  },
  segmentationSentence: {
    defaultMessage: "Sentence",
    id: "Z2TQ0anfih",
    description: "Option: one pair holds one sentence of a document",
  },
  segmentationNote: {
    defaultMessage: "Files with keys, such as JSON or PO, are paired by their keys.",
    id: "SzRSYrOxee",
    description: "Explains that the paragraph or sentence choice is for documents only",
  },
  sameLocale: {
    defaultMessage: "Choose two different languages.",
    id: "TNTtpTxns4",
    description: "Error on the align files page when both files have the same language",
  },
  align: {
    defaultMessage: "Align files",
    id: "onSfTdzUwp",
    description: "Button that pairs the texts of the two files",
  },
  aligning: {
    defaultMessage: "Aligning files",
    id: "gQJgvmiMFw",
    description: "Announced while the two files are being paired",
  },
  alignFailed: {
    defaultMessage: "Couldn't align the files. Try again.",
    id: "IoPd3+dYlG",
    description: "Error when pairing the two files failed",
  },
  startOver: {
    defaultMessage: "Choose other files",
    id: "22bdT+Xg8Y",
    description: "Button that leaves the pairs and goes back to choosing files",
  },
  pairsLabel: {
    defaultMessage: "Pairs from {source} and {target}",
    id: "EkigmHHO7e",
    description: "Accessible name of the table of pairs. {source} and {target} are language names",
  },
  filterLabel: {
    defaultMessage: "Show pairs",
    id: "N0iWMylmN5",
    description: "Accessible name of the filter above the pairs",
  },
  filterAll: {
    defaultMessage: "All pairs ({count, number})",
    id: "LvQvmUF29M",
    description: "Filter option that shows every pair",
  },
  filterCheck: {
    defaultMessage: "To check ({count, number})",
    id: "BhVpmUJ3vO",
    description: "Filter option that shows only pairs that are likely wrong",
  },
  checkNote: {
    defaultMessage:
      "Pairs marked “Check” may not belong together, so they start unselected. Correct or select the ones you want.",
    id: "eIqk1PNxHe",
    description: "Explains the pairs that are marked for a check",
  },
  checkBadge: {
    defaultMessage: "Check",
    id: "gFt4LZ5Nwm",
    description: "Badge on a pair whose texts may not belong together",
  },
  selectAll: {
    defaultMessage: "Select all pairs shown",
    id: "Irz1efU3cN",
    description: "Accessible name of the checkbox that selects every pair the filter shows",
  },
  selectPair: {
    defaultMessage: "Select pair {number, number}",
    id: "5nCluuP3ne",
    description: "Accessible name of the checkbox of one pair",
  },
  sourceText: {
    defaultMessage: "Source text of pair {number, number}",
    id: "WIXyyf/Trf",
    description: "Accessible name of the source text field of one pair",
  },
  targetText: {
    defaultMessage: "Translation of pair {number, number}",
    id: "RQ3933T3m4",
    description: "Accessible name of the translation field of one pair",
  },
  actions: {
    defaultMessage: "Actions",
    id: "vaoLbbxly1",
    description: "Column header over the button that joins two pairs",
  },
  mergeNext: {
    defaultMessage: "Join with the pair below",
    id: "XITvCVCaax",
    description: "Button that joins a pair with the pair under it",
  },
  noneToCheck: {
    defaultMessage: "No pairs left to check.",
    id: "NeuDhP4l+Z",
    description: "Shown when the filter for pairs to check has none",
  },
  shownCount: {
    defaultMessage: "{shown, number} of {total, number} pairs shown",
    id: "2n0IWiI9XL",
    description: "How many pairs the table shows",
  },
  showMore: {
    defaultMessage: "Show more",
    id: "FOhF+13AU8",
    description: "Button that shows more pairs",
  },
  importTitle: {
    defaultMessage: "Import the selected pairs",
    id: "I7Ygl6sHHQ",
    description: "Heading over the import options of the align files page",
  },
  importNote: {
    defaultMessage: "You see a preview first. Nothing is saved until you confirm it.",
    id: "d4PrXBUrbB",
    description: "Explains that the import has a preview",
  },
  import: {
    defaultMessage:
      "{count, plural, =0 {Import entries} one {Import # entry} other {Import # entries}}",
    id: "frc/ppDwV7",
    description: "Button that starts the import of the selected pairs",
  },
  loading: {
    defaultMessage: "Loading translation memory",
    id: "PWPUOeKADN",
    description: "Announced while the translation memory loads",
  },
  loadFailedTitle: {
    defaultMessage: "Couldn't load this memory",
    id: "SguB0T9Flz",
    description: "Error title when the translation memory failed to load",
  },
  loadFailedDescription: {
    defaultMessage: "Check your connection and try again.",
    id: "mjFIz4e+l3",
    description: "Error description when the translation memory failed to load",
  },
  readOnlyTitle: {
    defaultMessage: "You can’t add entries to this memory",
    id: "9HgFTFDUly",
    description: "Title when the person may not edit the translation memory",
  },
  readOnlyDescription: {
    defaultMessage: "Ask a workspace admin for access, or choose another memory.",
    id: "dh4A8r6Cdl",
    description: "Description when the person may not edit the translation memory",
  },
});
