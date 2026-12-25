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

export const flagAssignmentsMessages = defineMessages({
  assignmentsTitle: {
    defaultMessage: "Variant assignments",
    id: "yf1TxKySy0",
    description: "Heading above the variants that turn a flag on",
  },
  assignmentsEmpty: {
    defaultMessage: "No experiment uses this flag yet. Add it to a variant to try it.",
    id: "80n9kDfufC",
    description: "Shown when no experiment uses a flag",
  },
  assignmentsNote: {
    defaultMessage: "Manage the traffic split and distribution assignments in the experiment.",
    id: "sMGgYvHKlq",
    description: "Note below the variant assignments of a flag",
  },
  overlap: {
    defaultMessage:
      "{count, plural, one {# experiment uses} other {# experiments use}} this flag at the same time. For a visitor in several of them, the newest experiment answers.",
    id: "U1oSRts408",
    description: "Warning when several running experiments use one flag",
  },
  addAssignment: {
    defaultMessage: "Add to a variant",
    id: "oYfU2Rwc3y",
    description: "Opens the dialog for adding a flag to a variant",
  },
  pickVariant: {
    defaultMessage: "Variant",
    id: "yrRg877EBn",
    description:
      "Label of the variant field in the assignment dialog and column of the assignments table",
  },
  edit: {
    defaultMessage: "Edit",
    id: "hhL2VIE+X0",
    description: "Opens a flag assignment",
  },
  editLabel: {
    defaultMessage: "Edit {variant} in {experiment}",
    id: "wxKazZcb8x",
    description: "Accessible name of the button that opens a flag assignment",
  },
  remove: {
    defaultMessage: "Remove",
    id: "dwPWN9MyHx",
    description: "Removes a flag from a variant",
  },
  removeLabel: {
    defaultMessage: "Remove from {variant} in {experiment}",
    id: "hQLpKm3EJJ",
    description: "Accessible name of the button that removes a flag from a variant",
  },
  everyoneAudience: {
    defaultMessage: "Everyone",
    id: "dpkguynQ6u",
    description: "Audience of an experiment without a shared audience",
  },
  columnTraffic: {
    defaultMessage: "Traffic",
    id: "rR+FR2iUS/",
    description: "Assignments table column for the share of visitors",
  },
  columnDistribution: {
    defaultMessage: "Distribution",
    id: "1EHxvj2q3F",
    description: "Assignments table column for the linked distribution",
  },
  columnBranch: {
    defaultMessage: "Branch",
    id: "gOPWwfYNLw",
    description: "Assignments table column for the branch of the linked distribution",
  },
  columnRelease: {
    defaultMessage: "Release",
    id: "A9xe5Mej60",
    description: "Assignments table column for the live release of the linked distribution",
  },
  columnFlagValue: {
    defaultMessage: "Flag",
    id: "zPlZ0vsV3y",
    description: "Assignments table column and dialog row for whether the flag is on",
  },
  columnActions: {
    defaultMessage: "Actions",
    id: "0BezWTBnZb",
    description: "Accessible heading of the column with row actions",
  },
  flagOn: {
    defaultMessage: "On",
    id: "d3aVOwffm3",
    description: "The flag is on for a variant",
  },
  flagOff: {
    defaultMessage: "Off",
    id: "uUMp7XZHHg",
    description: "The flag is off for a variant",
  },
  control: {
    defaultMessage: "Control",
    id: "gel0p9+GHt",
    description: "Marks the variant visitors get today",
  },
  hiddenDistribution: {
    defaultMessage: "In a project you cannot open",
    id: "O78ShmFn62",
    description: "Shown when the member has no access to the linked distribution",
  },
  noDistribution: {
    defaultMessage: "None",
    id: "D3YLx8K+b7",
    description: "Shown when a variant links no distribution",
  },
  unreleased: {
    defaultMessage: "Not released",
    id: "FhrEOjAkcv",
    description: "Shown when the linked distribution has no release",
  },
});
