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

export const distributionsMessages = defineMessages({
  tableLabel: {
    defaultMessage: "Distributions",
    id: "LshJ61iJG3",
    description: "Accessible name of the list of a project's distributions",
  },
  addButton: {
    defaultMessage: "New distribution",
    id: "4qWZZ73pha",
    description: "Button to create a CDN distribution",
  },
  loadFailed: {
    defaultMessage: "Couldn't load CDN distributions.",
    id: "SyDpBS1N4D",
    description: "Error when CDN distributions fail to load",
  },
  emptyTitle: {
    defaultMessage: "No distributions yet",
    id: "YsnLEzyuRR",
    description: "Empty-state title for CDN distributions",
  },
  emptyDescription: {
    defaultMessage:
      "Create a distribution, choose files and languages, then release a snapshot to the hosted CDN or a workspace S3 bucket.",
    id: "6tXg2mUk/r",
    description: "Empty-state description for CDN distributions",
  },
  hostedCdn: {
    defaultMessage: "Hyperlocalise CDN",
    id: "4mrQ4Iw3UG",
    description: "Label for the hosted Hyperlocalise CDN destination",
  },
  revoked: {
    defaultMessage: "Revoked",
    id: "mIBUfamIaw",
    description: "Badge for a revoked CDN distribution",
  },
  copyUrl: {
    defaultMessage: "Copy manifest URL",
    id: "VwyLcxtAEG",
    description: "Button to copy the public manifest URL",
  },
  actionFailed: {
    defaultMessage: "That action did not complete.",
    id: "IyhAAjoHew",
    description: "Generic error for CDN distribution actions",
  },
  filesLabel: {
    defaultMessage: "Source files",
    id: "zgQJSxBdyd",
    description: "Label for selecting files in a CDN distribution",
  },
  localesLabel: {
    defaultMessage: "Languages",
    id: "/Y5aW2uCBY",
    description: "Label for selecting locales in a CDN distribution",
  },
  destinationLabel: {
    defaultMessage: "Destination",
    id: "/AapRn595W",
    description: "Label for selecting a CDN destination",
  },
  formatJson: {
    defaultMessage: "JSON",
    id: "+CRu8NfvtB",
    description: "JSON format option for a CDN distribution",
  },
  formatAndroid: {
    defaultMessage: "Android XML",
    id: "KMFSdYMdm6",
    description: "Android XML format option for a CDN distribution",
  },
  formatIos: {
    defaultMessage: "iOS strings",
    id: "hrc7c/O3UO",
    description: "iOS strings format option for a CDN distribution",
  },
  emptyReadOnlyDescription: {
    defaultMessage:
      "No distributions have been set up for this project yet. Ask a project manager or developer to create one.",
    id: "ag3QSQ9UI5",
    description:
      "First-use guidance on the Releases distributions tab for members who cannot create distributions",
  },
  searchLabel: {
    defaultMessage: "Search distributions",
    id: "IwJl+lTYpb",
    description: "Accessible label for the distribution search field on the Releases page",
  },
  searchPlaceholder: {
    defaultMessage: "Search by name, hash, branch or destination",
    id: "Gkh7PWGUiL",
    description: "Placeholder for the distribution search field on the Releases page",
  },
  filterMenuLabel: {
    defaultMessage: "Filter distributions",
    id: "aXUv3Ot8ld",
    description: "Accessible label for the distribution filter menu on the Releases page",
  },
  searchChipLabel: {
    defaultMessage: "Search",
    id: "FnF8iPW9Mr",
    description:
      "Label of the active search chip under the distribution filters on the Releases page",
  },
  statusLive: {
    defaultMessage: "Live",
    id: "8C18vwEjrT",
    description: "Status of a distribution whose latest release was published",
  },
  statusFailed: {
    defaultMessage: "Release failed",
    id: "Gk7ArLWDlP",
    description: "Status of a distribution whose latest release failed",
  },
  statusDraft: {
    defaultMessage: "Not released",
    id: "IkGfvJZBXE",
    description: "Status of a distribution that has never been released",
  },
  columnName: {
    defaultMessage: "Name",
    id: "DTtF+kkOdZ",
    description: "Distributions table column header for the distribution name",
  },
  columnHash: {
    defaultMessage: "Hash",
    id: "810kFH8uCR",
    description: "Distributions table column header for the public CDN hash",
  },
  columnFormat: {
    defaultMessage: "Format",
    id: "DJBctpYdZD",
    description: "Distributions table column header for the file format",
  },
  columnBranch: {
    defaultMessage: "Branch",
    id: "X7BynFAuzi",
    description: "Distributions table column header for the version branch",
  },
  columnDestination: {
    defaultMessage: "Destination",
    id: "79j9XoM3il",
    description: "Distributions table column header for the CDN destination",
  },
  columnStatus: {
    defaultMessage: "Status",
    id: "3uUgAMbAZx",
    description: "Distributions table column header for the release status",
  },
  columnActions: {
    defaultMessage: "Actions",
    id: "WdupQKTTmK",
    description: "Screen-reader header for the distributions table actions column",
  },
  copyHash: {
    defaultMessage: "Copy the hash of {name}",
    id: "dVGyGc0+ok",
    description: "Accessible label for the button that copies a distribution's full public hash",
  },
  notFoundTitle: {
    defaultMessage: "Distribution not found",
    id: "tL1Zyn817P",
    description: "Title when a link points to a distribution that does not exist",
  },
  notFoundDescription: {
    defaultMessage: "It may belong to another project, or the link may be wrong.",
    id: "CnBZeb4hqh",
    description: "Explains a link to a distribution that does not exist in this project",
  },
  showAll: {
    defaultMessage: "Show all distributions",
    id: "zsi6/0gLDG",
    description: "Button that goes from a missing distribution to the full list",
  },
  unreleasedBadge: {
    defaultMessage: "Unreleased changes",
    id: "Jg9WfMa0ny",
    description: "Badge on a CDN distribution whose saved settings are not live yet",
  },
  openSettings: {
    defaultMessage: "Settings",
    id: "f5XezU+KVg",
    description: "Button that opens a CDN distribution's settings",
  },
  openReview: {
    defaultMessage: "Review and release",
    id: "6Cy68wX+wF",
    description: "Button that opens the side-by-side review of a CDN distribution's next release",
  },
  openReviewReadOnly: {
    defaultMessage: "Review changes",
    id: "bPAv6mHpLY",
    description:
      "Button that opens the side-by-side review of a CDN distribution's next release, for members who can't release",
  },
  columnAppsGet: {
    defaultMessage: "Apps get",
    id: "Hs5PexcihU",
    description: "Distributions table column header for the release that apps load now",
  },
  columnWaiting: {
    defaultMessage: "Waiting",
    id: "atiXzbUV4B",
    description:
      "Distributions table column header for changed settings that the next release brings to apps",
  },
  columnLanguages: {
    defaultMessage: "Languages",
    id: "WbCrN5dliq",
    description: "Distributions table column header for the languages of a distribution",
  },
  releaseNumber: {
    defaultMessage: "Release {sequence, number}",
    id: "k4ntk4kOtH",
    description: "The release that apps load now, by its number, in the distributions table",
  },
  earlierRelease: {
    defaultMessage: "An earlier release",
    id: "5sG1tQe+z4",
    description: "What apps load after the latest release of a distribution failed",
  },
  waitingFormat: {
    defaultMessage: "Format",
    id: "dNIMyhJLjv",
    description: "A changed setting that waits for the next release of a distribution",
  },
  waitingLocales: {
    defaultMessage: "Languages",
    id: "vGtnV7sgCz",
    description: "A changed setting that waits for the next release of a distribution",
  },
  waitingFiles: {
    defaultMessage: "Files",
    id: "jLwxWlWKrN",
    description: "A changed setting that waits for the next release of a distribution",
  },
  waitingLanguageMapping: {
    defaultMessage: "Language mapping",
    id: "CZcc+IfX7j",
    description: "A changed setting that waits for the next release of a distribution",
  },
  openFirstReview: {
    defaultMessage: "Review first release",
    id: "qIt0+g4WX7",
    description: "Button that opens the review of a distribution that was never released",
  },
  rowMenu: {
    defaultMessage: "Actions for {name}",
    id: "QtX8XBrs1c",
    description: "Accessible name of the menu of a distribution in the list",
  },
  openDistribution: {
    defaultMessage: "Open distribution",
    id: "DusOPXdMyx",
    description: "Menu item that opens the page of a distribution",
  },
  copied: {
    defaultMessage: "Address copied",
    id: "OvtOL7o138",
    description: "Beside a distribution whose public address was just copied",
  },
});
