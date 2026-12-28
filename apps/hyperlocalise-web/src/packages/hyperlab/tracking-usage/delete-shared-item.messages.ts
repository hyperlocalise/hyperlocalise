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

export const deleteSharedItemMessages = defineMessages({
  deleteAudience: {
    defaultMessage: "Delete audience",
    id: "FPeoaonnja",
    description: "Deletes an audience",
  },
  deleteFlag: {
    defaultMessage: "Delete flag",
    id: "Ty4ZKzHEhS",
    description: "Deletes a flag",
  },
  deleteTitle: {
    defaultMessage: "Delete {name}?",
    id: "fIA+AKdhvF",
    description: "Title of the confirmation for deleting a shared item",
  },
  deleteAudienceBody: {
    defaultMessage: "No experiment uses this audience.",
    id: "J2E16Jc/pK",
    description: "Confirmation for deleting an audience",
  },
  deleteFlagBody: {
    defaultMessage: "Apps that still read this flag get their own default.",
    id: "wxwV0LALpL",
    description: "Confirmation for deleting an experiment flag",
  },
  deleteConfigBody: {
    defaultMessage: "Apps no longer receive this JSON value.",
    id: "WSS7Pcz5fq",
    description: "Confirmation for deleting an always-on setting",
  },
  deleteAudienceUsed: {
    defaultMessage:
      "Experiments use this audience. Choose another audience for them before you delete it.",
    id: "LsEaQJc2kw",
    description: "Text beside the delete button of an audience in use",
  },
  deleteFlagUsed: {
    defaultMessage:
      "Experiments use this flag. Remove it from their variants before you delete it.",
    id: "KnCF0lxmbU",
    description: "Text beside the delete button of a flag in use",
  },
  deleteUnusedAudience: {
    defaultMessage: "No experiment uses this audience.",
    id: "iYy7He8QAi",
    description: "Text beside the delete button of an unused audience",
  },
  deleteUnusedFlag: {
    defaultMessage: "No experiment uses this flag.",
    id: "+SShtVvVQE",
    description: "Text beside the delete button of an unused flag",
  },
  deleteConfigHint: {
    defaultMessage: "Apps will no longer receive this JSON value.",
    id: "j4GfJyGLYE",
    description: "Text beside the delete button of an always-on setting",
  },
  deleted: {
    defaultMessage: "{name} was deleted",
    id: "ZziKwHlvPR",
    description: "Confirmation after deleting a shared item",
  },
  deleteFailedTitle: {
    defaultMessage: "Couldn't delete {name}",
    id: "Dfk6/lni+u",
    description: "Error title when deleting a shared item failed",
  },
  deleteFailed: {
    defaultMessage: "Check your connection and try again.",
    id: "MOsGw6b0rW",
    description: "Error when deleting a shared item failed",
  },
  blockedTitle: {
    defaultMessage: "{name} is still in use",
    id: "5it37gyR69",
    description: "Title when a shared item cannot be deleted",
  },
  blockedAudience: {
    defaultMessage:
      "Open each experiment and choose another audience, or none. Without one, everyone can enter the experiment.",
    id: "cneLur3M8w",
    description: "How to free an audience so it can be deleted",
  },
  blockedFlag: {
    defaultMessage:
      "Remove these assignments first. Drafts and archived experiments count, because they can run later.",
    id: "L3JDJm5acZ",
    description: "How to free a flag so it can be deleted",
  },
  reviewAssignments: {
    defaultMessage: "Review assignments",
    id: "SbRrCorkqv",
    description: "Closes the dialog and shows the assignments of a flag",
  },
  close: {
    defaultMessage: "Close",
    id: "eDMw4w5K4e",
    description: "Closes a dialog",
  },
});
