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

export const audienceReviewDialogMessages = defineMessages({
  confirmTitle: {
    defaultMessage: "Update {name}?",
    id: "HANNWIJZt/",
    description: "Title of the review before saving a shared audience",
  },
  confirmDescription: {
    defaultMessage:
      "The new rules decide who enters these experiments within a minute after you update.",
    id: "TS3f/VZUVX",
    description: "Description of the review before saving a shared audience",
  },
  currentRules: {
    defaultMessage: "Current rules",
    id: "GnbGeW3YiT",
    description: "Heading above the saved rules of an audience",
  },
  proposedRules: {
    defaultMessage: "Proposed rules",
    id: "rKh3F2YHt4",
    description: "Heading above the edited rules of an audience",
  },
  confirmRunning: {
    defaultMessage: "Running now",
    id: "IUR9Rstahc",
    description: "Heading above running experiments an edit affects at once",
  },
  confirmLater: {
    defaultMessage: "Use the new rules when they start",
    id: "3mWKEP9uqx",
    description: "Heading above experiments that have not started and an edit affects later",
  },
  confirmPast: {
    defaultMessage: "Ended or archived",
    id: "r3C5f9kOYR",
    description: "Heading above experiments that no longer run",
  },
  confirmButton: {
    defaultMessage: "Update audience",
    id: "DyPxKBU6Xv",
    description: "Saves the reviewed audience edit",
  },
  usageChanged: {
    defaultMessage: "The experiments that use this audience changed. Review the updated list.",
    id: "/2QZ+v3EdD",
    description: "Shown when an experiment started or stopped using an audience during a review",
  },
});
