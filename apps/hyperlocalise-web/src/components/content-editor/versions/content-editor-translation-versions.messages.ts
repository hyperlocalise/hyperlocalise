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

export const contentEditorTranslationVersionsMessages = defineMessages({
  showChanges: {
    defaultMessage: "Show changes",
    id: "0sbWECmHfr",
    description:
      "Button and string menu item that shows what was changed in a translation compared with its earlier text",
  },
  hideChanges: {
    defaultMessage: "Hide changes",
    id: "5nxRe7T2Gv",
    description:
      "Button and string menu item that hides what was changed in a translation compared with its earlier text",
  },
  changesLabel: {
    defaultMessage: "Changes in this translation",
    id: "JhlNmjdrn1",
    description:
      "Screen reader name of the box under a translation that marks what was changed in it",
  },
  baselineLabel: {
    defaultMessage: "Which changes to show",
    id: "40NRQyGBZk",
    description:
      "Screen reader name of the menu that picks which earlier text a translation is compared with",
  },
  baselineBeforeEdits: {
    defaultMessage: "Changes in last edits",
    id: "fShyjCt/gM",
    description:
      "Heading and option: marks what changed since the text as it was before the last person started to edit it",
  },
  baselineApproved: {
    defaultMessage: "Changes since approval",
    id: "TKLhUYbhNG",
    description: "Heading and option: marks what changed since the text that was last approved",
  },
  baselineMachine: {
    defaultMessage: "Changes since machine translation",
    id: "v/OC6pe1ja",
    description:
      "Heading and option: marks what changed since the text that AI or machine translation last wrote",
  },
  comparedWith: {
    defaultMessage: "Compared with the text from {name}, {time}",
    id: "AuXp3DTDTS",
    description:
      "Says which earlier text the marked changes are compared with; name is who wrote it, or a service, and time is how long ago, such as '2 hours ago'",
  },
  noEarlierText: {
    defaultMessage: "There is no earlier text to compare with.",
    id: "e6a3CU+z3n",
    description: "Shown in place of the marked changes when a translation has only one version",
  },
  noApprovedText: {
    defaultMessage: "This translation has not been approved yet.",
    id: "GVfWcKSFWF",
    description:
      "Shown in place of the marked changes when a translation is compared with its approved text but has none",
  },
  noMachineText: {
    defaultMessage: "No machine translation was saved for this string.",
    id: "zQ2AWOFqNS",
    description:
      "Shown in place of the marked changes when a translation is compared with its machine translation but has none",
  },
  noChanges: {
    defaultMessage: "Nothing has changed since then.",
    id: "Hu6aN2O3La",
    description: "Shown in place of the marked changes when the earlier text is the same",
  },
  loadingChanges: {
    defaultMessage: "Loading changes…",
    id: "++2wSXEgaR",
    description: "Shown while the earlier versions of a translation load",
  },
  changesLoadError: {
    defaultMessage: "Changes could not be loaded.",
    id: "Nwthoo6s0p",
    description: "Shown when the earlier versions of a translation fail to load",
  },
  retry: {
    defaultMessage: "Try again",
    id: "G4KAXc/woy",
    description: "Button that loads the earlier versions of a translation again",
  },
  alternatives: {
    defaultMessage: "Alternatives",
    id: "PdrUOa4VJ6",
    description:
      "Heading of the list of other translations of a string that people keep to compare before they pick one",
  },
  alternativesLoadError: {
    defaultMessage: "Alternatives could not be loaded.",
    id: "ZvcvVDsD9u",
    description: "Shown when the other translations kept for a string fail to load",
  },
  keepAlternative: {
    defaultMessage: "Keep as alternative",
    id: "ISayy+GDGD",
    description:
      "String menu item that keeps the current translation in the string's list of alternatives, so that another one can be tried",
  },
  keepCurrent: {
    defaultMessage: "Keep current text",
    id: "5161Yy3aD0",
    description:
      "Button above the list of alternatives that adds the text in the editor to that list",
  },
  inUse: {
    defaultMessage: "In use",
    id: "pTIlL+o7hz",
    description: "Badge on the alternative that is the same as the text in the editor",
  },
  useAlternative: {
    defaultMessage: "Use",
    id: "/3Gy5EdoFh",
    description: "Button that puts an alternative translation in the editor",
  },
  useAlternativeLabel: {
    defaultMessage: "Use alternative {position, number}",
    id: "x+KE9+yUVE",
    description:
      "Screen reader name of the Use button of one alternative translation; position is its place in the list",
  },
  deleteAlternativeLabel: {
    defaultMessage: "Delete alternative {position, number}",
    id: "GHq/StkgY4",
    description:
      "Name of the delete button of one alternative translation; position is its place in the list",
  },
  kept: {
    defaultMessage: "Kept as alternative",
    id: "1eNN2lPQSB",
    description: "Toast after the current translation was added to the string's alternatives",
  },
  deleted: {
    defaultMessage: "Alternative deleted",
    id: "EKhl420eoa",
    description: "Toast after an alternative translation was deleted, next to an Undo button",
  },
  tooMany: {
    defaultMessage: "This string has the most alternatives it can hold. Delete one first.",
    id: "LromdTnAG6",
    description: "Error toast when a string's list of alternative translations is full",
  },
  locked: {
    defaultMessage: "This string is locked, so its alternatives can't be changed.",
    id: "bLFOLljonZ",
    description: "Error toast when someone locked the string before an alternative was added",
  },
  keepFailed: {
    defaultMessage: "The text could not be kept as an alternative. Try again.",
    id: "fTYR5JiXyA",
    description: "Error toast when adding an alternative translation fails",
  },
  deleteFailed: {
    defaultMessage: "The alternative could not be deleted. Try again.",
    id: "3qW5JIgRFu",
    description: "Error toast when deleting an alternative translation fails",
  },
});
