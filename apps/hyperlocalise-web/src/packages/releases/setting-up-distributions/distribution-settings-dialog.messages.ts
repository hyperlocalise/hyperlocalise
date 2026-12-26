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

export const distributionSettingsDialogMessages = defineMessages({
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
    defaultMessage: "languages",
    id: "pCXfLyzl++",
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
  publishedTitle: {
    defaultMessage: "Published version",
    id: "hrCSPb610S",
    description: "Heading of the section that shows what apps get now",
  },
  publishedReleased: {
    defaultMessage: "Released",
    id: "a+P46vF6U5",
    description: "Label of the time when the version that apps get now was released",
  },
  publishedFormat: {
    defaultMessage: "Format",
    id: "7x9dX62TPr",
    description: "Label of the published version's format",
  },
  publishedLocales: {
    defaultMessage: "Languages",
    id: "C5TsmTIBrp",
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
  missingFiles: {
    defaultMessage:
      "{count, plural, one {# file is} other {# files are}} no longer on this branch.",
    id: "HfvoT4LZCP",
    description:
      "Below the source files of a CDN distribution when some were removed from the branch",
  },
  removedFiles: {
    defaultMessage: "Removed: {files}. Apps stop getting these files after the next release.",
    id: "qnQMB3sSGH",
    description: "Warning listing files removed from a CDN distribution",
  },
  removedLocales: {
    defaultMessage:
      "Removed: {locales}. Apps stop getting updates for these languages after the next release.",
    id: "4nF5gHX93m",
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
  viewOnly: {
    defaultMessage: "Ask an admin or localization manager to change this distribution.",
    id: "1m8N3O5iZv",
    description:
      "Follows 'View only.' in the settings of a CDN distribution, for members who can't change them",
  },
});
