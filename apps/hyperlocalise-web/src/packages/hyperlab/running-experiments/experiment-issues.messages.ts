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

export const experimentIssuesMessages = defineMessages({
  issueNoControl: {
    defaultMessage: "Choose one version as the control.",
    id: "pJr0RF7r05",
    description: "Problem with an experiment",
  },
  issueSplitTotal: {
    defaultMessage: "The version shares do not add up to 100%.",
    id: "e/dQXibbxX",
    description: "Problem with an experiment",
  },
  issueEndedSchedule: {
    defaultMessage: "The end time has passed. Choose a later one.",
    id: "WPA86pPyZr",
    description: "Problem with an experiment",
  },
  issueNoEnabledFlag: {
    defaultMessage: "No flag is turned on, so visitors would see no change.",
    id: "isiwStBoMk",
    description: "Problem with an experiment",
  },
  issueVariantWithoutFlag: {
    defaultMessage: "{variant} has no flags and no content.",
    id: "UnRbf9593U",
    description: "Problem with a version",
  },
  issuePackWithoutFlag: {
    defaultMessage:
      "{variant} links {distribution} but has no flag turned on. Your site finds the content through a flag.",
    id: "QOR7T+/QJy",
    description: "Problem with a version",
  },
  issuePackRevoked: {
    defaultMessage:
      "{distribution}, linked to {variant}, has been revoked. Link another distribution.",
    id: "48wHx68sjA",
    description: "Problem with a version",
  },
  issuePackUnpublished: {
    defaultMessage: "{distribution}, linked to {variant}, has no release yet. Publish it first.",
    id: "YRgqeaS3H3",
    description: "Problem with a version",
  },
  issuePackFormat: {
    defaultMessage:
      "The linked distributions use different file formats, so one app cannot read them all.",
    id: "SZW3fyF6I3",
    description: "Problem with an experiment",
  },
  issuePackLocales: {
    defaultMessage:
      "{distribution}, linked to {variant}, has no {locales}. Those visitors see your app's built-in text.",
    id: "Zxzi5Pzinc",
    description: "Note about a version. locales is a list of languages",
  },
  issueFlagConflict: {
    defaultMessage:
      "{flag} is also used by {experiment} at the same time. The newer experiment answers first.",
    id: "KrWmuDtNjn",
    description: "Note about an experiment",
  },
  issuesBlocking: {
    defaultMessage: "Fix these before it can run",
    id: "tlq01wvccV",
    description: "Heading above problems that stop an experiment from running",
  },
  issuesWarning: {
    defaultMessage: "Check these first",
    id: "MRkRtH8W0b",
    description: "Heading above notes that do not stop the experiment",
  },
});
