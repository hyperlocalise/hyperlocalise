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

export const createDistributionDialogMessages = defineMessages({
  contentStep: {
    defaultMessage: "Step 1 of 2. Choose the files, locales and format apps will download.",
    id: "hypovAYz86",
    description: "Description of step 1 of the new distribution dialog",
  },
  deliveryStep: {
    defaultMessage: "Step 2 of 2. Choose where apps download translations from.",
    id: "QKWE7BwAnC",
    description: "Description of step 2 of the new distribution dialog",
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
    defaultMessage: "Select at least one locale.",
    id: "8LUWDG3fiK",
    description: "Error when a new distribution has no locales",
  },
  searchFiles: {
    defaultMessage: "Search files",
    id: "LLGRXrLry7",
    description: "Label of the search box over the source files of a new distribution",
  },
  searchLocales: {
    defaultMessage: "Search locales",
    id: "b62+f/PYw9",
    description: "Label of the search box over the locales of a new distribution",
  },
  noLocales: {
    defaultMessage: "This project has no locales yet.",
    id: "66fW9cU3rR",
    description: "Shown when a project has no locales to distribute",
  },
  noMatches: {
    defaultMessage: "No matches",
    id: "fD8jcY2sEu",
    description: "Shown when a search in the new distribution dialog finds nothing",
  },
  selectAll: {
    defaultMessage: "Select all",
    id: "e4Oy2Xmb22",
    description: "Checkbox that selects every listed file or locale",
  },
  selectedCount: {
    defaultMessage: "{selected} of {total}",
    id: "mqME3aqIBp",
    description: "How many files or locales are selected",
  },
  duplicateTitle: {
    defaultMessage:
      "{count, plural, one {# file exports as {name}} other {# files export as {name}}}",
    id: "Y7iW7uVvWQ",
    description: "Error when selected files would overwrite each other in a distribution",
  },
  duplicateHelp: {
    defaultMessage: "Deselect one, or rename it in Files and try again.",
    id: "7F4LNIqKNU",
    description: "Tells how to resolve files with the same export name",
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
    defaultMessage: "Could not check the Android resource names",
    id: "mTYjuD7ufN",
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
  continue: {
    defaultMessage: "Continue",
    id: "tPZ6aGj1OG",
    description: "Button that goes to the delivery step of a new distribution",
  },
  back: {
    defaultMessage: "Back",
    id: "7RA/gvITzd",
    description: "Button that goes back to the content step of a new distribution",
  },
  editContent: {
    defaultMessage: "Edit content",
    id: "GoL+QWVD1A",
    description: "Button that goes back to change the files, locales or format",
  },
  deliverFrom: {
    defaultMessage: "Deliver from",
    id: "RtBDLKVQmD",
    description: "Heading over the destinations a new distribution can use",
  },
  hostedDetail: {
    defaultMessage: "We store and serve the files. No setup needed.",
    id: "pIudVATFOe",
    description: "Explains the hosted CDN option",
  },
  connectStorage: {
    defaultMessage: "Connect S3 storage",
    id: "UYtpOO7Xzz",
    description: "Button that adds an S3 bucket while creating a distribution",
  },
  manageStorage: {
    defaultMessage: "Manage in Integrations",
    id: "w2Wh9+DXoo",
    description: "Link that opens the workspace's shared S3 destinations in a new tab",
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
  storageSelected: {
    defaultMessage:
      "{name} is selected. Creating this distribution won't publish any translations.",
    id: "4l6ezbRlsF",
    description: "Notice after connecting an S3 bucket. The name is the saved destination",
  },
  nothingPublished: {
    defaultMessage:
      "Creating this distribution won't publish any translations. You can review the first release next.",
    id: "xAEr2NJIeS",
    description: "Explains that creating a distribution does not publish",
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
  outputFiles: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "26ODytxXSy",
    description: "How many source files a new distribution delivers, part of its output summary",
  },
  outputLocales: {
    defaultMessage: "{count, plural, one {# locale} other {# locales}}",
    id: "mJ6iU/fVzp",
    description: "How many locales a new distribution delivers, part of its output summary",
  },
  outputSummary: {
    defaultMessage:
      "{files} × {locales}: {total, plural, one {# {format} file} other {# {format} files}} and a manifest",
    id: "qXU2rrpqD+",
    description:
      "What a new distribution will generate. The files and locales are counts, the format is JSON, Android XML or iOS strings",
  },
});
