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
  publicHash: {
    defaultMessage: "Public hash",
    id: "0yYluNWSVW",
    description: "Label of a live distribution's public hash",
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
  details: {
    defaultMessage: "Details",
    id: "5hoETN0Kjc",
    description:
      "Heading over the facts about a distribution, such as its address, format and branch",
  },
  address: {
    defaultMessage: "Address",
    id: "qaz29Wo+LK",
    description: "Label of the public URL that apps read a distribution from",
  },
  connectApp: {
    defaultMessage: "Connect an app",
    id: "Mo7tUxRivA",
    description: "Button and page title for how an app loads the translations of a distribution",
  },
  moreActions: {
    defaultMessage: "More actions for {name}",
    id: "LcXZTAXYFV",
    description: "Accessible name of the menu with what else can be done to a distribution",
  },
  allActivity: {
    defaultMessage: "All activity",
    id: "qgyuMtYILW",
    description: "Link from the releases of a distribution to everything that happened to it",
  },
  appsGetNow: {
    defaultMessage: "Apps get this now",
    id: "uS8nHebE0N",
    description: "Heading over the release of a distribution that apps load",
  },
  appsGetNothing: {
    defaultMessage: "Apps get nothing yet",
    id: "sCOceZKBfg",
    description: "Heading in place of the live release, before the first release of a distribution",
  },
  addressLater: {
    defaultMessage: "The address appears here after the first release.",
    id: "CCHOtOelhE",
    description: "Explains what a distribution without a release shows later",
  },
  releaseNumber: {
    defaultMessage: "Release {sequence, number}",
    id: "sD4DfoNFfP",
    description: "The release that apps load now, by its number",
  },
  waitingForNext: {
    defaultMessage: "Waiting for the next release",
    id: "KlaFS8nplM",
    description: "Heading over what the next release of a distribution would change",
  },
  inFirstRelease: {
    defaultMessage: "In the first release",
    id: "2+WygKVGWR",
    description: "Heading over what the first release of a distribution would have",
  },
  approvedStrings: {
    defaultMessage: "{count, plural, one {approved string} other {approved strings}}",
    id: "Quc0zADKQG",
    description: "Follows the number of strings that the first release would have",
  },
  newStrings: {
    defaultMessage: "{count, plural, one {new} other {new}}",
    id: "Ai73TofPag",
    description: "Follows the number of new strings in the next release",
  },
  changedStrings: {
    defaultMessage: "{count, plural, one {changed} other {changed}}",
    id: "Wl399u3eil",
    description: "Follows the number of changed strings in the next release",
  },
  removedStrings: {
    defaultMessage: "{count, plural, one {removed} other {removed}}",
    id: "cHxRyNM5OY",
    description: "Follows the number of removed strings in the next release",
  },
  nothingWaits: {
    defaultMessage: "Nothing waits. Apps have everything that is approved.",
    id: "93rtmSsoQN",
    description: "Shown when a release would change nothing for apps",
  },
  settingsChanged: {
    defaultMessage: "Settings changed:",
    id: "YBc4bcu68e",
    description: "Comes before the names of the changed settings that wait for the next release",
  },
  leftOut: {
    defaultMessage:
      "{count, plural, one {# string stays out, not approved yet} other {# strings stay out, not approved yet}}",
    id: "+/NmoGRfX2",
    description: "How many strings the next release leaves out",
  },
  reviewFailed: {
    defaultMessage: "Couldn't check what the next release changes",
    id: "BH0rHsrHYh",
    description: "Title when the comparison with the live release did not load",
  },
  releaseFailedTitle: {
    defaultMessage: "Couldn't publish the latest release",
    id: "CO4k35hxaU",
    description: "Title above a distribution whose latest release failed",
  },
  releaseFailedDescription: {
    defaultMessage:
      "Apps still get the release before it. Your changes are safe, and you can release them again.",
    id: "q0KRWG24Uf",
    description: "Explains what a failed release means for apps",
  },
  liveStrings: {
    defaultMessage: "{strings} in {languages}",
    id: "9pzhwVttyo",
    description:
      'How much the live release of a distribution brings to apps, such as "5,136 strings in 4 languages"',
  },
  stringCount: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "PApyuDCFrJ",
    description: "How many strings the live release of a distribution has",
  },
  languageCount: {
    defaultMessage: "{count, plural, one {# language} other {# languages}}",
    id: "DJf4KfNKMD",
    description: "How many languages apps can load from a distribution",
  },
});
