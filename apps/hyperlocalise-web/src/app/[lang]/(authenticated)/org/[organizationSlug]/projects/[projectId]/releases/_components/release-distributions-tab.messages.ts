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

export const releaseDistributionsTabMessages = defineMessages({
  title: {
    defaultMessage: "Distributions",
    id: "pkhKfBOFcd",
    description: "Releases page heading for this project's over-the-air CDN distributions",
  },
  description: {
    defaultMessage:
      "Publish approved translations to a public CDN hash. Apps poll the manifest, then fetch locale files. Nothing goes live until you release.",
    id: "0b5LT205oS",
    description: "Releases page description for this project's CDN distributions",
  },
  addButton: {
    defaultMessage: "New distribution",
    id: "4qWZZ73pha",
    description: "Button to create a CDN distribution",
  },
  loadFailed: {
    defaultMessage: "Could not load CDN distributions.",
    id: "fLEkjXtPgQ",
    description: "Error when CDN distributions fail to load",
  },
  emptyTitle: {
    defaultMessage: "No distributions yet",
    id: "YsnLEzyuRR",
    description: "Empty-state title for CDN distributions",
  },
  emptyDescription: {
    defaultMessage:
      "Create a distribution, pick files and locales, then release a snapshot to the hosted CDN or a workspace S3 bucket.",
    id: "aweugdnJ+2",
    description: "Empty-state description for CDN distributions",
  },
  hostedCdn: {
    defaultMessage: "Hyperlocalise CDN",
    id: "4mrQ4Iw3UG",
    description: "Label for the hosted Hyperlocalise CDN destination",
  },
  neverReleased: {
    defaultMessage: "Not released yet",
    id: "42BdLGhs9r",
    description: "Status when a CDN distribution has no successful release",
  },
  revoked: {
    defaultMessage: "Revoked",
    id: "mIBUfamIaw",
    description: "Badge for a revoked CDN distribution",
  },
  release: {
    defaultMessage: "Release",
    id: "O17zsV4ZC8",
    description: "Button to publish a CDN distribution snapshot",
  },
  rotate: {
    defaultMessage: "Rotate hash",
    id: "ObS0tdzBTB",
    description: "Button to mint a new public hash for a CDN distribution",
  },
  revoke: {
    defaultMessage: "Revoke",
    id: "Zy9fSoO9xF",
    description: "Button to revoke a CDN distribution",
  },
  revokeConfirmTitle: {
    defaultMessage: "Revoke this distribution?",
    id: "AtEk3Q1jdM",
    description: "Title of the confirm dialog before revoking a CDN distribution",
  },
  revokeConfirmDescription: {
    defaultMessage:
      "The public URL will start returning 404. Apps still pointing at this hash will stop receiving translations.",
    id: "xeZm85IfG9",
    description: "Explanation shown before revoking a CDN distribution",
  },
  revokeConfirm: {
    defaultMessage: "Revoke",
    id: "aKKkBLHXs8",
    description: "Confirm button in the revoke CDN distribution dialog",
  },
  copyUrl: {
    defaultMessage: "Copy manifest URL",
    id: "VwyLcxtAEG",
    description: "Button to copy the public manifest URL",
  },
  copied: {
    defaultMessage: "Copied",
    id: "CJmTWcLA2W",
    description: "Toast after copying a CDN URL",
  },
  actionFailed: {
    defaultMessage: "That action did not complete.",
    id: "IyhAAjoHew",
    description: "Generic error for CDN distribution actions",
  },
  releasedToast: {
    defaultMessage: "Release published.",
    id: "THNUna+BNU",
    description: "Success toast after publishing a CDN distribution",
  },
  rotatedToast: {
    defaultMessage: "Hash rotated. Update apps that still embed the old URL.",
    id: "NhzwsS1rjr",
    description: "Success toast after rotating a CDN distribution hash",
  },
  revokedToast: {
    defaultMessage: "Distribution revoked. The public URL now returns 404.",
    id: "m58wQ0Ircc",
    description: "Success toast after revoking a CDN distribution",
  },
  cachePurgeFailed: {
    defaultMessage:
      "The CDN cache could not be cleared, so apps may get the previous files for up to an hour.",
    id: "OKT7s2VFP7",
    description:
      "Toast detail after a CDN distribution release, rotate or revoke when the hosted CDN cache was not purged",
  },
  cachePurgeCustomerCdn: {
    defaultMessage:
      "Your CDN may serve the previous files for up to an hour. Purge its cache to update apps sooner.",
    id: "46+jLsBIdc",
    description:
      "Toast detail after a CDN distribution release, rotate or revoke on a workspace's own CDN, which Hyperlocalise cannot purge",
  },
  createdToast: {
    defaultMessage: "Distribution created. Release it to publish files.",
    id: "SxxDsIOhUO",
    description: "Success toast after creating a CDN distribution",
  },
  dialogTitle: {
    defaultMessage: "New CDN distribution",
    id: "ZudMnt/VFG",
    description: "Title of the create-distribution dialog",
  },
  dialogDescription: {
    defaultMessage: "Choose files, locales, and a destination. Release publishes the snapshot.",
    id: "lGmFnuqBDU",
    description: "Description of the create-distribution dialog",
  },
  nameLabel: {
    defaultMessage: "Name",
    id: "yrv+7jidmf",
    description: "Label for the CDN distribution name field",
  },
  formatLabel: {
    defaultMessage: "Format",
    id: "QNe7QoZgvf",
    description: "Label for the CDN distribution format field",
  },
  branchLabel: {
    defaultMessage: "Branch",
    id: "X/GnAqc3SF",
    description: "Label for selecting a native version branch for a CDN distribution",
  },
  filesLabel: {
    defaultMessage: "Source files",
    id: "zgQJSxBdyd",
    description: "Label for selecting files in a CDN distribution",
  },
  noFilesOnBranch: {
    defaultMessage: "This branch has no source files yet.",
    id: "l3DwRVMTDv",
    description: "Empty state when the selected branch has no files for a CDN distribution",
  },
  localesLabel: {
    defaultMessage: "Locales",
    id: "7CfX7zd8oz",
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
  create: {
    defaultMessage: "Create",
    id: "L3NRzfZ3d6",
    description: "Submit button for creating a CDN distribution",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "EYGyoDkzHT",
    description: "Cancel button for the CDN distribution dialog",
  },
  customDestinationsHint: {
    defaultMessage: "Add a customer S3 bucket in workspace settings.",
    id: "XCC6S4HjMT",
    description: "Hint linking to workspace CDN destination settings",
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
  statusFilterLabel: {
    defaultMessage: "Filter by status",
    id: "Ycba9zq3Ds",
    description: "Accessible label for the distribution status filter on the Releases page",
  },
  formatFilterLabel: {
    defaultMessage: "Filter by format",
    id: "1M6kTH+4uo",
    description: "Accessible label for the distribution format filter on the Releases page",
  },
  allStatuses: {
    defaultMessage: "All statuses",
    id: "1wrpiBnD6z",
    description: "Distribution status filter option that shows every status",
  },
  allFormats: {
    defaultMessage: "All formats",
    id: "EbwJlYLZbv",
    description: "Distribution format filter option that shows every format",
  },
  clearFilters: {
    defaultMessage: "Clear filters",
    id: "qhxOvbDaA2",
    description: "Button that resets the distribution filters on the Releases page",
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
  columnLastRelease: {
    defaultMessage: "Last release",
    id: "M7HvPhIsPq",
    description: "Distributions table column header for the latest release time",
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
});
