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

export const workflowPastSyncPickerMessages = defineMessages({
  open: {
    defaultMessage: "Try with a past sync",
    id: "6eizQfvnLu",
    description:
      "Button on a Source upload trigger's Test tab that lists the project's recent syncs and uploads, to use the files of one as the test data",
  },
  heading: {
    defaultMessage: "Recent syncs and uploads",
    id: "uMB8E/bOzy",
    description: "Heading of the list of a project's recent syncs and uploads on the Test tab",
  },
  help: {
    defaultMessage:
      "Pick one to test with the files that really arrived. Steps still use test data unless you set them to run for real.",
    id: "gd69301znB",
    description: "Help under the heading of the list of recent syncs and uploads",
  },
  needsProject: {
    defaultMessage:
      "Choose a project first, in this step's settings or in the projectId box below.",
    id: "Djc0OdsdFd",
    description:
      "Shown in place of the list of recent syncs and uploads while no project is chosen; projectId is the name of a box on the same tab",
  },
  loading: {
    defaultMessage: "Loading recent syncs and uploads",
    id: "pNgTKumVBw",
    description: "Accessible label of the spinner while a project's recent syncs and uploads load",
  },
  loadFailed: {
    defaultMessage: "Recent syncs and uploads could not be loaded. Try again.",
    id: "Qhd872cKzl",
    description: "Shown when the list of a project's recent syncs and uploads fails to load",
  },
  empty: {
    defaultMessage: "This project has no syncs or uploads yet.",
    id: "iNgS6bAP0w",
    description: "Shown when a project has no recent syncs or uploads to test a workflow with",
  },
  useFailed: {
    defaultMessage: "The files of that sync or upload could not be loaded. Try again.",
    id: "fyHHHvPM87",
    description: "Shown when loading the files of a picked sync or upload fails",
  },
  noFilesLeft: {
    defaultMessage:
      "Loaded, but this trigger's settings leave out every file of that sync or upload.",
    id: "fhSZFyADdN",
    description:
      "Shown after a past sync is loaded as test data and the trigger's file filters match none of its files",
  },
  loaded: {
    defaultMessage:
      "Test data now holds {count, plural, one {# file} other {# files}} from that sync or upload.",
    id: "ncXk89mIsW",
    description: "Shown after the files of a past sync or upload are loaded as test data",
  },
  fileCount: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "ngmz1Uf8zn",
    description: "How many files a past sync or upload brought, in the list of recent ones",
  },
  sourceSync: {
    defaultMessage: "Repository sync",
    id: "kkjNUitg7P",
    description: "Where a past batch of files came from: a sync from a Git repository",
  },
  sourceFilesPage: {
    defaultMessage: "Upload on the Files page",
    id: "PM183GBczc",
    description: "Where a past batch of files came from: someone uploaded them on the Files page",
  },
  sourceUpload: {
    defaultMessage: "Upload",
    id: "n/CydfpHvz",
    description: "Where a past batch of files came from, when nothing more is known",
  },
  useBatch: {
    defaultMessage: "Use {source}, {files}, {when}",
    id: "HlpJ6kuiEh",
    description:
      "Accessible name of a row in the list of recent syncs and uploads; source is where the files came from, files is how many, when is the date and time",
  },
});
