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
"use client";

import { defineMessages } from "react-intl";

export const createDistributionDialogMessages = defineMessages({
  description: {
    defaultMessage: "Choose the files, languages and format that apps download, and where from.",
    id: "5TQ6VI0/gy",
    description: "Read out to screen readers when the dialog for a new CDN distribution opens",
  },
  namePlaceholder: {
    defaultMessage: "Distribution name, such as Mobile app",
    id: "mdBX9sokdz",
    description: "Placeholder of the name of a new CDN distribution",
  },
  searchBranches: {
    defaultMessage: "Search branches",
    id: "6GneVnJQEx",
    description:
      "Placeholder of the search field in the list of branches of a new CDN distribution",
  },
  duplicate: {
    defaultMessage: "{files} export as {name}. Untick one, or rename it in Files.",
    id: "EYxTTxN3Xt",
    description:
      "Error below the source files of a new CDN distribution. files is a list of two or more paths whose exported file would have the same name",
  },
  nothingPublished: {
    defaultMessage: "Nothing is published until you release it.",
    id: "k53YFukdbQ",
    description: "Beside the button that creates a CDN distribution",
  },
  outputSummary: {
    defaultMessage:
      "{total, plural, one {# {format} file and a manifest.} other {# {format} files and a manifest.}} Nothing is published until you release it.",
    id: "XnyZ1nRYjM",
    description:
      "Beside the button that creates a CDN distribution: what it will generate. format is JSON, Android XML or iOS strings",
  },
  nameRequired: {
    defaultMessage: "Enter a name.",
    id: "JVYs5SlSXF",
    description: "Error when a new distribution has no name",
  },
  filesRequired: {
    defaultMessage: "Select at least one source file.",
    id: "XWM/sie16C",
    description: "Error when a new distribution has no source files",
  },
  localesRequired: {
    defaultMessage: "Select at least one language.",
    id: "c1OsOEIh2v",
    description: "Error when a new distribution has no locales",
  },
  resourceNamesTitle: {
    defaultMessage: "Some keys would share one Android resource name",
    id: "Svu84Uwzvu",
    description: "Error when keys would share one Android resource name",
  },
  resourceNameRow: {
    defaultMessage: "{keys} become {name} ({file})",
    id: "ieMdMami9M",
    description: "Keys that map to one Android resource name, and their source file",
  },
  moreCollisions: {
    defaultMessage: "{count, plural, one {# more conflict} other {# more conflicts}}",
    id: "PXOJ+2qDo9",
    description: "How many more key conflicts are not listed",
  },
  resourceNamesHelp: {
    defaultMessage: "Rename the keys, deselect the file, or choose another format.",
    id: "bw84Km2zm+",
    description: "Tells how to resolve keys that share an Android resource name",
  },
  checkFailed: {
    defaultMessage: "Couldn't check the Android resource names",
    id: "ckJP/0JlH/",
    description: "Warning when the Android resource name check could not run",
  },
  retry: {
    defaultMessage: "Try again",
    id: "S/OVJBpTl3",
    description: "Button that tries a failed check or creation again",
  },
  resolveConflict: {
    defaultMessage: "Resolve the conflict to continue",
    id: "AMSruTT/y2",
    description: "Tells why the new distribution dialog cannot continue",
  },
  selectStorageOnly: {
    defaultMessage:
      "Choose a saved destination, or ask a workspace admin to connect another bucket.",
    id: "oLjH7JbbpV",
    description: "Shown to members who can choose an S3 destination but not add one",
  },
  storageVerified: {
    defaultMessage: "Bucket verified",
    id: "sVd6jbwNOW",
    description:
      "Title of the notice after connecting an S3 bucket from the new distribution dialog",
  },
  createFailed: {
    defaultMessage: "Distribution not created",
    id: "s0ohid0421",
    description: "Title of the error when a distribution was not created",
  },
  create: {
    defaultMessage: "Create distribution",
    id: "3B+bqOvOQk",
    description: "Button that creates the distribution",
  },
  discardTitle: {
    defaultMessage: "Discard this distribution?",
    id: "oyoj+xu+A6",
    description: "Title of the dialog that confirms closing an unfinished distribution",
  },
  discardDescription: {
    defaultMessage: "Your choices will be lost.",
    id: "EgYTS69wxa",
    description: "Explains that closing loses the choices made so far",
  },
  keepEditing: {
    defaultMessage: "Keep editing",
    id: "fUpvHT2Scv",
    description: "Button that returns to the unfinished distribution",
  },
  discard: {
    defaultMessage: "Discard",
    id: "p3HQYVOwE6",
    description: "Button that closes the unfinished distribution",
  },
  dialogTitle: {
    defaultMessage: "New distribution",
    id: "JBs+S/BFME",
    description: "Title of the create-distribution dialog",
  },
});
