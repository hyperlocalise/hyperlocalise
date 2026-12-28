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

export const branchesPageMessages = defineMessages({
  title: {
    defaultMessage: "Branches",
    id: "rIMg0qblB4",
    description: "Page heading for native project version branches",
  },
  description: {
    defaultMessage:
      "Version branches copy files and strings. Sync from the parent, then merge when the work is ready.",
    id: "WJlozROrx5",
    description: "Page description for native project version branches",
  },
  nameLabel: {
    defaultMessage: "Name",
    id: "uxXHx7U2bb",
    description: "Label for the new branch name field",
  },
  titleLabel: {
    defaultMessage: "Title",
    id: "Xq0jiOG2eY",
    description: "Label for the optional branch title field",
  },
  baseLabel: {
    defaultMessage: "Copy from",
    id: "PVGWkq3I0n",
    description: "Label for the branch to clone from",
  },
  createAction: {
    defaultMessage: "Create branch",
    id: "fGJUuFZlem",
    description: "Button that creates a native version branch",
  },
  creating: {
    defaultMessage: "Creating the branch",
    id: "bJMtdZQ+ZF",
    description: "Shown under the form while a version branch is being created",
  },
  creatingSlow: {
    defaultMessage:
      "Large branches take a few minutes. You can leave this page, and the branch will still be created.",
    id: "C0Knp0/x5N",
    description: "Shown under the form when creating a version branch takes over ten seconds",
  },
  defaultBadge: {
    defaultMessage: "Default",
    id: "LGcKkLmwVD",
    description: "Badge on the default native version branch",
  },
  protectedBadge: {
    defaultMessage: "Protected",
    id: "01DpQsWZLJ",
    description: "Badge on a protected native version branch",
  },
  synced: {
    defaultMessage: "Synced",
    id: "Ou6FACzw1T",
    description: "Shown for two seconds in the row of a version branch after it was synced",
  },
  mergedBadge: {
    defaultMessage: "Merged",
    id: "r5eYlj7f/E",
    description: "Badge on a merged native version branch",
  },
  fileCount: {
    defaultMessage: "{fileCount, plural, one {# file} other {# files}}",
    id: "lbkT+Biigf",
    description: "File count for a version branch",
  },
  keyCount: {
    defaultMessage: "{keyCount, plural, one {# key} other {# keys}}",
    id: "ajcBcq8Pv2",
    description: "Key count for a version branch",
  },
  protectLabel: {
    defaultMessage: "Protect",
    id: "nQ1pOfqJLC",
    description: "Switch label that blocks writes to a version branch",
  },
  syncAction: {
    defaultMessage: "Sync",
    id: "5gRvyUpYhK",
    description: "Button that copies parent branch changes into this branch",
  },
  mergeAction: {
    defaultMessage: "Merge",
    id: "hNZqDH0mYu",
    description: "Button that merges this branch into its parent",
  },
  deleteAction: {
    defaultMessage: "Delete",
    id: "7x2pJbn0qz",
    description: "Button that deletes a version branch",
  },
  deleteTitle: {
    defaultMessage: "Delete {name}?",
    id: "k43cgN68YP",
    description: "Title of the dialog that confirms deleting a version branch",
  },
  deleteDescription: {
    defaultMessage:
      "Its files, strings, translations and screenshots go with it. Other branches stay as they are.",
    id: "Z8QsQrGdXV",
    description: "Body of the dialog that confirms deleting a version branch",
  },
  confirmDelete: {
    defaultMessage: "Delete branch",
    id: "xzS0EVa25Y",
    description: "Button that confirms deleting a version branch",
  },
  mergeTitle: {
    defaultMessage: "Merge {name}",
    id: "URfWRxMM/2",
    description: "Dialog title when merging a version branch",
  },
  mergeChanges: {
    defaultMessage: "Changes",
    id: "Ke2gqI23MX",
    description: "Label of the counts of added, changed and conflicted strings before a merge",
  },
  mergeStrategyRow: {
    defaultMessage: "Conflicts",
    id: "eU7/IuQsO3",
    description: "Label of the choice of which side to keep where both branches changed a string",
  },
  mergeRemovedRow: {
    defaultMessage: "Removed strings",
    id: "HnfRejBj3G",
    description: "Label of the choice to hide strings on the parent that this branch removed",
  },
  mergeConflictsUseBase: {
    defaultMessage:
      "{count, plural, one {# string changed on both branches. The parent's version stays.} other {# strings changed on both branches. The parent's versions stay.}}",
    id: "ORB3+W79Cb",
    description: "Warning before a merge that keeps the parent branch where both changed a string",
  },
  mergeConflictsUseBranch: {
    defaultMessage:
      "{count, plural, one {# string changed on both branches. This branch replaces the parent's version.} other {# strings changed on both branches. This branch replaces the parent's versions.}}",
    id: "KAH7Qg+OLV",
    description: "Warning before a merge that keeps this branch where both changed a string",
  },
  mergeUseBranch: {
    defaultMessage: "Keep this branch on conflicts",
    id: "Py1OVLFXEL",
    description: "Merge strategy that prefers the source branch",
  },
  mergeUseBase: {
    defaultMessage: "Keep the parent on conflicts",
    id: "/Lmba3WEqR",
    description: "Merge strategy that prefers the parent branch",
  },
  mergeStrategyLabel: {
    defaultMessage: "Which side to keep on conflicts",
    id: "PMq+03kHdX",
    description:
      "Accessible name of the select in the merge dialog that chooses the branch or its parent",
  },
  mergeAdded: {
    defaultMessage: "{added, plural, one {# added} other {# added}}",
    id: "bK4Ihz8eud",
    description: "Count of keys added when merging a version branch",
  },
  mergeChanged: {
    defaultMessage: "{changed, plural, one {# changed} other {# changed}}",
    id: "4axUCv8KyM",
    description: "Count of keys changed when merging a version branch",
  },
  mergeRemoved: {
    defaultMessage: "{removed, plural, one {# removed} other {# removed}}",
    id: "5FxNJckzXJ",
    description: "Count of keys removed on a version branch that its parent still has",
  },
  mergeKeepsNewerWork: {
    defaultMessage:
      "Only what changed on this branch is merged. Translations and approvals changed on the parent since are kept; a string changed on both is a conflict.",
    id: "Y+GGq4mrCj",
    description: "Explains what merging a version branch writes onto its parent",
  },
  mergePropagateRemovals: {
    defaultMessage: "Hide strings removed on this branch",
    id: "5LV4Vke4zV",
    description:
      "Switch in the merge dialog that hides, on the parent, strings removed on the branch",
  },
  syncTitle: {
    defaultMessage: "Sync {name} from its parent?",
    id: "ybn9tmWoQP",
    description: "Title of the dialog confirming a version branch sync from its parent",
  },
  syncDescription: {
    defaultMessage:
      "New strings and the parent's changes come into this branch. Translations and approvals changed on this branch are kept.",
    id: "TWUssKY/wc",
    description: "Explains what syncing a version branch from its parent does",
  },
  syncing: {
    defaultMessage: "Syncing {name}",
    id: "nJt7lBFhEv",
    description: "Shown in the sync confirmation while a version branch is synced from its parent",
  },
  syncingSlow: {
    defaultMessage:
      "A large branch can take a few minutes. Keep this page open to see when it is done.",
    id: "jOyovcZsH6",
    description: "Shown when syncing a version branch takes longer than ten seconds",
  },
  confirmSync: {
    defaultMessage: "Sync",
    id: "gOP3zODMVy",
    description: "Button that confirms syncing a version branch from its parent",
  },
  mergeConflicted: {
    defaultMessage: "{conflicted, plural, one {# conflicted} other {# conflicted}}",
    id: "25lMTlAxGm",
    description: "Count of conflicting keys when merging a version branch",
  },
  confirmMerge: {
    defaultMessage: "Merge branch",
    id: "td2ZBe1oRB",
    description: "Confirm button in the merge dialog",
  },
  merging: {
    defaultMessage: "Merging the branch",
    id: "gwPt4pmpQq",
    description: "Shown in the merge dialog while a version branch is being merged",
  },
  mergingSlow: {
    defaultMessage:
      "Large branches take a few minutes. You can leave this page, and the merge will still finish.",
    id: "dZVw/7kz1i",
    description: "Shown in the merge dialog when merging a version branch takes over ten seconds",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "k6O7Ly9fi8",
    description: "Cancel button in the merge dialog",
  },
  loadFailed: {
    defaultMessage: "Couldn't load branches.",
    id: "6LMwEDjuvB",
    description: "Error when version branches fail to load",
  },
  empty: {
    defaultMessage: "This project has no version branches yet.",
    id: "1vB/i99O9s",
    description: "Empty state before the default branch is created",
  },
  providerUnavailable: {
    defaultMessage: "Version branches are available on native projects.",
    id: "bJhCJCWUxf",
    description: "Message when opening branches on a connected TMS project",
  },
  createFailed: {
    defaultMessage: "Couldn't create the branch",
    id: "2hSLY/rjoV",
    description: "Title of the message under the form when a project branch was not created",
  },
  protectFailed: {
    defaultMessage: "Couldn't change the protection",
    id: "dchNi2EEKt",
    description:
      "Title of the message in a branch row when protecting it or taking its protection away failed",
  },
  syncFailed: {
    defaultMessage: "Couldn't sync the branch",
    id: "ON0wbYd2Fu",
    description:
      "Shown in the sync confirmation when a project branch was not synced from its parent",
  },
  mergeFailed: {
    defaultMessage: "Couldn't merge the branch",
    id: "gv5yhpVaj8",
    description: "Title of the message in the merge dialog when a project branch was not merged",
  },
  deleteFailed: {
    defaultMessage: "Couldn't delete the branch",
    id: "c0bdMrobd9",
    description: "Shown in the delete confirmation when a project branch was not deleted",
  },
});
