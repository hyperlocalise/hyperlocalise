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

export const sourceStateMessages = defineMessages({
  notSyncedYet: {
    defaultMessage: "Not synced yet",
    id: "9n5cBlY82Y",
    description: "Status of a sync that never ran",
  },
  startsAtNextPush: {
    defaultMessage: "Starts at the next push",
    id: "Hmc4MNQmjv",
    description: "Under Not synced yet: what starts the sync",
  },
  startsAtNextPublish: {
    defaultMessage: "Starts when an entry is published",
    id: "l/YZBQ8xMh",
    description:
      "Under Not synced yet: what starts the sync; an entry is a piece of content in Contentful",
  },
  startsAtNextRun: {
    defaultMessage: "Starts at the next run",
    id: "KhDpUt96lb",
    description: "Under Not synced yet: the sync's schedule starts it",
  },
  syncing: {
    defaultMessage: "Syncing",
    id: "oYHgot0yPz",
    description: "Status of a sync that is running now",
  },
  synced: {
    defaultMessage: "Synced",
    id: "vkA26dHv2G",
    description: "Status of a sync whose last run went well",
  },
  syncedAt: {
    defaultMessage: "Synced {time}",
    id: "kAaIQOFtut",
    description: "Under a status: when content last came in, such as Synced 5 days ago",
  },
  lastSyncedAt: {
    defaultMessage: "Last synced {time}",
    id: "RhmF5x8tQM",
    description:
      "Under the status of a sync that failed or is off: when it last worked, such as Last synced 2 days ago",
  },
  nothingSyncedYet: {
    defaultMessage: "Nothing synced yet",
    id: "dobruu5bye",
    description: "Under the status of a sync that failed or is off and never worked",
  },
  filesSkipped: {
    defaultMessage: "{count, plural, one {# file skipped} other {# files skipped}}",
    id: "Tm6Dc5hbKe",
    description: "Status of a sync that worked, except for some files that couldn't come in",
  },
  entriesSkipped: {
    defaultMessage: "{count, plural, one {# entry skipped} other {# entries skipped}}",
    id: "BhhupOhjCb",
    description:
      "Status of a sync that worked, except for some Contentful entries that couldn't come in",
  },
  partlySynced: {
    defaultMessage: "Partly synced",
    id: "FfutIqr7v8",
    description: "Status of a sync that brought content in, but couldn't finish all of its work",
  },
  needsALook: {
    defaultMessage: "Needs a look",
    id: "UP+sQeq4zO",
    description: "Status of a workflow with a sync, whose last run asks for a person",
  },
  signInExpired: {
    defaultMessage: "Sign-in expired",
    id: "BOMkc9DQ/w",
    description: "Status of a sync whose account has to be connected again",
  },
  couldNotConnect: {
    defaultMessage: "Couldn't connect",
    id: "g5T+A55YqC",
    description: "Status of a sync that couldn't reach the service it syncs with",
  },
  folderNotFound: {
    defaultMessage: "Folder not found",
    id: "df6W50ecu2",
    description: "Status of a sync whose folder isn't in the repository",
  },
  branchNotFound: {
    defaultMessage: "Branch not found",
    id: "uWd31GkTjU",
    description: "Status of a sync whose branch isn't in the repository",
  },
  repositoryNotFound: {
    defaultMessage: "Repository not found",
    id: "wSYbiSKYqQ",
    description: "Status of a sync whose repository can't be found",
  },
  fileNotFound: {
    defaultMessage: "File not found",
    id: "TpjGGGmxPn",
    description: "Status of a sync that misses a file it needs",
  },
  couldNotSync: {
    defaultMessage: "Couldn't sync",
    id: "HghABmNS9g",
    description: "Status of a sync whose last run failed",
  },
  skipped: {
    defaultMessage: "Skipped",
    id: "UXXjcaPp4S",
    description: "Status of a sync whose last run was skipped or cancelled",
  },
  paused: {
    defaultMessage: "Paused",
    id: "LFgSGbGwF1",
    description: "Status of a sync that is turned off",
  },
});
