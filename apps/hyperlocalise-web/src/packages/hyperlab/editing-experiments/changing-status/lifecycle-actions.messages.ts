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

export const lifecycleActionsMessages = defineMessages({
  delete: {
    defaultMessage: "Delete",
    id: "UaufkeyA3n",
    description: "Generic delete button",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "xyn8zLrmnV",
    description: "Cancel button in Hyperlab dialogs",
  },
  deleteSuccess: {
    defaultMessage: "Deleted",
    id: "kh+2+qzfr2",
    description: "Toast after a successful Hyperlab delete",
  },
  deleteExperimentTitle: {
    defaultMessage: "Delete {name}?",
    id: "r0oTkSllYN",
    description: "Confirm dialog title for deleting an experiment",
  },
  deleteExperimentBody: {
    defaultMessage:
      "{count, plural, =0 {It has no versions yet.} one {Its version is deleted too.} other {Its # versions are deleted too.}} Flags and audiences stay, for other experiments.",
    id: "BBi4Ro3HHe",
    description: "Confirm dialog body for deleting an experiment",
  },
  deleteExperiment: {
    defaultMessage: "Delete experiment",
    id: "1qmea9tlQm",
    description: "Confirm button to delete an experiment",
  },
  deleteExperimentFailed: {
    defaultMessage: "Couldn't delete {name}",
    id: "ebPSyyHJVi",
    description: "Error in the question that deletes an experiment",
  },
  actionReturnToDraft: {
    defaultMessage: "Return to draft",
    id: "OcbcXrvRBz",
    description: "Button that stops the experiment and makes it a draft",
  },
  actionEnd: {
    defaultMessage: "End experiment",
    id: "RFKrbrx1OS",
    description: "Button that stops a running experiment",
  },
  actionArchive: {
    defaultMessage: "Archive",
    id: "ONGELYZwvq",
    description: "Button",
  },
  actionRestore: {
    defaultMessage: "Restore",
    id: "9HnZgDNXd7",
    description: "Button that makes an archived experiment a draft again",
  },
  activateTitle: {
    defaultMessage: "Turn on this experiment?",
    id: "qPyr2MMZJq",
    description: "Dialog title",
  },
  activateBodyNow: {
    defaultMessage: "Visitors start getting it within a minute, until {end}.",
    id: "e9yAe64Q32",
    description: "Dialog text. end is a date",
  },
  activateBodyLater: {
    defaultMessage: "Visitors get it from {start} until {end}.",
    id: "w/ETFaUD4d",
    description: "Dialog text. start and end are dates",
  },
  returnToDraftTitle: {
    defaultMessage: "Return this experiment to draft?",
    id: "iVmIcpnqqA",
    description: "Dialog title",
  },
  returnToDraftBody: {
    defaultMessage:
      "Visitors stop getting it within a minute. Its flags turn off for them, unless another running experiment uses the same flags. When you turn it on again, each visitor gets the same version as before.",
    id: "DS4KeATebJ",
    description: "Dialog text",
  },
  endTitle: {
    defaultMessage: "End this experiment?",
    id: "GZPzcCjYTi",
    description: "Dialog title",
  },
  endBody: {
    defaultMessage:
      "It ends now. Its flags turn off for every visitor within a minute, so your site shows its default content, unless another running experiment uses the same flags. To keep the version that works, ship it in your site.",
    id: "kGnvUOF4ye",
    description: "Dialog text. Explains what visitors get after the end",
  },
  archiveTitle: {
    defaultMessage: "Archive this experiment?",
    id: "ckRI5r2iKT",
    description: "Dialog title",
  },
  archiveBody: {
    defaultMessage:
      "It moves to the Archived view and can't be changed. You can restore it as a draft.",
    id: "Tg//1+BstX",
    description: "Dialog text",
  },
  restoreTitle: {
    defaultMessage: "Restore this experiment?",
    id: "MHtAuoqIGK",
    description: "Dialog title",
  },
  restoreBody: {
    defaultMessage: "It becomes a draft. Visitors don't get it until you turn it on.",
    id: "zw08nfakl5",
    description: "Dialog text",
  },
  unsavedDiscarded: {
    defaultMessage: "Your unsaved changes on this page will be discarded.",
    id: "NXcpgRIKDD",
    description: "Shown in a dialog when the page has unsaved edits",
  },
  lifecycleFailed: {
    defaultMessage: "Couldn't change the experiment",
    id: "ZthvURBDHk",
    description:
      "Title of the notice in the question that starts, pauses, ends, archives or deletes an experiment",
  },
});
