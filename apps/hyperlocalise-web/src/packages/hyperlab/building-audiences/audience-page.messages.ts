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

export const audiencePageMessages = defineMessages({
  audiencesTitle: {
    defaultMessage: "Audiences",
    id: "HqRsGE2RWy",
    description: "Audiences list page title",
  },
  audienceNameLabel: {
    defaultMessage: "Name",
    id: "nhCef6BJRC",
    description: "Label for an audience name field",
  },
  audienceNamePlaceholder: {
    defaultMessage: "Visitors in Japan",
    id: "/6TXnaU0jG",
    description: "Placeholder for an audience name field",
  },
  audienceDescriptionLabel: {
    defaultMessage: "Note",
    id: "dMFejDlTkV",
    description: "Label for an audience description field",
  },
  audienceRulesTitle: {
    defaultMessage: "Who is in this group",
    id: "XYc39kK48R",
    description: "Heading for the audience rule builder",
  },
  everyone: {
    defaultMessage: "Everyone",
    id: "q5+p+DEFUr",
    description: "Shown for an audience without rules",
  },
  newAudienceTitle: {
    defaultMessage: "New audience",
    id: "JzdG5/YeTG",
    description: "Title of the page for creating an audience",
  },
  newAudienceIntro: {
    defaultMessage: "Every project in this workspace can use this audience.",
    id: "ZEqWiLBuqT",
    description: "Introduction on the page for creating an audience",
  },
  nameProblem: {
    defaultMessage: "Enter a name.",
    id: "+DLw9mNY68",
    description: "Error for an audience without a name",
  },
  fixProblems: {
    defaultMessage: "Fix the marked fields before saving.",
    id: "Zhun90o3i1",
    description: "Shown when an audience has rules that cannot be saved",
  },
  everyoneNote: {
    defaultMessage: "Without rules, every visitor matches this audience.",
    id: "LomURQZUKy",
    description: "Note when an audience has no rules",
  },
  createAudience: {
    defaultMessage: "Create audience",
    id: "NR/pdCD83B",
    description: "Saves a new audience",
  },
  reviewChanges: {
    defaultMessage: "Review changes",
    id: "OZIUT2OcUy",
    description: "Opens the review of an audience edit before it is saved",
  },
  viewDependencies: {
    defaultMessage: "View dependencies",
    id: "FEGPpHYFml",
    description: "Moves to the list of experiments that use an audience",
  },
  conflictTitle: {
    defaultMessage: "Someone else saved this audience while you were editing",
    id: "dyWr633tWI",
    description: "Title when an audience changed during an edit",
  },
  conflictBody: {
    defaultMessage: "Their rules: {rules}",
    id: "/ZNQopsXyW",
    description: "The rules someone else saved for an audience",
  },
  conflictUseTheirs: {
    defaultMessage: "Use their version",
    id: "vMRpAcsBJ+",
    description: "Drops the unsaved edit of an audience for the newer version",
  },
  conflictKeepMine: {
    defaultMessage: "Keep my edits",
    id: "FKK6Hq7TJU",
    description: "Keeps the unsaved edit of an audience to save over the newer version",
  },
  impactTitle: {
    defaultMessage: "Changes to this audience apply to every experiment that uses it.",
    id: "dWaLzODbbj",
    description: "First sentence of the notice above a shared audience in use",
  },
  impactRunning: {
    defaultMessage:
      "{count, plural, one {# running experiment changes} other {# running experiments change}} within a minute after you save.",
    id: "3dGTVvT45C",
    description: "How many running experiments an audience edit affects",
  },
  impactScheduled: {
    defaultMessage:
      "{count, plural, one {# scheduled experiment uses} other {# scheduled experiments use}} the new rules from the start.",
    id: "96aJ1+2yK4",
    description: "How many scheduled experiments an audience edit affects",
  },
  impactNone: {
    defaultMessage: "None of them runs or is scheduled now.",
    id: "2zdmGtQsj6",
    description: "Shown when an audience edit affects no running or scheduled experiment",
  },
  usedByTitle: {
    defaultMessage: "Used by",
    id: "Clj+ltlgUf",
    description: "Heading above the experiments that use a shared item",
  },
  usedByEmpty: {
    defaultMessage: "No experiment uses this audience yet.",
    id: "A4zzMcm4YV",
    description: "Shown when no experiment uses an audience",
  },
  viewOnly: {
    defaultMessage: "Ask an admin or localization manager to change this audience.",
    id: "w1Zn6CribS",
    description:
      "Follows 'View only.' under the title of an audience, for people who can't change it",
  },
});
