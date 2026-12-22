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

export const distributionSettingsDialogMessages = defineMessages({
  openSettings: {
    defaultMessage: "Settings",
    id: "f5XezU+KVg",
    description: "Button that opens a CDN distribution's settings",
  },
  openSettingsLabel: {
    defaultMessage: "Settings of {name}",
    id: "CZjIw941Uf",
    description: "Accessible name of the button that opens a CDN distribution's settings",
  },
  title: {
    defaultMessage: "Distribution settings",
    id: "d5UVTZmf7Y",
    description: "Title of the CDN distribution settings dialog",
  },
  description: {
    defaultMessage:
      "Saved changes go live at the next release. Until then, apps keep getting the published version.",
    id: "4Du6BR3WfX",
    description: "Description of the CDN distribution settings dialog",
  },
  readOnlyDescription: {
    defaultMessage: "Settings of this distribution and the version apps get now.",
    id: "tD3iReQZF0",
    description: "Description of the CDN distribution settings dialog for members who can't edit",
  },
  revokedTitle: {
    defaultMessage: "This distribution is revoked",
    id: "mYWOSgqvr9",
    description: "Notice title when a revoked CDN distribution's settings are shown",
  },
  revokedDescription: {
    defaultMessage:
      "Its settings can't be changed. To deliver these files again, create a new distribution.",
    id: "JzBVhllQid",
    description: "Notice explaining that a revoked CDN distribution is read-only",
  },
  unreleasedTitle: {
    defaultMessage: "Saved changes not released yet",
    id: "3CbRAI1rfZ",
    description: "Notice title when a CDN distribution has saved settings that are not live",
  },
  unreleasedDescription: {
    defaultMessage:
      "Changed since the last release: {changes}. Release the distribution to deliver them.",
    id: "IWKYls+qGN",
    description:
      "Notice listing which saved CDN distribution settings are not live yet. {changes} is a list such as 'format and locales'",
  },
  changeFormat: {
    defaultMessage: "format",
    id: "MMnrmy55ox",
    description: "Lowercase name of the format setting, used inside a list of changed settings",
  },
  changeLocales: {
    defaultMessage: "locales",
    id: "R+fORZjBSW",
    description: "Lowercase name of the locales setting, used inside a list of changed settings",
  },
  changeFiles: {
    defaultMessage: "files",
    id: "wpjRNYABZW",
    description: "Lowercase name of the files setting, used inside a list of changed settings",
  },
  changeLanguageMapping: {
    defaultMessage: "language mapping",
    id: "2eXV2MY4wL",
    description:
      "Lowercase name of the language mapping setting, used inside a list of changed settings",
  },
  unreleasedBadge: {
    defaultMessage: "Unreleased changes",
    id: "Jg9WfMa0ny",
    description: "Badge on a CDN distribution whose saved settings are not live yet",
  },
  publishedTitle: {
    defaultMessage: "Published version",
    id: "hrCSPb610S",
    description: "Heading of the section that shows what apps get now",
  },
  publishedReleasedAt: {
    defaultMessage: "Released {date}",
    id: "XwV0ay9ejI",
    description: "When the published version of a CDN distribution was released",
  },
  publishedFormat: {
    defaultMessage: "Format",
    id: "7x9dX62TPr",
    description: "Label of the published version's format",
  },
  publishedLocales: {
    defaultMessage: "Locales",
    id: "RX3H0HXsdf",
    description: "Label of the published version's locales",
  },
  publishedFiles: {
    defaultMessage: "Files",
    id: "Jq1MpqAJvA",
    description: "Label of the published version's files",
  },
  copyManifestUrl: {
    defaultMessage: "Copy manifest URL",
    id: "mk7OOhgYje",
    description: "Button that copies the published manifest URL",
  },
  notPublished: {
    defaultMessage: "Not released yet. Apps get nothing until the first release.",
    id: "CWzKLr/GBP",
    description: "Shown in the settings dialog when a CDN distribution has never been released",
  },
  branchLockedHint: {
    defaultMessage:
      "The branch can't be changed. To deliver another branch, create a new distribution on it.",
    id: "kPtPa8IGb1",
    description: "Explains why a CDN distribution's branch is locked and how to pick another",
  },
  formatChangeWarning: {
    defaultMessage:
      "Apps read {published} now. After the next release they get {next}, so update their SDK settings first.",
    id: "LwcQ00b1z+",
    description:
      "Warning when the chosen format differs from the published one. {published} and {next} are format names",
  },
  missingFile: {
    defaultMessage: "No longer on this branch",
    id: "5WIe3zC+gZ",
    description: "Label on a selected file that was deleted from the distribution's branch",
  },
  removedFiles: {
    defaultMessage: "Removed: {files}. Apps stop getting these files after the next release.",
    id: "qnQMB3sSGH",
    description: "Warning listing files removed from a CDN distribution",
  },
  removedLocales: {
    defaultMessage:
      "Removed: {locales}. Apps stop getting updates for these locales after the next release.",
    id: "NwOuQNCD2B",
    description: "Warning listing locales removed from a CDN distribution",
  },
  destinationLockedHint: {
    defaultMessage:
      "Apps already read this distribution from here. Moving it to another destination needs a migration, so it isn't changed in settings.",
    id: "19XU0avI+3",
    description: "Explains why a live CDN distribution's destination can't be changed in settings",
  },
  save: {
    defaultMessage: "Save changes",
    id: "tzmFIzJeYZ",
    description: "Button that saves CDN distribution settings",
  },
  close: {
    defaultMessage: "Close",
    id: "7mgQESTpFm",
    description: "Button that closes the read-only CDN distribution settings dialog",
  },
  saveFailedTitle: {
    defaultMessage: "Changes not saved",
    id: "6fy2weyoCK",
    description: "Title of the error shown when saving CDN distribution settings fails",
  },
  savedToast: {
    defaultMessage: "Settings saved.",
    id: "bea6CiGvH/",
    description: "Toast after saving the settings of a CDN distribution that is not live",
  },
  savedPendingToast: {
    defaultMessage: "Settings saved. Release to deliver them.",
    id: "wlKK7JvJgE",
    description: "Toast after saving the settings of a live CDN distribution",
  },
  discardTitle: {
    defaultMessage: "Discard unsaved changes?",
    id: "uFJ3nRm5FJ",
    description: "Title of the confirmation shown when closing settings with unsaved changes",
  },
  discardDescription: {
    defaultMessage: "Your changes to this distribution's settings will be lost.",
    id: "LxVBOj7DyZ",
    description: "Description of the confirmation shown when closing settings with unsaved changes",
  },
  keepEditing: {
    defaultMessage: "Keep editing",
    id: "67m/fyuk/b",
    description: "Button that returns to the settings dialog instead of discarding changes",
  },
  discard: {
    defaultMessage: "Discard",
    id: "XMEHDoOlUm",
    description: "Button that discards unsaved CDN distribution settings",
  },
});
