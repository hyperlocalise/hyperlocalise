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

/** Copy of the shared audience and flag libraries and their editors. */
export const hyperlabLibraryMessages = defineMessages({
  viewWorkspace: {
    defaultMessage: "Entire workspace",
    id: "INfNObIYYl",
    description: "View of a shared Hyperlab library with every item",
  },
  viewProject: {
    defaultMessage: "Used in this project",
    id: "5EBwexpXiT",
    description: "View of a shared Hyperlab library with items an experiment of this project uses",
  },
  viewUnused: {
    defaultMessage: "Unused",
    id: "tQqfinZdTT",
    description: "View of a shared Hyperlab library with items no experiment uses",
  },
  filterState: {
    defaultMessage: "Experiment status",
    id: "93CBe/pWdQ",
    description: "Filter of a Hyperlab library by the status of the experiments that use an item",
  },
  filterKind: {
    defaultMessage: "Type",
    id: "NXzeVvv+5F",
    description: "Filter and column of the Hyperlab flag library for the kind of flag",
  },
  filterSearch: {
    defaultMessage: "Search",
    id: "6DFNRt5PJL",
    description: "Label of the active search text in a Hyperlab library",
  },
  orderUpdated: {
    defaultMessage: "Last updated",
    id: "azE5b197kC",
    description: "Sort order of a Hyperlab library",
  },
  orderName: {
    defaultMessage: "Name",
    id: "MlzFgSQXbd",
    description: "Sort order of a Hyperlab library",
  },
  orderUsage: {
    defaultMessage: "Most used",
    id: "G0yJ8cBX7U",
    description: "Sort order of a Hyperlab library by number of experiments",
  },
  noMatches: {
    defaultMessage: "Nothing matches this view",
    id: "7YZ/ErJUBZ",
    description: "Shown when the filters of a Hyperlab library hide every item",
  },
  noMatchesHint: {
    defaultMessage: "Change the view, the filters or the search.",
    id: "HN0z2PXFAC",
    description: "Hint when the filters of a Hyperlab library hide every item",
  },
  clearFilters: {
    defaultMessage: "Clear filters",
    id: "JDJcjHKwSU",
    description: "Clears the filters of a Hyperlab library",
  },
  searchAudiences: {
    defaultMessage: "Search audiences",
    id: "6H2xSJUVPo",
    description: "Search field of the audience library",
  },
  searchFlags: {
    defaultMessage: "Search flags",
    id: "yPY0lkuYMc",
    description: "Search field of the flag library",
  },
  columnAudience: {
    defaultMessage: "Audience",
    id: "4lds4q0Az+",
    description: "Audience library column",
  },
  columnRules: {
    defaultMessage: "Rules",
    id: "w0M0FGfm7+",
    description: "Audience library column for who matches",
  },
  columnUsedBy: {
    defaultMessage: "Used by",
    id: "T/uYEge+vn",
    description: "Audience library column for the experiments that use it",
  },
  columnUpdated: {
    defaultMessage: "Last updated",
    id: "IYpwwMUbAR",
    description: "Hyperlab library column",
  },
  columnFlag: {
    defaultMessage: "Flag key",
    id: "88xzI23M4h",
    description: "Flag library column",
  },
  columnUse: {
    defaultMessage: "Experiment or value",
    id: "TARFQaA+3U",
    description: "Flag library column for the experiments that use a flag, or its always-on value",
  },
  everyone: {
    defaultMessage: "Everyone",
    id: "q5+p+DEFUr",
    description: "Shown for an audience without rules",
  },
  rulesAll: {
    defaultMessage: "{count, plural, one {# rule} other {# rules}} · Match all",
    id: "jJptCh29k6",
    description: "Number of rules of an audience that must all match",
  },
  rulesAny: {
    defaultMessage: "{count, plural, one {# rule} other {# rules}} · Match any",
    id: "P6oAaSbTRH",
    description: "Number of rules of an audience of which one must match",
  },
  rulesOne: {
    defaultMessage: "{count, plural, one {# rule} other {# rules}}",
    id: "XGhO3+fRXB",
    description: "Number of rules of an audience",
  },
  usedByExperiments: {
    defaultMessage: "{count, plural, one {# experiment} other {# experiments}}",
    id: "j1xZYCT3xV",
    description: "Number of experiments that use a shared item",
  },
  usedByProjects: {
    defaultMessage: "{count, plural, one {# project} other {# projects}}",
    id: "UEiURABsGj",
    description: "Number of projects whose experiments use a shared item",
  },
  usedByHidden: {
    defaultMessage: "Includes projects you cannot open",
    id: "ErKwW4NrUe",
    description: "Shown when projects the member has no access to use a shared item",
  },
  usedByNoProject: {
    defaultMessage: "No project linked",
    id: "KovaOjeeNp",
    description: "Shown when the experiments that use a shared item belong to no project",
  },
  unused: {
    defaultMessage: "Unused",
    id: "ZWhliAwTkR",
    description: "Shown for a shared audience that no experiment uses",
  },
  unassigned: {
    defaultMessage: "Unassigned",
    id: "zgFqWFQzeS",
    description: "Shown for an experiment flag that no experiment uses",
  },
  moreExperiments: {
    defaultMessage: "and {count, plural, one {# more experiment} other {# more experiments}}",
    id: "L+NZhgojid",
    description: "Shown after the first experiment that uses a flag",
  },
  noValue: {
    defaultMessage: "No value yet",
    id: "KZKkDQY5kN",
    description: "Shown for an always-on setting without a value",
  },
  audienceCount: {
    defaultMessage: "{count, plural, one {# audience} other {# audiences}}",
    id: "5Q1yvjJHBC",
    description: "Number of audiences in the library",
  },
  flagCount: {
    defaultMessage: "{count, plural, one {# flag} other {# flags}}",
    id: "TnrljoJQAO",
    description: "Number of flags in the library",
  },
  audienceNote: {
    defaultMessage: "Editing a shared audience changes targeting in every experiment that uses it.",
    id: "YxCP/IAiuh",
    description: "Note below the audience library",
  },
  manageKeys: {
    defaultMessage: "Manage Hyperlab API keys",
    id: "6GPx1JPJYH",
    description: "Link from the flag library to the Hyperlab API keys",
  },
  kindExperiment: {
    defaultMessage: "Experiment",
    id: "6bZQPnNUWF",
    description: "Badge of a flag used in experiments",
  },
  kindConfig: {
    defaultMessage: "Always-on setting",
    id: "FlQfVRMk5b",
    description: "Badge of a flag that always returns one JSON value",
  },
  workspaceBadge: {
    defaultMessage: "Workspace",
    id: "QDjT4jGHvt",
    description: "Badge of a page whose changes apply to the whole workspace",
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
  ruleNameProblem: {
    defaultMessage: "Enter the name of a visitor detail.",
    id: "4jAtfW8Yk0",
    description: "Error for an audience rule without an attribute name",
  },
  ruleValueProblem: {
    defaultMessage: "Enter a value.",
    id: "imdqdhiXeB",
    description: "Error for an audience rule without a value",
  },
  ruleNumberProblem: {
    defaultMessage: "Enter a number. This condition compares numbers only.",
    id: "RxiQoD37h0",
    description: "Error for an audience rule that needs a number",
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
  cancel: {
    defaultMessage: "Cancel",
    id: "lX+aFDS5eM",
    description: "Leaves an editor or closes a dialog",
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
  saveChanges: {
    defaultMessage: "Save changes",
    id: "rL1zVOJzb3",
    description: "Saves an edit",
  },
  saving: {
    defaultMessage: "Saving…",
    id: "uAC0YIWHX7",
    description: "Shown while an edit is being saved",
  },
  viewDependencies: {
    defaultMessage: "View dependencies",
    id: "FEGPpHYFml",
    description: "Moves to the list of experiments that use an audience",
  },
  audienceSaved: {
    defaultMessage: "Audience saved",
    id: "UPCNuot7Vo",
    description: "Confirmation after saving an audience",
  },
  audienceCreated: {
    defaultMessage: "Audience created",
    id: "dAemmaCxbA",
    description: "Confirmation after creating an audience",
  },
  saveFailedTitle: {
    defaultMessage: "Your changes were not saved",
    id: "ovTYrt1BSa",
    description: "Error title when a save failed",
  },
  saveFailed: {
    defaultMessage: "Check your connection and try again. What you entered is still here.",
    id: "9drCSbLUgg",
    description: "Error when a save failed",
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
    defaultMessage: "Changes to this audience apply to every experiment that uses it",
    id: "d0R0ehfDPb",
    description: "Title of the notice above a shared audience in use",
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
  columnExperiment: {
    defaultMessage: "Experiment",
    id: "WW+CeJvhdG",
    description: "Column with the name of an experiment",
  },
  columnVariants: {
    defaultMessage: "Applies to",
    id: "Z2d+Xg/yRu",
    description: "Column with the variants that use an audience",
  },
  columnProject: {
    defaultMessage: "Project",
    id: "Gzi/nANiPD",
    description: "Column with the projects of an experiment",
  },
  columnStatus: {
    defaultMessage: "Status",
    id: "SeVdq9X3/y",
    description: "Column with the status of an experiment",
  },
  wholeExperiment: {
    defaultMessage: "Every variant",
    id: "NwDByuus/s",
    description: "Shown when an experiment uses an audience for all variants",
  },
  hiddenProjects: {
    defaultMessage:
      "{count, plural, one {# project you cannot open} other {# projects you cannot open}}",
    id: "4ZUOH/QrL7",
    description: "Number of projects of an experiment the member has no access to",
  },
  noProject: {
    defaultMessage: "Not linked to a project",
    id: "dZoxPlNcRJ",
    description: "Shown for an experiment that belongs to no project",
  },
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
  testTitle: {
    defaultMessage: "Test a visitor",
    id: "5Wnn0hCwjl",
    description: "Heading of the audience preview",
  },
  testDescription: {
    defaultMessage:
      "Enter sample values to see whether a visitor matches. Leave a field empty when your app does not send it.",
    id: "7EDnM4RHIQ",
    description: "Description of the audience preview",
  },
  testRun: {
    defaultMessage: "Run test",
    id: "9Fc7lvcSdd",
    description: "Runs the audience preview",
  },
  testMatch: {
    defaultMessage: "Matches this audience",
    id: "t/5p4Bm7Mg",
    description: "Audience preview result",
  },
  testNoMatch: {
    defaultMessage: "Does not match this audience",
    id: "CIdSvtZY3G",
    description: "Audience preview result",
  },
  testPassed: {
    defaultMessage: "Passed: {rules}",
    id: "jEHUKEzI94",
    description: "Audience rules a sample visitor passed",
  },
  testFailed: {
    defaultMessage: "Not passed: {rules}",
    id: "r1EFFVz9BO",
    description: "Audience rules a sample visitor did not pass",
  },
  testInvalid: {
    defaultMessage: "Complete the rules first.",
    id: "yrypEH/dQD",
    description: "Shown when the audience preview cannot run because a rule is incomplete",
  },
  testNoRules: {
    defaultMessage: "There are no rules, so every visitor matches.",
    id: "+ByR8VXLCW",
    description: "Audience preview result without rules",
  },
  testNote: {
    defaultMessage: "This preview uses sample values. It does not start or change an experiment.",
    id: "+H7Vt8UG2w",
    description: "Note below the audience preview",
  },
  deleteAudience: {
    defaultMessage: "Delete audience",
    id: "FPeoaonnja",
    description: "Deletes an audience",
  },
  deleteFlag: {
    defaultMessage: "Delete flag",
    id: "Ty4ZKzHEhS",
    description: "Deletes a flag",
  },
  deleteTitle: {
    defaultMessage: "Delete {name}?",
    id: "fIA+AKdhvF",
    description: "Title of the confirmation for deleting a shared item",
  },
  deleteAudienceBody: {
    defaultMessage: "No experiment uses this audience. This cannot be undone.",
    id: "Cs6kaLwpNO",
    description: "Confirmation for deleting an audience",
  },
  deleteFlagBody: {
    defaultMessage:
      "Apps that still read this flag will get their own default. This cannot be undone.",
    id: "Ym+yCp2KKF",
    description: "Confirmation for deleting an experiment flag",
  },
  deleteConfigBody: {
    defaultMessage: "Apps will no longer receive this JSON value. This cannot be undone.",
    id: "DHfqO51M1D",
    description: "Confirmation for deleting an always-on setting",
  },
  deleteAudienceUsed: {
    defaultMessage:
      "Experiments use this audience. Pick another audience for them before you delete it.",
    id: "VmYv5/eD/X",
    description: "Text beside the delete button of an audience in use",
  },
  deleteFlagUsed: {
    defaultMessage:
      "Experiments use this flag. Remove it from their variants before you delete it.",
    id: "KnCF0lxmbU",
    description: "Text beside the delete button of a flag in use",
  },
  deleteUnusedAudience: {
    defaultMessage: "No experiment uses this audience.",
    id: "iYy7He8QAi",
    description: "Text beside the delete button of an unused audience",
  },
  deleteUnusedFlag: {
    defaultMessage: "No experiment uses this flag.",
    id: "+SShtVvVQE",
    description: "Text beside the delete button of an unused flag",
  },
  deleteConfigHint: {
    defaultMessage: "Apps will no longer receive this JSON value.",
    id: "j4GfJyGLYE",
    description: "Text beside the delete button of an always-on setting",
  },
  deleted: {
    defaultMessage: "{name} was deleted",
    id: "ZziKwHlvPR",
    description: "Confirmation after deleting a shared item",
  },
  deleting: {
    defaultMessage: "Deleting…",
    id: "3yv5S006Da",
    description: "Shown while a shared item is being deleted",
  },
  deleteFailedTitle: {
    defaultMessage: "Nothing was deleted",
    id: "9N37k8iRbn",
    description: "Error title when deleting a shared item failed",
  },
  deleteFailed: {
    defaultMessage: "Check your connection and try again.",
    id: "MOsGw6b0rW",
    description: "Error when deleting a shared item failed",
  },
  blockedTitle: {
    defaultMessage: "{name} is still in use",
    id: "5it37gyR69",
    description: "Title when a shared item cannot be deleted",
  },
  blockedAudience: {
    defaultMessage:
      "Open each experiment and pick another audience, or none. Without one, everyone can enter the experiment.",
    id: "4Vt7UGAZkY",
    description: "How to free an audience so it can be deleted",
  },
  blockedFlag: {
    defaultMessage:
      "Remove these assignments first. Drafts and archived experiments count, because they can run later.",
    id: "L3JDJm5acZ",
    description: "How to free a flag so it can be deleted",
  },
  reviewAssignments: {
    defaultMessage: "Review assignments",
    id: "SbRrCorkqv",
    description: "Closes the dialog and shows the assignments of a flag",
  },
  close: {
    defaultMessage: "Close",
    id: "eDMw4w5K4e",
    description: "Closes a dialog",
  },
  copyKey: {
    defaultMessage: "Copy flag key",
    id: "OzmENhIddU",
    description: "Copies the key of a flag",
  },
  copyJson: {
    defaultMessage: "Copy JSON",
    id: "AkJ9rmbD0Q",
    description: "Copies a JSON value",
  },
  copied: {
    defaultMessage: "Copied",
    id: "LUBxfPFwEU",
    description: "Confirmation after copying a flag key or value",
  },
  copyFailed: {
    defaultMessage: "Your browser blocked the copy.",
    id: "UkqM/j2qFp",
    description: "Error when copying a flag key or value failed",
  },
  description: {
    defaultMessage: "Description",
    id: "16+ugPlssq",
    description: "Label of the description field of a flag",
  },
  flagSaved: {
    defaultMessage: "Flag saved",
    id: "OHVjU7p4bo",
    description: "Confirmation after saving a flag",
  },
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
  addAssignmentTitle: {
    defaultMessage: "Add {flag} to a variant",
    id: "pFmSJolCC6",
    description: "Title of the dialog for adding a flag to a variant",
  },
  editAssignmentTitle: {
    defaultMessage: "Edit {variant}",
    id: "igXHbX5gOk",
    description: "Title of the dialog for editing a flag assignment",
  },
  assignmentImpactRunning: {
    defaultMessage: "{experiment} is running. Visitors get this change within a minute.",
    id: "D+YeLkGuaD",
    description: "Warning in the assignment dialog",
  },
  assignmentImpact: {
    defaultMessage: "This change applies to {experiment}.",
    id: "A6Z+LpOLnE",
    description: "Description of the assignment dialog",
  },
  pickExperiment: {
    defaultMessage: "Experiment",
    id: "OelBHPTmB9",
    description: "Label of the experiment field in the assignment dialog",
  },
  pickExperimentPlaceholder: {
    defaultMessage: "Choose an experiment",
    id: "Z/2eLMCgBV",
    description: "Placeholder of the experiment field in the assignment dialog",
  },
  pickVariant: {
    defaultMessage: "Variant",
    id: "yrRg877EBn",
    description:
      "Label of the variant field in the assignment dialog and column of the assignments table",
  },
  pickVariantPlaceholder: {
    defaultMessage: "Choose a variant",
    id: "IwdCK/Z3j5",
    description: "Placeholder of the variant field in the assignment dialog",
  },
  noFreeVariant: {
    defaultMessage: "Every variant of this experiment already has this flag.",
    id: "6+8nq3lfzV",
    description: "Shown when a flag is on every variant of the chosen experiment",
  },
  assignmentEnabled: {
    defaultMessage: "Turn the flag on for this variant",
    id: "uXJ1U1Mt/D",
    description: "Label of the switch in the assignment dialog",
  },
  assignmentValue: {
    defaultMessage: "JSON value",
    id: "EPjqpIFHuZ",
    description: "Label of the JSON field in the assignment dialog",
  },
  assignmentValueHint: {
    defaultMessage: "Optional. Apps get it with the flag.",
    id: "aWTc7VJymd",
    description: "Hint of the JSON field in the assignment dialog",
  },
  add: {
    defaultMessage: "Add",
    id: "gZFesxJdmA",
    description: "Saves a new flag assignment",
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
  removeTitle: {
    defaultMessage: "Remove {flag} from {variant}?",
    id: "hixBoR05Iw",
    description: "Title of the confirmation for removing a flag from a variant",
  },
  assignmentSaved: {
    defaultMessage: "Assignment saved",
    id: "kLD7rOd7c9",
    description: "Confirmation after saving a flag assignment",
  },
  assignmentRemoved: {
    defaultMessage: "Assignment removed",
    id: "QjAb4kQvqx",
    description: "Confirmation after removing a flag from a variant",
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
    id: "kr+Ar8nrql",
    description: "Assignments table column for whether the flag is on, and its value",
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
  jsonTitle: {
    defaultMessage: "JSON value",
    id: "P5bHJqgbmj",
    description: "Heading and label of the always-on JSON editor",
  },
  unsaved: {
    defaultMessage: "Unsaved changes",
    id: "kxvpcdem7k",
    description: "Badge of an editor with changes",
  },
  formatJson: {
    defaultMessage: "Format JSON",
    id: "j9wTqt0glV",
    description: "Lays out the JSON value again",
  },
  validJson: {
    defaultMessage: "Valid JSON",
    id: "0jKxnKHdk7",
    description: "Shown when the text in the JSON editor is valid",
  },
  invalidJson: {
    defaultMessage: "This is not valid JSON. Check quotes, commas and brackets.",
    id: "r+z2S00Khq",
    description: "Error for text that is not valid JSON",
  },
  duplicateKey: {
    defaultMessage: "The key {key} appears twice in the same object. Keep one of them.",
    id: "z0CsxHaTT3",
    description: "Error for a JSON object with a repeated key",
  },
  currentValue: {
    defaultMessage: "Current value: {value}",
    id: "g8bvX9b/IG",
    description: "The saved value of an always-on setting",
  },
  configNotice: {
    defaultMessage:
      "Saving updates the value returned to every app that reads this flag, within a minute. No experiment is required.",
    id: "2rqZDH2l5f",
    description: "Notice above the always-on JSON editor",
  },
  createFlagIntro: {
    defaultMessage: "Workspace flags can be used across projects.",
    id: "DjPOpHLFju",
    description: "Description of the dialog for creating a flag",
  },
  createFlagKeyHint: {
    defaultMessage: "Use a stable key. You cannot rename it later.",
    id: "pYxcwHBiNW",
    description: "Hint of the key field for a new flag",
  },
  flagKeyProblem: {
    defaultMessage: "Use lowercase letters, numbers, dots, dashes and underscores.",
    id: "EJmimlUKPa",
    description: "Error for a flag key with other characters",
  },
  createFlagFailed: {
    defaultMessage: "The flag was not created. Check your connection and try again.",
    id: "NRaCQ9eExF",
    description: "Error when creating a flag failed",
  },
});
