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

export const cdnDestinationsPageContentMessages = defineMessages({
  pageTitle: {
    defaultMessage: "Storage & delivery",
    id: "LGT/ttxt0z",
    description: "Title of the page with the workspace's shared S3 destinations",
  },
  pageDescription: {
    defaultMessage:
      "Deliver releases from your own S3 buckets. Every project in this workspace can use these destinations.",
    id: "ryv0zDIRrz",
    description: "Description of the page with the workspace's shared S3 destinations",
  },
  integrations: {
    defaultMessage: "Integrations",
    id: "EPiPtQX9Xc",
    description: "Breadcrumb link from storage back to the Integrations page",
  },
  breadcrumbLabel: {
    defaultMessage: "Breadcrumb",
    id: "gj+v6V5dE5",
    description: "Accessible label of the links above a storage page title",
  },
  selectOnly: {
    defaultMessage:
      "You can use these destinations in distributions. To connect another bucket, ask a workspace admin, localization manager or developer.",
    id: "ddI5Mr6mL8",
    description: "Shown to members who cannot change S3 destinations",
  },
  verificationNote: {
    defaultMessage:
      "Verification checks the bucket. Open a published manifest to check the public URL.",
    id: "aLkrCe+Zta",
    description: "Note under the list of S3 destinations",
  },
  sectionAriaLabel: {
    defaultMessage: "S3 destinations",
    id: "KHBoRLGwuB",
    description: "Accessible label for the list of S3 destinations",
  },
  emptyTitle: {
    defaultMessage: "No buckets connected",
    id: "9f00lLSfLM",
    description: "Empty-state title for S3 destinations",
  },
  emptyDescription: {
    defaultMessage:
      "Distributions use the Hyperlocalise CDN, with no setup. Connect a bucket to deliver releases from your own infrastructure.",
    id: "FQfSxcWvmb",
    description: "Empty-state description for S3 destinations",
  },
  loadFailed: {
    defaultMessage: "Could not load storage destinations.",
    id: "JwQaveI/jh",
    description: "Error when S3 destinations fail to load",
  },
  created: {
    defaultMessage: "Bucket verified. You can now select {name} for a distribution.",
    id: "C9sLRkLlpY",
    description: "Success toast after saving an S3 destination",
  },
  credentialsReplaced: {
    defaultMessage: "Credentials replaced.",
    id: "lOQTBJQ12X",
    description: "Success toast after replacing the access keys of an S3 destination",
  },
  notFoundTitle: {
    defaultMessage: "This destination is no longer here",
    id: "eecRM0EApU",
    description: "Title shown when a linked S3 destination was removed",
  },
  backToList: {
    defaultMessage: "View all destinations",
    id: "pgHHJdeKV5",
    description: "Link from a missing S3 destination back to the list",
  },
  statusValid: {
    defaultMessage: "Bucket verified",
    id: "52YsCKw2jo",
    description: "Status of an S3 destination whose last check passed",
  },
  statusInvalid: {
    defaultMessage: "Check failed",
    id: "RRvsbf4xkA",
    description: "Status of an S3 destination whose last check failed",
  },
  statusUnvalidated: {
    defaultMessage: "Not checked",
    id: "PCDQBkf9nX",
    description: "Status of an S3 destination that was never checked",
  },
  lastChecked: {
    defaultMessage: "Last checked {date}",
    id: "xGERP/xrwk",
    description: "When an S3 destination was last checked",
  },
  editDestination: {
    defaultMessage: "Edit destination",
    id: "XVLMUhwg0p",
    description: "Button that edits a saved S3 destination",
  },
  testConnection: {
    defaultMessage: "Test connection",
    id: "kaJ9dDgxw8",
    description: "Button that checks the bucket with the saved access keys",
  },
  removeDestination: {
    defaultMessage: "Remove destination",
    id: "3rZxxoT+Un",
    description: "Button that removes a saved S3 destination",
  },
  viewUsage: {
    defaultMessage: "See what uses it",
    id: "zdtn/CeuWy",
    description: "Button that shows which distributions block the removal of an S3 destination",
  },
  detailBucket: {
    defaultMessage: "Bucket",
    id: "abpjD0rFbr",
    description: "Label of the bucket name of an S3 destination",
  },
  detailProvider: {
    defaultMessage: "Provider",
    id: "j4cqeJ9WBJ",
    description: "Label of the storage provider and region of an S3 destination",
  },
  detailEndpoint: {
    defaultMessage: "S3 endpoint",
    id: "KmQ+jby/HM",
    description: "Label of the custom S3 endpoint of a destination",
  },
  detailPublicBaseUrl: {
    defaultMessage: "Public base URL",
    id: "+kULZyA1X+",
    description: "Label of the public address of an S3 destination",
  },
  detailCredentials: {
    defaultMessage: "Credentials",
    id: "4tTCINIgrO",
    description: "Label of the masked access key of an S3 destination",
  },
  pathStyle: {
    defaultMessage: "Path-style URLs",
    id: "5FiEAIy+KV",
    description: "Shown when an S3 destination uses path-style addressing",
  },
  usedByHeading: {
    defaultMessage: "Used by",
    id: "qNfWdPDLYs",
    description: "Heading over the distributions that use an S3 destination",
  },
  testRunningTitle: {
    defaultMessage: "Testing connection",
    id: "zuDlPAqsDq",
    description: "Title of the connection test while it runs",
  },
  testPassedTitle: {
    defaultMessage: "Bucket verified",
    id: "0tBX/4VDkT",
    description: "Title of the connection test when it passed",
  },
  testFailedTitle: {
    defaultMessage: "Connection test failed",
    id: "mboMx0nPTt",
    description: "Title of the connection test when it failed",
  },
  checkListed: {
    defaultMessage: "Bucket accessible",
    id: "cucN6lDFOy",
    description: "Passed step of the connection test",
  },
  checkWritten: {
    defaultMessage: "Temporary object written",
    id: "A4fs3DQmne",
    description: "Passed step of the connection test",
  },
  checkDeleted: {
    defaultMessage: "Temporary object deleted",
    id: "8rDNHp3Vs0",
    description: "Passed step of the connection test",
  },
  publicUrlNotTested: {
    defaultMessage: "The public URL was not tested. Open a published manifest to check delivery.",
    id: "aV0bBIY6QC",
    description: "Explains what the connection test does not cover",
  },
  sectionTitle: {
    defaultMessage: "Storage & delivery",
    id: "cKsyFbINit",
    description: "Integrations page section heading for storage and CDN delivery",
  },
  hostedName: {
    defaultMessage: "Hyperlocalise CDN",
    id: "fwZjSMpgc2",
    description: "Name of the built-in delivery network on the Integrations page",
  },
  hostedDetail: {
    defaultMessage: "We store and serve your releases. No setup needed.",
    id: "8I/VBpsaC4",
    description: "Describes the built-in delivery network on the Integrations page",
  },
  awsDetail: {
    defaultMessage: "Use your own AWS buckets and public delivery URLs.",
    id: "JBsE46oirl",
    description: "Describes Amazon S3 storage on the Integrations page",
  },
  compatibleDetail: {
    defaultMessage: "Connect a bucket with a custom HTTPS endpoint.",
    id: "0qdvtw2w/b",
    description: "Describes S3-compatible storage on the Integrations page",
  },
  connectedCount: {
    defaultMessage: "{count, plural, one {# connected} other {# connected}}",
    id: "Mwald3udzu",
    description: "How many buckets of a storage provider are saved",
  },
  addButton: {
    defaultMessage: "Add destination",
    id: "LN67F8WFRm",
    description: "Button to add a custom S3 CDN destination",
  },
  loading: {
    defaultMessage: "Loading destinations…",
    id: "EbQJKSIxSL",
    description: "Loading state for CDN destinations",
  },
  actionFailed: {
    defaultMessage: "That action did not complete.",
    id: "wiIJ9SjGaR",
    description: "Generic error for CDN destination actions",
  },
  deleted: {
    defaultMessage: "Destination removed.",
    id: "oS6EyXp2Fk",
    description: "Success toast after deleting a CDN destination",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "3LmU5oq/9O",
    description: "Cancel button for CDN destination dialogs",
  },
  edit: {
    defaultMessage: "Edit",
    id: "nyXFkasJYb",
    description: "Button that edits a saved S3 destination",
  },
  retry: {
    defaultMessage: "Try again",
    id: "vOSOBRgkFg",
    description: "Button that loads CDN destinations or their usage again",
  },
  updated: {
    defaultMessage: "Destination updated.",
    id: "ZelJ9V8M02",
    description: "Toast after an S3 destination was edited",
  },
  notUsed: {
    defaultMessage: "No linked distributions",
    id: "LpUffGzFaH",
    description: "Shown on a saved S3 destination no distribution uses",
  },
  usedByActive: {
    defaultMessage: "Used by {count, plural, one {# distribution} other {# distributions}}",
    id: "jjcWSbXrVM",
    description: "How many live or unreleased distributions publish to a saved S3 destination",
  },
  usedByRevoked: {
    defaultMessage: "{count, plural, one {# revoked distribution} other {# revoked distributions}}",
    id: "oYJ6gupSWU",
    description: "How many revoked distributions still reference a saved S3 destination",
  },
  usageLoadFailed: {
    defaultMessage: "Could not load which distributions use this destination.",
    id: "lCIlNDwyLT",
    description: "Error when the distributions using an S3 destination cannot be listed",
  },
  activeHeading: {
    defaultMessage: "Active distributions",
    id: "ytXJTbkXQA",
    description: "Heading over the distributions that publish to an S3 destination now",
  },
  activeHelp: {
    defaultMessage:
      "Move each one to another destination or revoke it. Then you can remove this connection.",
    id: "+4Sicjtp0L",
    description: "Explains how to unblock the removal of an S3 destination",
  },
  revokedHeading: {
    defaultMessage: "Revoked distributions",
    id: "4PdsKg+2vQ",
    description: "Heading over the revoked distributions that reference an S3 destination",
  },
  revokedHelp: {
    defaultMessage: "These no longer publish. Removing the connection keeps their release history.",
    id: "BK1wkNR5uo",
    description: "Explains what removing an S3 destination does to its revoked distributions",
  },
  openDistribution: {
    defaultMessage: "Open {name}",
    id: "Ehtw1XySTw",
    description: "Link to a distribution's page. The name is the distribution",
  },
  lastRelease: {
    defaultMessage: "Release {sequence} · {date}",
    id: "4Izs6LFuiz",
    description: "The latest release of a distribution that uses an S3 destination",
  },
  neverReleased: {
    defaultMessage: "Never released",
    id: "yg5/r7PiM6",
    description: "A distribution that uses an S3 destination but has no release",
  },
  close: {
    defaultMessage: "Close",
    id: "knSZgG3giG",
    description: "Closes the dialog that lists what uses an S3 destination",
  },
  removeTitle: {
    defaultMessage: "Remove {name}?",
    id: "iDGeH2Mnhg",
    description: "Title of the dialog that removes a saved S3 destination",
  },
  removeDescription: {
    defaultMessage:
      "This removes the saved connection from the workspace. The S3 bucket and its contents stay in your account.",
    id: "k8FvbArJtp",
    description: "Explains what removing a saved S3 destination does",
  },
  removeBlockedTitle: {
    defaultMessage: "This destination is in use",
    id: "qXYxz/YJ7H",
    description: "Title shown when an S3 destination cannot be removed yet",
  },
  leftovers: {
    defaultMessage:
      "{count, plural, one {# old copy of a distribution is} other {# old copies of distributions are}} still in this bucket. After you remove the connection, only you can delete them from the bucket.",
    id: "6jxk4msyPw",
    description: "Warns that old files stay in the bucket after its connection is removed",
  },
  remove: {
    defaultMessage: "Remove",
    id: "6Uo4DWnIGe",
    description: "Button that removes a saved S3 destination",
  },
  impactTitle: {
    defaultMessage:
      "Changes apply to {count, plural, one {# distribution} other {all # distributions}}",
    id: "CBmBVoOPXS",
    description: "Title of the notice about what an S3 destination edit reaches",
  },
  impactBaseUrl: {
    defaultMessage:
      "Every app and experiment that reads these distributions needs the new URL. We check that it serves each live release before saving. Check your apps before you save.",
    id: "r0AS+Z2uKo",
    description: "Explains what a new public base URL needs from the apps that read it",
  },
  impactLocation: {
    defaultMessage:
      "Live releases are stored in this bucket. To change the bucket, region, endpoint or URL style, add a new destination and move each distribution to it.",
    id: "J0liBAkUP9",
    description: "Explains why a bucket with live releases cannot be changed",
  },
  impactOther: {
    defaultMessage: "Public URLs stay the same.",
    id: "3/z2ms8Vw+",
    description: "Explains that an S3 destination edit does not change any URL",
  },
  oldUrl: {
    defaultMessage: "Current URL",
    id: "7I9jWSdjSE",
    description: "Label of the manifest URL before an S3 destination edit",
  },
  newUrl: {
    defaultMessage: "New URL",
    id: "YI3Zw/Umjd",
    description: "Label of the manifest URL after an S3 destination edit",
  },
  impactExperiments: {
    defaultMessage: "Experiments: {names}",
    id: "XDC2D3M1VV",
    description: "Experiments that deliver a distribution affected by an S3 destination edit",
  },
});
