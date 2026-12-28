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

export const distributionDetailMessages = defineMessages({
  back: {
    defaultMessage: "Distributions",
    id: "L5Wk5/au6D",
    description: "Button that returns to the list of distributions",
  },
  settings: {
    defaultMessage: "Settings",
    id: "auBA8i8XHm",
    description: "Button that opens a distribution's settings",
  },
  reviewFirst: {
    defaultMessage: "Review first release",
    id: "HHRs7KatWW",
    description: "Button that opens the review of a distribution's first release",
  },
  revokedTitle: {
    defaultMessage: "Revoked on {date}",
    id: "W4e3fpPMuO",
    description: "Title on a revoked distribution. The date is when it was revoked",
  },
  revokedDescription: {
    defaultMessage:
      "Its public URL no longer serves translations. Apps may still show cached or bundled ones. You can read the settings and history, but not change or publish it.",
    id: "AtIQX2QB40",
    description: "Explains what a revoked distribution still offers",
  },
  unreleasedTitle: {
    defaultMessage: "Nothing is live yet",
    id: "/7+BeQ6SFy",
    description: "Title on a distribution that was created but has no release",
  },
  unreleasedDescription: {
    defaultMessage:
      "Apps can't download translations until you publish a release. The public URL appears here after the first one.",
    id: "l6AuGb1XaQ",
    description: "Explains what to do after creating a distribution",
  },
  publicAccess: {
    defaultMessage: "Public access",
    id: "Iv4By2yIVC",
    description: "Heading over the public URL and hash of a live distribution",
  },
  manifestUrl: {
    defaultMessage: "Manifest URL",
    id: "pTReWcnPaz",
    description: "Label of a live distribution's manifest URL",
  },
  publicHash: {
    defaultMessage: "Public hash",
    id: "0yYluNWSVW",
    description: "Label of a live distribution's public hash",
  },
  configuration: {
    defaultMessage: "Configuration",
    id: "4k1Z4cBNqp",
    description: "Heading over a distribution's files, locales, format and destination",
  },
  destinationMissing: {
    defaultMessage: "Removed connection",
    id: "43tCNYB5XR",
    description: "Shown when a distribution's saved S3 connection was removed",
  },
  move: {
    defaultMessage: "Move",
    id: "fI+jDeQa0F",
    description: "Button that moves a distribution to another destination",
  },
  experiments: {
    defaultMessage: "Experiments",
    id: "SEnROYgI61",
    description: "Heading over the experiments that deliver a distribution",
  },
  dangerZone: {
    defaultMessage: "Change public access",
    id: "USsXUhJ6fi",
    description: "Heading over rotating the hash and revoking",
  },
  dangerDescription: {
    defaultMessage:
      "Rotate the hash to give apps a new address. Revoke to stop publishing for good.",
    id: "QoOSt8AsRt",
    description: "Explains rotating the hash and revoking",
  },
  readiness: {
    defaultMessage: "Translation readiness",
    id: "iCMkleOBXr",
    description: "Heading over the translation status of an unreleased distribution",
  },
  readinessDescription: {
    defaultMessage: "Only approved translations are published.",
    id: "ZI3EyfCq6y",
    description: "Explains which translations a first release publishes",
  },
  readinessFailed: {
    defaultMessage: "Couldn't load translation readiness.",
    id: "HPt2kqQxS1",
    description: "Error when the translation status of a distribution could not be loaded",
  },
  approvedCount: {
    defaultMessage: "{count, plural, one {# approved} other {# approved}}",
    id: "luG9Sc+RkM",
    description: "How many approved strings a locale would publish",
  },
  needReviewCount: {
    defaultMessage: "{count, plural, one {# needs review} other {# need review}}",
    id: "6SsWTBLGjA",
    description: "How many strings of a locale are translated but not approved",
  },
  missingCount: {
    defaultMessage: "{count, plural, one {# missing} other {# missing}}",
    id: "6a7T3eVg9y",
    description: "How many strings of a locale have no translation",
  },
  openEditor: {
    defaultMessage: "Open Content Editor",
    id: "37bITO2gaP",
    description: "Button that opens the Content Editor for a locale",
  },
  openEditorLabel: {
    defaultMessage: "Open Content Editor for {locale}",
    id: "SFfnYavVol",
    description: "Accessible label of the button that opens the Content Editor for a locale",
  },
  previousAddresses: {
    defaultMessage: "Previous addresses",
    id: "6aHBTAl1r2",
    description: "Heading over the URLs a distribution was served from before",
  },
  previousAddressesDescription: {
    defaultMessage:
      "URLs this distribution used before it moved, its hash was rotated or it was revoked.",
    id: "AgHvtIUHGz",
    description: "Explains the URLs a distribution was served from before",
  },
  reasonMoved: {
    defaultMessage: "Moved on {date}",
    id: "ySK7hNJUmn",
    description: "Why and when an old distribution URL was replaced",
  },
  reasonRotated: {
    defaultMessage: "Hash rotated on {date}",
    id: "UWSr5H2weo",
    description: "Why and when an old distribution URL was replaced",
  },
  reasonRevoked: {
    defaultMessage: "Revoked on {date}",
    id: "OVtcBz9S/o",
    description: "Why and when a distribution URL stopped",
  },
  cleaned: {
    defaultMessage: "Files deleted",
    id: "uYbJt/GU34",
    description: "Shown when the files at an old distribution URL are gone",
  },
  connectionRemoved: {
    defaultMessage: "Connection removed. Files may remain in {bucket}.",
    id: "iqYQM7AwRc",
    description:
      "Shown when the S3 connection of an old distribution URL was removed, so files may be left in the bucket",
  },
  stillServed: {
    defaultMessage: "Still serving",
    id: "xRjlSqIP/z",
    description: "Shown when an old distribution URL still answers after a move",
  },
  leftOver: {
    defaultMessage: "Files not deleted",
    id: "Ndt1Inz8TJ",
    description: "Shown when files at a rotated or revoked URL could not be deleted",
  },
  deleteFiles: {
    defaultMessage: "Delete files",
    id: "CyNMr9itUH",
    description: "Button that deletes the files at a distribution's previous URL",
  },
  deleteFilesTitle: {
    defaultMessage: "Delete the files at this address?",
    id: "DS4WXJs20R",
    description: "Title of the dialog that deletes the files at a previous URL",
  },
  deleteFilesFailed: {
    defaultMessage: "Couldn't delete the files",
    id: "pPjxQZNrpW",
    description: "In the question before deleting the files at an old address, when it fails",
  },
  deleteFilesDescription: {
    defaultMessage:
      "Apps that still use this address stop getting translations. Update them first.",
    id: "IJo4iZq2aa",
    description: "Explains what deleting the files at a previous URL does",
  },
  cleanUp: {
    defaultMessage: "Try deleting old files again",
    id: "fYZyNUxv+c",
    description: "Button that tries again to delete files a rotation or revoke left behind",
  },
  cleanupIncomplete: {
    defaultMessage: "Couldn't delete some files. Check the bucket's permissions and try again.",
    id: "+BniAL27gD",
    description: "Toast when files a rotation or revoke left behind could not be deleted again",
  },
  cleanUpFailed: {
    defaultMessage: "Couldn't delete the old files",
    id: "h2r1yAjDiI",
    description:
      "Title of the message under the button when deleting files a rotation or revoke left behind failed",
  },
  revoke: {
    defaultMessage: "Revoke",
    id: "Zy9fSoO9xF",
    description: "Button to revoke a CDN distribution",
  },
  overviewTab: {
    defaultMessage: "Overview",
    id: "vrzGYydYhU",
    description: "Tab on a distribution page with its current state and settings",
  },
  historyTab: {
    defaultMessage: "History",
    id: "o9lkQlpZPA",
    description: "Tab on a distribution page that lists its releases",
  },
  viewsLabel: {
    defaultMessage: "Distribution sections",
    id: "0h6xMq4IcN",
    description: "Accessible label for the tabs on a distribution page",
  },
  viewActivity: {
    defaultMessage: "View all activity",
    id: "gxrh7qY9EF",
    description: "Link from a distribution to the activity feed filtered to that distribution",
  },
  viewOnly: {
    defaultMessage: "Ask an admin or localization manager to change or release this distribution.",
    id: "+nKJF5T193",
    description:
      "Follows 'View only.' under the name of a CDN distribution, for members who can't change it",
  },
});
