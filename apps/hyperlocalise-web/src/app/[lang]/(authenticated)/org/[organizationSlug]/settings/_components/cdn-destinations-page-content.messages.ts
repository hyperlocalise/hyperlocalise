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
    defaultMessage: "CDN destinations",
    id: "LMl88MMoE7",
    description: "Workspace settings page title for custom CDN destinations",
  },
  pageDescription: {
    defaultMessage:
      "Publish OTA snapshots to a customer-owned S3 bucket instead of the Hyperlocalise CDN. We probe the bucket before saving credentials.",
    id: "k/Dt8aRTtb",
    description: "Workspace settings page description for custom CDN destinations",
  },
  addButton: {
    defaultMessage: "Add destination",
    id: "LN67F8WFRm",
    description: "Button to add a custom S3 CDN destination",
  },
  sectionAriaLabel: {
    defaultMessage: "CDN destinations",
    id: "CivmESJtKy",
    description: "Accessible label for the CDN destinations list",
  },
  loading: {
    defaultMessage: "Loading destinations…",
    id: "EbQJKSIxSL",
    description: "Loading state for CDN destinations",
  },
  loadFailed: {
    defaultMessage: "Could not load CDN destinations.",
    id: "2Lzygvm5rp",
    description: "Error when CDN destinations fail to load",
  },
  emptyTitle: {
    defaultMessage: "No custom buckets yet",
    id: "3bMyg1I54K",
    description: "Empty-state title for CDN destinations",
  },
  emptyDescription: {
    defaultMessage:
      "Projects can keep using the hosted Hyperlocalise CDN. Add a destination here when a customer wants releases written to their own infrastructure.",
    id: "WDkSeBnfPB",
    description: "Empty-state description for CDN destinations",
  },
  actionFailed: {
    defaultMessage: "That action did not complete.",
    id: "wiIJ9SjGaR",
    description: "Generic error for CDN destination actions",
  },
  created: {
    defaultMessage: "Destination saved. Projects can select it on a distribution.",
    id: "f1fSWAH3FD",
    description: "Success toast after creating a CDN destination",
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
  create: {
    defaultMessage: "Save destination",
    id: "EQxLGsmJrt",
    description: "Submit button for creating a CDN destination",
  },
  dialogTitle: {
    defaultMessage: "Add S3 destination",
    id: "EfYAxoL2i5",
    description: "Title of the create CDN destination dialog",
  },
  dialogDescription: {
    defaultMessage:
      "Use an IAM user that can HeadBucket, PutObject, GetObject, ListBucket, and DeleteObject on this bucket. Credentials are encrypted at rest.",
    id: "7qkPxRy9iz",
    description: "Description of the create CDN destination dialog",
  },
  nameLabel: {
    defaultMessage: "Name",
    id: "kQwkQeqjNV",
    description: "Label for the CDN destination name",
  },
  bucketLabel: {
    defaultMessage: "Bucket",
    id: "ixzg3e0iqs",
    description: "Label for the S3 bucket name",
  },
  regionLabel: {
    defaultMessage: "Region",
    id: "k/sxw/4XSD",
    description: "Label for the S3 region",
  },
  endpointLabel: {
    defaultMessage: "Endpoint (optional)",
    id: "3G08bynPIU",
    description: "Label for an S3-compatible endpoint URL",
  },
  publicBaseUrlLabel: {
    defaultMessage: "Public base URL",
    id: "xopG8+/q56",
    description: "Label for the public CDN base URL",
  },
  accessKeyLabel: {
    defaultMessage: "Access key ID",
    id: "uVC3GqC453",
    description: "Label for the AWS access key ID",
  },
  secretKeyLabel: {
    defaultMessage: "Secret access key",
    id: "rfMHcX6Nm+",
    description: "Label for the AWS secret access key",
  },
  pathStyleLabel: {
    defaultMessage: "Use path-style URLs",
    id: "Y59kDSR+P+",
    description: "Checkbox label for S3 path-style addressing",
  },
  editTitle: {
    defaultMessage: "Edit S3 destination",
    id: "0mK7Y3/Zub",
    description: "Title of the dialog that edits a saved S3 destination",
  },
  editDescription: {
    defaultMessage: "We check the bucket and its public URL before saving.",
    id: "ahLKonrZzY",
    description: "Description of the dialog that edits a saved S3 destination",
  },
  keepKeysHint: {
    defaultMessage: "Leave both key fields empty to keep the saved keys.",
    id: "lfOQimXoxD",
    description: "Hint under the key fields when editing a saved S3 destination",
  },
  saveFailedTitle: {
    defaultMessage: "Not saved",
    id: "3Tan9GyvXn",
    description: "Title of the error when a saved S3 destination is refused",
  },
  blockedDistributions: {
    defaultMessage: "Affected distributions: {names}",
    id: "je8mERLPGO",
    description: "Names the distributions that kept a destination edit from being saved",
  },
  verifying: {
    defaultMessage: "Checking the bucket…",
    id: "kJ2QlAiWNm",
    description: "Button label while a saved S3 destination is checked",
  },
  verifyAndSave: {
    defaultMessage: "Verify and save",
    id: "tByzFWXZNo",
    description: "Button that checks and saves an edited S3 destination",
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
  usage: {
    defaultMessage: "View usage",
    id: "CLw7XwjW2n",
    description: "Button that shows which distributions use a saved S3 destination",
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
