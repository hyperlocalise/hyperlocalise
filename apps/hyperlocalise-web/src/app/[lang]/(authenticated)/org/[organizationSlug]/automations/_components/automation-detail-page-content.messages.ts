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

export const automationDetailPageContentMessages = defineMessages({
  updateSuccess: {
    defaultMessage: "Automation updated",
    id: "TqKPfOkj7i",
    description: "Toast when a workspace automation is saved successfully",
  },
  updateError: {
    defaultMessage: "Unable to save automation right now",
    id: "YzNLnailQi",
    description: "Toast when saving a workspace automation fails",
  },
  updateConflictTitle: {
    defaultMessage: "Your changes were not saved",
    id: "oaZs73E6ud",
    description:
      "Toast title when saving an automation that another person changed after it was opened",
  },
  updateConflictDescription: {
    defaultMessage:
      "Someone else changed this automation while you were editing it. The form now shows their version. Undo brings your changes back.",
    id: "dtdnbgTLdd",
    description:
      "Toast description when saving an automation that another person changed after it was opened",
  },
  runQueued: {
    defaultMessage: "Manual run queued",
    id: "pMNkzc+47V",
    description: "Toast when a manual automation run is queued successfully",
  },
  runError: {
    defaultMessage: "Unable to queue a manual run right now",
    id: "6zAmu9E3FT",
    description: "Toast when queueing a manual automation run fails",
  },
  sourceFilesQueued: {
    defaultMessage:
      "{queued, plural, =0 {No automation runs queued} one {# automation run queued} other {# automation runs queued}}",
    id: "Z9/shXBMll",
    description: "Toast after existing source files are selected for automation runs",
  },
  sourceFilesRunError: {
    defaultMessage: "Unable to run the automation for the selected files",
    id: "AM12LbMoJG",
    description: "Toast when the automation cannot run for selected source files",
  },
  loading: {
    defaultMessage: "Loading automation...",
    id: "YGyu9mb0BB",
    description: "Loading state while an automation detail page is fetching",
  },
  loadFailed: {
    defaultMessage: "Could not load this automation.",
    id: "Vnwufq/GzB",
    description: "Shown on an automation detail page when the automation fails to load",
  },
  loadFailedNotFound: {
    defaultMessage: "This automation does not exist or you cannot open it.",
    id: "5PlJwiMwv6",
    description:
      "Shown on an automation detail page when the automation is missing or not visible to the person",
  },
  retryLoad: {
    defaultMessage: "Try again",
    id: "WphJEETLKL",
    description: "Button that loads an automation again after it failed to load",
  },
  runNow: {
    defaultMessage: "Run now",
    id: "P5eC/nlEOZ",
    description: "Button to queue a manual automation run",
  },
  runUnsavedTitle: {
    defaultMessage: "You have unsaved changes",
    id: "++7FbawqhB",
    description:
      "Title of the dialog shown when a run is started while the automation has unsaved changes",
  },
  runUnsavedDescription: {
    defaultMessage:
      "A run uses the automation as it was last saved. Save your changes to run with them, or discard them and run the saved automation.",
    id: "zpXEO84HvX",
    description:
      "Body of the dialog shown when a run is started while the automation has unsaved changes",
  },
  runUnsavedCancel: {
    defaultMessage: "Cancel",
    id: "moIVxRz2ih",
    description:
      "Button that closes the unsaved changes run dialog without running or changing anything",
  },
  discardAndRun: {
    defaultMessage: "Discard changes and run",
    id: "loFFcMBn8p",
    description: "Button that throws away the unsaved automation changes and then queues a run",
  },
  saveAndRun: {
    defaultMessage: "Save and run",
    id: "efAi5lrO4s",
    description: "Button that saves the unsaved automation changes and then queues a run",
  },
  selectSourceFiles: {
    defaultMessage: "Select source files to run this automation",
    id: "ngIYrv4Oy/",
    description: "Accessible label for the manual source-file automation picker",
  },
  selectSourceFilesTitle: {
    defaultMessage: "Select source files",
    id: "f0r7Ci89gS",
    description: "Title for the existing source-file selection dialog",
  },
  selectSourceFilesDescription: {
    defaultMessage: "Choose one or more existing project files. Each file starts its own run.",
    id: "oAaG6RQRA7",
    description: "Description for the existing source-file selection dialog",
  },
  searchSourceFilesPlaceholder: {
    defaultMessage: "Search files…",
    id: "+2VYvugvF6",
    description: "Placeholder for filtering existing source files",
  },
  searchSourceFilesLabel: {
    defaultMessage: "Search source files",
    id: "8Fdhfjv0NO",
    description: "Accessible label for the source-file search input",
  },
  loadingSourceFiles: {
    defaultMessage: "Loading source files…",
    id: "ECvp3Us0vA",
    description: "Loading message in the source-file selection dialog",
  },
  loadSourceFilesError: {
    defaultMessage: "Unable to load source files",
    id: "wLreqnuDf7",
    description: "Error in the source-file selection dialog",
  },
  noSourceFiles: {
    defaultMessage: "No source files found",
    id: "VapVL5JCf1",
    description: "Empty state in the source-file selection dialog",
  },
  loadMoreSourceFiles: {
    defaultMessage: "Load more files",
    id: "LJ6zecrDM9",
    description: "Button to load the next page of source files in the automation picker",
  },
  loadingMoreSourceFiles: {
    defaultMessage: "Loading more files…",
    id: "3M7qaHfyxJ",
    description: "Loading label while the next page of source files is fetched",
  },
  cancelSourceFileSelection: {
    defaultMessage: "Cancel",
    id: "VYElnDXHUS",
    description: "Button to close the source-file selection dialog",
  },
  runSelectedSourceFiles: {
    defaultMessage: "Run {count, plural, one {# file} other {# files}}",
    id: "b+el1VIvgt",
    description: "Button to run the automation for selected source files",
  },
  openChat: {
    defaultMessage: "Open chat",
    id: "+YUbta511H",
    description: "Button to open the public web chat for this automation",
  },
  saving: {
    defaultMessage: "Saving...",
    id: "4mzmyHsHW0",
    description: "Save button label while the automation update request is pending",
  },
  saveChanges: {
    defaultMessage: "Save",
    id: "bsLwr0ECfl",
    description: "Button to save automation detail changes",
  },
  discardChanges: {
    defaultMessage: "Discard",
    id: "xC6Oep4Mv6",
    description: "Button that throws away the unsaved changes to an automation",
  },
  moreActions: {
    defaultMessage: "More actions",
    id: "M0Sc0iJFfe",
    description: "Accessible label for the automation detail overflow menu",
  },
  discardTitle: {
    defaultMessage: "Discard changes?",
    id: "otc1s9Zhhk",
    description: "Title of the dialog that confirms throwing away unsaved automation changes",
  },
  discardDescription: {
    defaultMessage:
      "The automation goes back to how it was last saved. Your unsaved changes will be lost.",
    id: "UsLxkyzDYE",
    description: "Body of the dialog that confirms throwing away unsaved automation changes",
  },
  discardCancel: {
    defaultMessage: "Keep editing",
    id: "aYK9Ws6gX4",
    description: "Button that closes the discard changes dialog and keeps the unsaved changes",
  },
  discardConfirm: {
    defaultMessage: "Discard changes",
    id: "FKZ67TsL+4",
    description: "Confirm button that throws away the unsaved changes to an automation",
  },
  backToAutomations: {
    defaultMessage: "Back to automations",
    id: "aEJ2kyKHZN",
    description: "Link back to the workspace automations list",
  },
  deleteAutomation: {
    defaultMessage: "Delete",
    id: "oY6BbYTIO4",
    description: "Button to delete a workspace automation",
  },
  deleteTitle: {
    defaultMessage: "Delete automation?",
    id: "+G79JE1NJw",
    description: "Title of the delete automation confirmation dialog",
  },
  deleteDescription: {
    defaultMessage: "{automationName} will be removed from this workspace and will no longer run.",
    id: "jlepO5Bf/R",
    description: "Delete automation confirmation describing the selected automation",
  },
  deleteCancel: {
    defaultMessage: "Cancel",
    id: "5LQhHEkaW9",
    description: "Cancel button in the delete automation dialog",
  },
  deleting: {
    defaultMessage: "Deleting...",
    id: "qPScSvuMGL",
    description: "Delete button label while an automation is being deleted",
  },
  deleteConfirm: {
    defaultMessage: "Delete",
    id: "nCW7Lueszj",
    description: "Confirm button to delete a workspace automation",
  },
  deleteSuccess: {
    defaultMessage: "Automation deleted",
    id: "vnJqxWYdFd",
    description: "Toast when a workspace automation is deleted successfully",
  },
  deleteError: {
    defaultMessage: "Unable to delete automation right now",
    id: "jqb6LSQ7FV",
    description: "Toast when deleting a workspace automation fails",
  },
});
