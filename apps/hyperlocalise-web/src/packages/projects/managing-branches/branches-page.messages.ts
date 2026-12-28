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
  nameLabel: {
    defaultMessage: "Name",
    id: "uxXHx7U2bb",
    description: "Label for the new branch name field",
  },
  titleLabel: {
    defaultMessage: "Title",
    id: "LylArQJxxy",
    description: "Label for the optional title of a version branch",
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
    defaultMessage: "Merge {name} into {parent}",
    id: "Q+ZQC0VbpZ",
    description: "Dialog title when merging a version branch into the branch it was copied from",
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
  mergeConflictsUseBase: {
    defaultMessage:
      "{count, plural, one {# string changed on both branches. It keeps {parent}'s text.} other {# strings changed on both branches. They keep {parent}'s text.}}",
    id: "cgUcgThrKJ",
    description: "Warning before a merge that keeps the parent branch where both changed a string",
  },
  mergeConflictsUseBranch: {
    defaultMessage:
      "{count, plural, one {# string changed on both branches. It gets {name}'s text.} other {# strings changed on both branches. They get {name}'s text.}}",
    id: "i7fJFsjuCQ",
    description: "Warning before a merge that keeps this branch where both changed a string",
  },
  mergeUseBranch: {
    defaultMessage: "Keep {name}'s text",
    id: "2WSHTvNu9R",
    description:
      "Merge choice that keeps the text of the branch where both branches changed a string",
  },
  mergeUseBase: {
    defaultMessage: "Keep {name}'s text",
    id: "Ds75nuhxQ5",
    description:
      "Merge choice that keeps the text of the branch merged into where both branches changed a string",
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
    defaultMessage: "Only what changed on this branch is merged. Newer work on {parent} stays.",
    id: "73GoEZCrgs",
    description: "Explains what merging a version branch writes onto its parent",
  },
  mergePropagateRemovals: {
    defaultMessage: "Hide them on {parent} too",
    id: "W/vJBy2SpI",
    description:
      "Checkbox in the merge dialog that hides, on the parent, strings removed on the branch",
  },
  syncTitle: {
    defaultMessage: "Sync {name} from {parent}?",
    id: "QviSf8pniZ",
    description: "Title of the dialog confirming a version branch sync from its parent",
  },
  syncDescription: {
    defaultMessage:
      "New strings and changes from {parent} come in. What was changed on this branch stays.",
    id: "S1vs8SSwMu",
    description: "Explains what syncing a version branch from its parent does",
  },
  syncing: {
    defaultMessage: "Syncing the branch",
    id: "lHHX5ly1+s",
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
  loadFailed: {
    defaultMessage: "Couldn't load the branches",
    id: "LhtWU0DUKQ",
    description: "Error when version branches fail to load",
  },
  empty: {
    defaultMessage: "No branches yet",
    id: "WResWJ0pGb",
    description: "Title of the Branches page before the default branch is created",
  },
  providerUnavailable: {
    defaultMessage:
      "The TMS this project comes from keeps its own branches. Version branches are for projects made here.",
    id: "EIT3HShmzM",
    description: "Under the title of the Branches page of a connected TMS project",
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
  newBranch: {
    defaultMessage: "New branch",
    id: "rc2zAlgCBr",
    description: "Button and dialog title for making a version branch",
  },
  newDescription: {
    defaultMessage:
      "Copies files, strings and translations, so the work stays apart until you merge it.",
    id: "+jRhxvgvVu",
    description: "Under the title of the dialog that makes a version branch",
  },
  namePlaceholder: {
    defaultMessage: "feature/checkout",
    id: "1R480GTc/f",
    description: "Example of a branch name in the empty name field. Keep it in Latin letters",
  },
  titlePlaceholder: {
    defaultMessage: "Add a title people will recognise…",
    id: "4M7ZhYArxX",
    description: "Placeholder of the optional title of a new version branch",
  },
  nameRequired: {
    defaultMessage: "Enter a name.",
    id: "Ol5lM+JR1o",
    description: "Error under the name of a new version branch when it is empty",
  },
  nameInvalid: {
    defaultMessage:
      "Use letters, numbers, dots, dashes, underscores and single slashes. Start and end with a letter, number or underscore.",
    id: "fmgMN7/U8X",
    description: "Error under the name of a new version branch when it has other characters",
  },
  nameTaken: {
    defaultMessage: "A branch with this name is already open.",
    id: "B+WUu1Od9u",
    description: "Error under the name of a new version branch when another one has it",
  },
  fromBranch: {
    defaultMessage: "From {name}",
    id: "iKTnBt4Szq",
    description: "Value of the field that says which branch a new one is copied from",
  },
  fromSearch: {
    defaultMessage: "Copy from…",
    id: "9iwmLr8cpX",
    description: "Search field of the list of branches to copy from",
  },
  copiesCounts: {
    defaultMessage: "Copies {files} and {strings}",
    id: "sNufyY7QBn",
    description:
      "Beside the buttons of the dialog that makes a version branch, such as Copies 12 files and 86 strings",
  },
  fileCount: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "zu/6Jr8Gum",
    description: "Number of files that a new version branch copies",
  },
  stringCount: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "S7lSTZhAEO",
    description: "Number of strings that a new version branch copies",
  },
  emptyDescription: {
    defaultMessage: "The first one, main, is made with the project.",
    id: "uMI+ZfznoB",
    description: "Under the title of the Branches page before the default branch is created",
  },
  providerTitle: {
    defaultMessage: "Branches live in your TMS",
    id: "vCOKVlvUi/",
    description: "Title of the Branches page of a connected TMS project",
  },
  tableLabel: {
    defaultMessage: "Branches",
    id: "bOk732vYcS",
    description: "Name of the table of version branches, for screen readers",
  },
  searchLabel: {
    defaultMessage: "Search branches",
    id: "MEUeQYify0",
    description: "Name and placeholder of the search field of the Branches page",
  },
  viewLabel: {
    defaultMessage: "Show",
    id: "vtsvWZwmL+",
    description: "Name of the choice between all, open and merged branches, for screen readers",
  },
  viewAll: {
    defaultMessage: "All",
    id: "8sEhJR0llq",
    description: "Choice that shows open and merged version branches",
  },
  viewOpen: {
    defaultMessage: "Open",
    id: "lYedkqHhe/",
    description: "Choice that shows only version branches that are not merged",
  },
  viewMerged: {
    defaultMessage: "Merged",
    id: "xoZFQAtMuQ",
    description: "Choice that shows only merged version branches",
  },
  statusOpen: {
    defaultMessage: "Open",
    id: "rVNcCH+TSQ",
    description: "Status of a version branch that is not merged",
  },
  columnName: {
    defaultMessage: "Branch",
    id: "ZRvIUMNlwj",
    description: "Heading of the column with the names of version branches",
  },
  columnStatus: {
    defaultMessage: "Status",
    id: "CdV/Oh7mLW",
    description: "Heading of the column that says if a version branch is open or merged",
  },
  columnFrom: {
    defaultMessage: "Copied from",
    id: "4Sho4ll5cj",
    description: "Heading of the column that names the branch a version branch was made from",
  },
  columnMadeBy: {
    defaultMessage: "Made by",
    id: "3N/HCqMyzH",
    description: "Heading of the column with the person who made a version branch",
  },
  columnFiles: {
    defaultMessage: "Files",
    id: "QXOfScVjEA",
    description: "Heading of the column with the number of files on a version branch",
  },
  columnStrings: {
    defaultMessage: "Strings",
    id: "Iu16NawFA3",
    description: "Heading of the column with the number of strings on a version branch",
  },
  columnSynced: {
    defaultMessage: "Last synced",
    id: "pKtf2MZlQE",
    description: "Heading of the column with the time a version branch last took in its parent",
  },
  columnActions: {
    defaultMessage: "Actions",
    id: "cstF/dOpd/",
    description: "Heading of the column with the buttons of a version branch, for screen readers",
  },
  neverSynced: {
    defaultMessage: "Not synced yet",
    id: "1/P6VuDId4",
    description: "In the Last synced column of a version branch that never took in its parent",
  },
  notCopied: {
    defaultMessage: "Not copied from a branch",
    id: "PA12V+qja8",
    description: "For screen readers, in the Copied from column of the default branch",
  },
  makerUnknown: {
    defaultMessage: "Nobody named",
    id: "uZ51w8I00W",
    description: "For screen readers, in the Made by column when the person is not known",
  },
  openChildren: {
    defaultMessage: "Merge or delete {names} first",
    id: "OWI5Hn5bs/",
    description: "Why a version branch can not be merged: these branches were made from it",
  },
  openChildrenShort: {
    defaultMessage: "Has open branches",
    id: "XLEV8qYjM7",
    description:
      "At the end of a menu item that can not be used, because other branches were made from this one",
  },
  rowMenu: {
    defaultMessage: "Actions for {name}",
    id: "ha44sx76eO",
    description: "Name of the menu of a version branch, for screen readers",
  },
  openFiles: {
    defaultMessage: "Open files",
    id: "HZ8DskmfbG",
    description: "Menu item that opens the Files page on this version branch",
  },
  newFrom: {
    defaultMessage: "New branch from {name}",
    id: "zfHag31Tiw",
    description: "Menu item that makes a version branch as a copy of this one",
  },
  syncFrom: {
    defaultMessage: "Sync from {name}",
    id: "Ue8ROdPGin",
    description: "Menu item that brings the changes of the parent branch into this one",
  },
  mergeInto: {
    defaultMessage: "Merge into {name}",
    id: "Z5997L1QKx",
    description: "Menu item that merges this version branch into its parent",
  },
  editTitle: {
    defaultMessage: "Edit title",
    id: "BwLEH4bnOS",
    description: "Menu item that changes the title of a version branch",
  },
  protect: {
    defaultMessage: "Protect",
    id: "/sDPc4Wsu7",
    description: "Menu item that blocks changes to the files of a version branch",
  },
  stopProtecting: {
    defaultMessage: "Stop protecting",
    id: "/xXCqL6CYs",
    description: "Menu item that allows changes to the files of a version branch again",
  },
  copyName: {
    defaultMessage: "Copy name",
    id: "SiB4nC/wyi",
    description: "Menu item that copies the name of a version branch, which the CLI and API use",
  },
  copied: {
    defaultMessage: "Copied",
    id: "wWc7DMB8Wl",
    description: "Shown for two seconds in the row of a version branch after its name was copied",
  },
  deleteBranch: {
    defaultMessage: "Delete",
    id: "wTDDe0/HkO",
    description: "Menu item that asks to delete a version branch",
  },
  titleTitle: {
    defaultMessage: "Title of {name}",
    id: "1KswgW+J43",
    description: "Title of the dialog that changes the title of a version branch",
  },
  titleDescription: {
    defaultMessage: "People see the title instead of the name. Leave it empty to show the name.",
    id: "y0Zn+ZgYA8",
    description: "Under the title of the dialog that changes the title of a version branch",
  },
  saveTitle: {
    defaultMessage: "Save",
    id: "l1d/Xmgl3q",
    description: "Button that saves the title of a version branch",
  },
  titleFailed: {
    defaultMessage: "Couldn't save the title",
    id: "FXSz0PQise",
    description:
      "Title of the message in the dialog when the title of a version branch was not saved",
  },
  mergeNoChanges: {
    defaultMessage: "Nothing changed yet",
    id: "0TPxaLRcxe",
    description: "In the merge dialog when the version branch has no changes",
  },
  mergeRemovedRow: {
    defaultMessage: "Removed",
    id: "42X7iuWW0F",
    description: "Label of the choice to hide strings on the parent that this branch removed",
  },
  previewFailed: {
    defaultMessage: "Couldn't load the changes",
    id: "xlk9FRSaoK",
    description: "Title of the message in the merge dialog when the changes did not load",
  },
  tryAgain: {
    defaultMessage: "Try again",
    id: "t69zqPg6vs",
    description: "Button that loads the changes of a version branch again",
  },
  viewOnly: {
    defaultMessage:
      "Ask an admin, a localization manager or a developer to make or merge branches.",
    id: "/ztv/AY3ab",
    description: "After View only, on the Branches page for people who may not change branches",
  },
  mergeNone: {
    defaultMessage: "None",
    id: "mVIIxgnHWt",
    description: "Beside Conflicts or Removed in the merge dialog when there are no such strings",
  },
  mergeNothingInConflict: {
    defaultMessage: "No string changed on both branches.",
    id: "q08tyMl1gA",
    description: "Said in the merge dialog, with a green check, when the merge has no conflicts",
  },
  mergeComparing: {
    defaultMessage: "Comparing with {parent}",
    id: "X+QbEFjB1U",
    description: "Said in the merge dialog while it counts what changed on the branch",
  },
  openChildrenMany: {
    defaultMessage:
      "Merge or delete the {count, plural, one {# branch} other {# branches}} made from it first",
    id: "CeHr8tcEW5",
    description:
      "Why a version branch can not be merged, when more than three branches were made from it",
  },
  protectedHint: {
    defaultMessage: "Nobody can upload or edit here until someone stops protecting it.",
    id: "KijQqhXtwn",
    description: "Shown when people point at the Protected badge of a version branch",
  },
});
