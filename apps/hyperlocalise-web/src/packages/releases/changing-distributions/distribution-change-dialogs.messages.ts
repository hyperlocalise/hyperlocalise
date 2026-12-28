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

export const distributionChangeDialogsMessages = defineMessages({
  failedTitle: {
    defaultMessage: "Nothing changed",
    id: "oWFZ4P+jYd",
    description: "Title of the error when a move, hash rotation or revoke did not happen",
  },
  stillLiveAt: {
    defaultMessage: "Apps still read {url}",
    id: "8seuBAW53T",
    description: "Says which URL apps still read after a failed change",
  },
  outdatedTitle: {
    defaultMessage: "This hash was already changed",
    id: "2/8tizysED",
    description: "Title shown when someone else rotated the hash while the dialog was open",
  },
  outdatedDescription: {
    defaultMessage: "Someone else rotated it. Close this to see the hash apps should use now.",
    id: "sc5dboImTG",
    description: "Tells how to see the new hash after someone else rotated it",
  },
  unconfirmedTitle: {
    defaultMessage: "Couldn't confirm the result",
    id: "6WJuFeFjJQ",
    description: "Title shown when the answer to a move, rotation or revoke never came back",
  },
  unconfirmedDescription: {
    defaultMessage:
      "The change may have gone through. Close this and check the distribution before you try again.",
    id: "tVvfYUKfgP",
    description: "Tells how to see whether a move, rotation or revoke happened",
  },
  impactFailed: {
    defaultMessage: "Couldn't load what this affects",
    id: "A9Spc3lhL7",
    description: "Error when the experiments a change reaches could not be loaded",
  },
  retry: {
    defaultMessage: "Try again",
    id: "5dmxl5ckPQ",
    description: "Button that tries a failed change or load again",
  },
  experimentsHeading: {
    defaultMessage: "Affected experiments",
    id: "/IZezg6+Dq",
    description: "Heading over the experiments that deliver a distribution",
  },
  noExperiments: {
    defaultMessage: "No draft or active experiments use this distribution.",
    id: "DqLaF+qrF+",
    description: "Shown when no experiment delivers a distribution",
  },
  cachePurged: {
    defaultMessage:
      "The CDN cache was cleared. Apps and browsers may keep their own copies for longer.",
    id: "XfLaDORcV5",
    description: "Says that the CDN cache was cleared after a change",
  },
  cleanupTitle: {
    defaultMessage: "Some old files are still there",
    id: "cnaHnaZzA3",
    description: "Title of the warning when files at the old address were not deleted",
  },
  cleanupDescription: {
    defaultMessage:
      "The old address may still answer. Go to Previous addresses on this distribution to delete the files.",
    id: "fZMUU0nmXi",
    description: "Explains files left at the old address and where to delete them",
  },
  close: {
    defaultMessage: "Close",
    id: "OPcMVeNYQr",
    description: "Closes a dialog after a change finished",
  },
  rotateTitle: {
    defaultMessage: "Rotate the public hash?",
    id: "UIzlK5bLk7",
    description: "Title of the dialog that rotates a distribution's public hash",
  },
  rotateDescription: {
    defaultMessage:
      "The live release moves to a new URL. Update the hash in every SDK and HTTP client. Cached files may stay available for a while.",
    id: "r7Kuvls9lZ",
    description: "Explains rotating the hash of a live distribution",
  },
  rotateUnreleasedDescription: {
    defaultMessage: "Nothing is published yet, so no app is affected.",
    id: "pWiAMuNX1s",
    description: "Explains rotating the hash of a distribution with no release",
  },
  rotatedTitle: {
    defaultMessage: "Hash rotated",
    id: "UBTyQedSXi",
    description: "Title after a hash was rotated",
  },
  newHash: {
    defaultMessage: "New hash",
    id: "0vyv2AYROA",
    description: "Label of the public hash after a rotation",
  },
  currentHash: {
    defaultMessage: "Current hash",
    id: "4wkayOo6n2",
    description: "Label of the public hash before a rotation",
  },
  newManifest: {
    defaultMessage: "New manifest URL",
    id: "QPoSzJ7vf/",
    description: "Label of the manifest URL after a move or rotation",
  },
  oldManifest: {
    defaultMessage: "Previous manifest URL",
    id: "BjfNRlfHN8",
    description: "Label of the manifest URL a distribution moved from",
  },
  currentManifest: {
    defaultMessage: "Current manifest URL",
    id: "J+1WcGsMAm",
    description: "Label of the manifest URL apps read now",
  },
  proposedManifest: {
    defaultMessage: "URL after the move",
    id: "8D3nGy5gXz",
    description: "Label of the manifest URL a distribution would move to",
  },
  rotatedNextStep: {
    defaultMessage:
      "Replace the old hash with the new one in your SDK settings, then release your apps. Apps with the old hash use their cached or bundled translations.",
    id: "Jp6ihlhkvY",
    description: "Tells what to change in apps after a hash rotation",
  },
  revokeTitle: {
    defaultMessage: "Revoke {name}?",
    id: "ykfCfY5riy",
    description: "Title of the dialog that revokes a distribution. The name is the distribution",
  },
  revokeDescription: {
    defaultMessage:
      "Publishing and public delivery stop. Apps may keep using cached or bundled translations. The history stays available.",
    id: "4fDKRxZFs2",
    description: "Explains what revoking a distribution does",
  },
  revokeConfirm: {
    defaultMessage: "Revoke distribution",
    id: "3G/2JInarY",
    description: "Button that revokes the distribution",
  },
  revokedTitle: {
    defaultMessage: "Distribution revoked",
    id: "ctpe6vF8vg",
    description: "Title after a distribution was revoked",
  },
  revokedDescription: {
    defaultMessage:
      "You can still open it from the list. Filter by status to show revoked distributions.",
    id: "2ObGMOH8+x",
    description: "Tells where to find a revoked distribution later",
  },
  moveTitle: {
    defaultMessage: "Move {name}",
    id: "jTQ7g3s+0D",
    description: "Title of the dialog that moves a distribution. The name is the distribution",
  },
  moveDescription: {
    defaultMessage:
      "We copy the live release, check every file and the public URL, then switch. If a check fails, nothing changes for your apps.",
    id: "hnBUAj+Uh7",
    description: "Explains how a move to another destination works",
  },
  moveTo: {
    defaultMessage: "Move to",
    id: "1CKe2s65rE",
    description: "Heading over the destinations a distribution can move to",
  },
  moveConfirm: {
    defaultMessage: "Copy and move",
    id: "PHGGo8u9Ag",
    description: "Button that copies a release and switches the destination",
  },
  moving: {
    defaultMessage: "Copying and checking…",
    id: "VgRDAFZkHj",
    description: "Button label while a distribution moves",
  },
  movedTitle: {
    defaultMessage: "Moved. The new URL is live.",
    id: "HlqixgypFV",
    description: "Title after a distribution moved to another destination",
  },
  movedNextStep: {
    defaultMessage:
      "Update the base URL in your apps. The previous URL keeps serving this release, but new releases go only to the new one. When every app is updated, delete the old files under Previous addresses.",
    id: "j8aU2V8p8N",
    description: "Tells what to do after a distribution moved",
  },
  noDestinations: {
    defaultMessage: "Add an S3 destination in workspace settings first.",
    id: "yqpBkM+Vj/",
    description: "Shown when there is nowhere to move a distribution to",
  },
  appChangesDescription: {
    defaultMessage:
      "Your apps need the new URL. Set the new base URL in every SDK and HTTP client, and release your apps. Until then, they stay on the release that is live now.",
    id: "Gqgg/knIB9",
    description: "Explains the app changes a move to another destination needs",
  },
  revokeWarning: {
    defaultMessage: "You can't turn it on again. To publish later, create a new distribution.",
    id: "C/Ns94u4xX",
    description: "Warning before a CDN distribution is revoked for good",
  },
  moveToPlaceholder: {
    defaultMessage: "Choose a destination",
    id: "ksMWynPi2q",
    description: "Empty value of the field for where a CDN distribution moves to",
  },
  moveToRequired: {
    defaultMessage: "Choose where to move it",
    id: "qpNqRp9QvV",
    description: "Error when a CDN distribution is moved without a destination",
  },
  rotate: {
    defaultMessage: "Rotate hash",
    id: "ObS0tdzBTB",
    description: "Button to mint a new public hash for a CDN distribution",
  },
  cachePurgeFailed: {
    defaultMessage:
      "Couldn't clear the CDN cache, so apps may get the previous files for up to an hour.",
    id: "YX9D5HtI+W",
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
  cancel: {
    defaultMessage: "Cancel",
    id: "EYGyoDkzHT",
    description: "Cancel button for the CDN distribution dialog",
  },
});
