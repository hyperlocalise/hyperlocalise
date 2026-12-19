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

export const projectTranslationMemoriesMessages = defineMessages({
  title: {
    defaultMessage: "Translation memories",
    id: "RKDATYdIaI",
    description:
      "Heading of the project settings section that lists the project's translation memories",
  },
  description: {
    defaultMessage:
      "Working memories get translations as they're approved. A Master memory gets approved translations only when they're promoted, so unreviewed work never reaches it.",
    id: "8bx1hHHA+x",
    description: "Description of the project translation memories settings section",
  },
  loadError: {
    defaultMessage: "Could not load this project's translation memories.",
    id: "PXqNC9JMyl",
    description: "Error when the project's translation memories fail to load",
  },
  empty: {
    defaultMessage: "No translation memories are attached to this project.",
    id: "60fB3kVcpM",
    description: "Empty state of the project translation memories section",
  },
  external: {
    defaultMessage: "Connected TMS",
    id: "2sUUPDdrhf",
    description: "Badge on a translation memory that lives in a connected TMS",
  },
  noWorkingWarning: {
    defaultMessage:
      "No memory is set to Working, so approvals reach a memory only when they're promoted to the Master.",
    id: "k5cnRIxdL5",
    description: "Warning when a project has a Master translation memory but no Working one",
  },
  pendingCount: {
    defaultMessage:
      "{count, plural, =0 {Up to date} one {# approved translation waiting} other {# approved translations waiting}}",
    id: "JkXqCx4heR",
    description: "How many approved translations a Master translation memory does not hold yet",
  },
  promoteNow: {
    defaultMessage: "Promote now",
    id: "EJ5+ezpXY0",
    description: "Button that promotes approved translations into a Master translation memory",
  },
  promoteTitle: {
    defaultMessage: "Promote to {memoryName}?",
    id: "gFCI2rUKug",
    description: "Title of the dialog confirming promotion into a Master translation memory",
  },
  promoteDescription: {
    defaultMessage:
      "{count, plural, one {# approved translation} other {# approved translations}} from this project will be written into {memoryName}. Entries with the same source and context are replaced.",
    id: "7nxCcuRSBf",
    description:
      "What promoting approved translations into a Master translation memory will change",
  },
  promoteSharedWarning: {
    defaultMessage:
      "{count, plural, one {# other project uses} other {# other projects use}} this memory, so they will see these translations too.",
    id: "+QykUze2QR",
    description:
      "Warning in the promote dialog when the Master translation memory is shared with other projects",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "v/aGk/k69a",
    description: "Cancel button of the promote dialog",
  },
  promoted: {
    defaultMessage: "{count, plural, one {Promoted # entry} other {Promoted # entries}}",
    id: "NCjbr+SMLY",
    description: "Toast after promoting approved translations into a Master translation memory",
  },
  promoteFailed: {
    defaultMessage: "Could not promote the approved translations.",
    id: "weEWpfAqCU",
    description: "Error when promoting approved translations fails",
  },
  roleUpdated: {
    defaultMessage: "Memory role updated",
    id: "DRlgqFe9LP",
    description: "Toast after changing how a project uses a translation memory",
  },
  roleUpdateFailed: {
    defaultMessage: "Could not update the memory role.",
    id: "zoXEbj+mib",
    description: "Error when changing how a project uses a translation memory fails",
  },
  sharedProjectsError: {
    defaultMessage: "Could not check which other projects use this memory.",
    id: "SFhhFl1X3Z",
    description: "Error in the promote confirmation when the memory's projects fail to load",
  },
  retry: {
    defaultMessage: "Try again",
    id: "xVOVTpcrVY",
    description: "Button that loads the memory's projects again",
  },
});
