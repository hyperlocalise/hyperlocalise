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

export const storyblokPushUiMessages = defineMessages({
  pushButton: {
    id: "wgncY8vQLm",
    defaultMessage: "Push to Storyblok",
    description: "Button that opens the dialog to write approved translations to Storyblok",
  },
  pushQueued: {
    id: "HiZ3zFIgSF",
    defaultMessage: "Storyblok push queued",
    description: "Toast after a Storyblok push automation run is queued",
  },
  pushFailed: {
    id: "k+p3VH2SOQ",
    defaultMessage: "Couldn't start the Storyblok push",
    description: "Toast when queuing a Storyblok push automation run fails",
  },
  selectDocumentsTitle: {
    id: "Vm/01gnOo4",
    defaultMessage: "Push to Storyblok",
    description: "Title of the Content editor dialog for choosing Storyblok stories to push",
  },
  selectDocumentsDescription: {
    id: "9LtFG+rOJD",
    defaultMessage:
      "Choose which imported stories to update. Approved translations are written as field-level translations. Stories are not published.",
    description: "Description of the Storyblok story picker dialog",
  },
  searchDocumentsLabel: {
    id: "jauIrloLXZ",
    defaultMessage: "Search stories",
    description: "Accessible label for the Storyblok story search field",
  },
  loadingDocuments: {
    id: "kvvnfTxT7q",
    defaultMessage: "Loading stories",
    description: "Shown while imported Storyblok stories load",
  },
  loadDocumentsError: {
    id: "8zF1UDCXHK",
    defaultMessage: "Couldn't load stories",
    description: "Error when imported Storyblok stories fail to load",
  },
  noDocuments: {
    id: "WSDHK7T+R3",
    defaultMessage: "No imported stories",
    description: "Empty state when a Storyblok automation has no imported stories",
  },
  noMatchingDocuments: {
    id: "n+MZmNWhL2",
    defaultMessage: "No matching stories",
    description: "Empty state when story search matches nothing",
  },
  pushSelectedDocuments: {
    id: "K9L977Zxv6",
    defaultMessage: "Push {count, plural, one {# story} other {# stories}}",
    description: "Confirm pushing the selected Storyblok stories as field-level translations",
  },
});
