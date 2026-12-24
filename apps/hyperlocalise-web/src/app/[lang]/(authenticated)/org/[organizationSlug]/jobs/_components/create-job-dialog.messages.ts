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

export const createJobDialogMessages = defineMessages({
  title: {
    defaultMessage: "New job",
    id: "yRg4x8kKbX",
    description: "Create job dialog title",
  },
  description: {
    defaultMessage: "Create a job with context, files, locales, and assignees.",
    id: "/e6ibZCuf5",
    description: "Create job dialog accessible description",
  },
  expandedTitle: {
    defaultMessage: "New job · Context for translators",
    id: "q4fRT6n4H5",
    description: "Create job dialog title while the context fills the dialog",
  },
  expandDescription: {
    defaultMessage: "Expand",
    id: "NMoTXSMYOX",
    description: "Button that lets the job context fill the whole dialog",
  },
  backToJob: {
    defaultMessage: "Back to the job",
    id: "I3dvv9J5bg",
    description: "Button that leaves the large job context and shows the job's other fields again",
  },
  descriptionTooLongHint: {
    defaultMessage: "Shorten the context to {max, number} characters",
    id: "H1aQEh6R+b",
    description: "Footer hint when the job context is over the limit",
  },
  titleLabel: {
    defaultMessage: "Title",
    id: "vGwY2igpU6",
    description: "Label for the job title field",
  },
  titlePlaceholder: {
    defaultMessage: "Release notes · JP + KO",
    id: "LKmO3hc5Vz",
    description: "Placeholder for the job title field",
  },
  taskTypeLabel: {
    defaultMessage: "Task type",
    id: "AIsMxGkzgi",
    description: "Label for the job task type select",
  },
  taskTypeTranslation: {
    defaultMessage: "Translation",
    id: "EYRqZtZx0G",
    description: "Job task type option for translation",
  },
  taskTypeProofread: {
    defaultMessage: "Proofread",
    id: "kV6HE87ScC",
    description: "Job task type option for proofread",
  },
  descriptionLabel: {
    defaultMessage: "Description",
    id: "evmQYH9X0j",
    description: "Label for the optional job description field",
  },
  descriptionPlaceholder: {
    defaultMessage: "Add context for translators…",
    id: "Ml4FXbhH7X",
    description: "Placeholder for the optional job description field",
  },
  targetLocalesLabel: {
    defaultMessage: "Target locales",
    id: "zedkthWR8N",
    description: "Label for the target locales selection list",
  },
  allLocales: {
    defaultMessage: "All locales",
    id: "mFzR+186UW",
    description: "Chip label when every target locale is selected",
  },
  localeCount: {
    defaultMessage: "{count, plural, one {# locale} other {# locales}}",
    id: "FjJpQAXPiH",
    description: "Chip label for a partial target locale selection",
  },
  localesPlaceholder: {
    defaultMessage: "Locales",
    id: "iVnVwwFFdq",
    description: "Chip placeholder when no target locales are selected",
  },
  searchLocales: {
    defaultMessage: "Search locales…",
    id: "AKyH88ZuDN",
    description: "Search placeholder in the target locale picker",
  },
  selectAll: {
    defaultMessage: "Select all",
    id: "rGfiaZLTZ0",
    description: "Button to select all target locales",
  },
  clear: {
    defaultMessage: "Clear",
    id: "mAyP67aqS8",
    description: "Button to clear all selected target locales",
  },
  noTargetLocalesConfigured: {
    defaultMessage: "Add target locales in project settings before creating jobs.",
    id: "Ho5CjjaEBq",
    description: "Hint when the project has no target locales configured",
  },
  noLocalesAvailable: {
    defaultMessage: "No locales available",
    id: "Lzjyu+8nDt",
    description: "Empty state when the locale selection list has no items",
  },
  filesLabel: {
    defaultMessage: "Files",
    id: "1ToGNDd6TO",
    description: "Label for the files selection list",
  },
  filesSelectedCount: {
    defaultMessage: "{count, plural, one {# file} other {# files}}",
    id: "e/0aPM+6Iw",
    description: "Count of files selected for the new job",
  },
  searchFiles: {
    defaultMessage: "Search files…",
    id: "hZtUjyTrTe",
    description: "Search placeholder in the files picker",
  },
  filesSearchEmpty: {
    defaultMessage: "No files match this search.",
    id: "q0vQCpRAVI",
    description: "Empty state when the create job file tree search has no matches",
  },
  expandFolder: {
    defaultMessage: "Expand {folder}",
    id: "lwgrrpA8Lf",
    description: "Accessible label to expand a folder in the create job file tree",
  },
  collapseFolder: {
    defaultMessage: "Collapse {folder}",
    id: "b7iFjKUEa6",
    description: "Accessible label to collapse a folder in the create job file tree",
  },
  selectFolder: {
    defaultMessage: "Select all files in {folder}",
    id: "8HnJuAO7Ry",
    description: "Accessible label to select every file in a folder",
  },
  noFilesAvailable: {
    defaultMessage: "No files available in this project.",
    id: "izy21loiHb",
    description: "Empty state when the project has no selectable files",
  },
  assigneesLabel: {
    defaultMessage: "Assignees",
    id: "0A/FtMSjnF",
    description: "Label for multi-assignee selection on Crowdin jobs",
  },
  assigneeLabel: {
    defaultMessage: "Assignee",
    id: "2VWwjqjclF",
    description: "Label for single-assignee selection on native jobs",
  },
  unassigned: {
    defaultMessage: "Unassigned",
    id: "vuk3bDm+PN",
    description: "Chip and picker label when no assignee is selected",
  },
  agentAssignee: {
    defaultMessage: "Hyperlocalise agent",
    id: "MVWFNAWVDM",
    description: "Assignee picker option that gives a translation to the AI agent",
  },
  agentAssigneeHint: {
    defaultMessage: "Translates with AI",
    id: "L4M0S/VI/I",
    description: "Secondary text under the agent option in the assignee picker",
  },
  assigneeCount: {
    defaultMessage: "{count, plural, one {# assignee} other {# assignees}}",
    id: "hTvi2pxcky",
    description: "Chip label for a multi-assignee selection",
  },
  searchAssignees: {
    defaultMessage: "Search people…",
    id: "AlWYFrRq+B",
    description: "Search placeholder in the assignee picker",
  },
  noCrowdinMembers: {
    defaultMessage: "No Crowdin project members found.",
    id: "Qao/O64dbg",
    description: "Empty state when Crowdin project members cannot be listed",
  },
  noOrgMembers: {
    defaultMessage: "No organization members available.",
    id: "vvT35LUoRE",
    description: "Empty state when organization members cannot be listed",
  },
  loading: {
    defaultMessage: "Loading…",
    id: "iD0GLTqlIQ",
    description: "Loading label inside create job property pickers",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "1eCICarqN0",
    description: "Cancel button in the create job dialog footer",
  },
  submit: {
    defaultMessage: "Create job",
    id: "dTKdfkqH71",
    description: "Submit button in the create job dialog footer",
  },
  titleRequired: {
    defaultMessage: "Enter a job title.",
    id: "Kx/HoZ+1yJ",
    description: "Validation error when creating a job without a title",
  },
  localesRequired: {
    defaultMessage: "Select at least one target locale.",
    id: "YQqA4dnF4n",
    description: "Validation error when creating a job without target locales",
  },
  filesRequired: {
    defaultMessage: "Select at least one file.",
    id: "Th3qMjLdD4",
    description: "Validation error when creating a job without files",
  },
  createCrowdinFailed: {
    defaultMessage: "Couldn't create Crowdin jobs",
    id: "3YhsGk2Sc2",
    description: "Fallback error when Crowdin job creation fails without a server message",
  },
  createNativeFailed: {
    defaultMessage: "Couldn't create the translation job",
    id: "dB3BZ5zfHB",
    description: "Fallback error when a native translation job fails to create",
  },
  partialCreateNative: {
    defaultMessage:
      "{createdCount} of {totalCount} jobs created. {errorMessage} {filesLeft, plural, =0 {} one {# file without a job is still selected.} other {# files without a job are still selected.}}",
    id: "zjSjcF7b+M",
    description:
      "Warning after some jobs were created and others failed. {errorMessage} is a sentence with the first failure. The files without a job stay selected so the person can try again",
  },
  createStopped: {
    defaultMessage:
      "Stopped. {createdCount} of {totalCount} jobs created. {filesLeft, plural, =0 {} one {# file without a job is still selected.} other {# files without a job are still selected.}}",
    id: "1no8E0UJeJ",
    description:
      "Toast after the person stops creating jobs part way. The files without a job stay selected",
  },
  creatingJobs: {
    defaultMessage: "Creating jobs",
    id: "/mSIohZuu4",
    description: "Label while one request creates all the jobs, with no count",
  },
  creatingJobsByFile: {
    defaultMessage: "Creating jobs for each file",
    id: "dJwkGJ9KtK",
    description:
      "Label beside a count of files and a bar while jobs are created one file at a time",
  },
  creatingJobsByAssignee: {
    defaultMessage: "Creating jobs for each assignee",
    id: "wAFknFFnG6",
    description:
      "Label beside a count of assignees and a bar while jobs are created one assignee at a time",
  },
  noSupportedFiles: {
    defaultMessage: "No supported files were selected.",
    id: "TDQxQUihFM",
    description: "Validation error when selected files are not supported for translation",
  },
  createSuccessOne: {
    defaultMessage: "Job created",
    id: "US//RTOcgM",
    description: "Toast when a single job is created successfully",
  },
  createSuccessMany: {
    defaultMessage: "{count, plural, one {# job created} other {# jobs created}}",
    id: "ZWcPNOLEZG",
    description: "Toast when multiple jobs are created successfully",
  },
  partialCreateWarning: {
    defaultMessage:
      "{count, plural, one {# job} other {# jobs}} created before the error. Refresh the jobs list before retrying to avoid duplicates.",
    id: "In9Z4CgwLT",
    description: "Warning toast when some jobs were created before an error",
  },
  createFailedFallback: {
    defaultMessage: "Couldn't create the job",
    id: "A092Ky6Vt8",
    description: "Fallback toast when job creation fails without an error message",
  },
  loadFilesFailed: {
    defaultMessage: "Couldn't load files",
    id: "lbfdm9CCE9",
    description: "Fallback error when native project files fail to load",
  },
  loadProviderFilesFailed: {
    defaultMessage: "Couldn't load provider files",
    id: "7GAGi7eqfD",
    description: "Fallback error when provider project files fail to load",
  },
  loadMembersFailed: {
    defaultMessage: "Couldn't load members",
    id: "K7eVWr8XR6",
    description: "Fallback error when organization members fail to load",
  },
  loadProjectMembersFailed: {
    defaultMessage: "Couldn't load project members",
    id: "rZQoTRAw17",
    description: "Fallback error when Crowdin project members fail to load",
  },
  dueDateLabel: {
    defaultMessage: "Due date",
    id: "BIzDz7o3O+",
    description: "Create job dialog due date picker label",
  },
  noDueDate: {
    defaultMessage: "Due date",
    id: "8clSgKoQVC",
    description: "Create job dialog due date chip when no date is set",
  },
  dueDateValue: {
    defaultMessage: "Due {date}",
    id: "iLbMGcVxAu",
    description: "Create job dialog due date chip with the picked date",
  },
  scopeLabel: {
    defaultMessage: "Strings",
    id: "x6LjHwe2fK",
    description: "Create job dialog string scope picker label",
  },
  scopeAll: {
    defaultMessage: "All strings",
    id: "iGzuILkk3L",
    description: "String scope: every string of the picked files",
  },
  scopeUntranslated: {
    defaultMessage: "Untranslated only",
    id: "ndylEFLrbk",
    description: "String scope: strings missing a translation in a picked language",
  },
  scopeUnapproved: {
    defaultMessage: "Not approved yet",
    id: "X25q1Cuo1f",
    description: "String scope: strings not approved in a picked language",
  },
  scopeAllHint: {
    defaultMessage: "One job per file",
    id: "9BvLDSnpzf",
    description: "Hint under the All strings scope option",
  },
  scopeFilteredHint: {
    defaultMessage: "One job holding just these strings",
    id: "bXzbTgctxE",
    description: "Hint under the filtered string scope options",
  },
  reviewStepLabel: {
    defaultMessage: "Then proofread",
    id: "SXBUHRjqVN",
    description: "Create job dialog toggle that adds a proofread task after the AI translation",
  },
  reviewStepHint: {
    defaultMessage: "Opens once translation is done",
    id: "2aMkeJ/l4y",
    description: "Hint explaining when the follow-up proofread task opens",
  },
  reviewerLabel: {
    defaultMessage: "Proofreader",
    id: "zTcWRWpUvb",
    description: "Create job dialog picker for who proofreads after translation",
  },
  reviewerTranslates: {
    defaultMessage:
      "The proofreader also translates these files, so they would review their own work. Choose a different proofreader.",
    id: "Q29mI2DSh1",
    description:
      "Error when the create-job dialog's proofreader is also one of the people who translate the files",
  },
  noReviewer: {
    defaultMessage: "Proofreader",
    id: "qg5PBt0HxC",
    description: "Create job dialog proofreader chip when nobody is picked",
  },
  fileStringCount: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "0Mx1Va0gEb",
    description: "Number of strings in a file in the create job file tree",
  },
  fileInOpenJob: {
    defaultMessage: "In a job",
    id: "Jx3ULBkV9G",
    description: "Badge on a file that already has an open job",
  },
  fileInOpenJobTitle: {
    defaultMessage: "This file already has an open job",
    id: "XfNjZY+QT6",
    description: "Tooltip on the In a job badge",
  },
  openJobsWarning: {
    defaultMessage: "{count, plural, one {# file is} other {# files are}} already in an open job.",
    id: "MAEB/d0igS",
    description: "Warning when picked files already have open jobs",
  },
  leaveOutOpenJobFiles: {
    defaultMessage: "Leave them out",
    id: "RnytY3tpCg",
    description: "Action that deselects files that already have open jobs",
  },
  skippedStrings: {
    defaultMessage:
      "{count, plural, one {# string was left out: it is already in an open task.} other {# strings were left out: they are already in open tasks.}}",
    id: "Yxy5OZO+Rp",
    description:
      "Notice after creating a job for the strings left to do, when some already belong to another unfinished task",
  },
  splitHint: {
    defaultMessage:
      "{count, plural, one {Files are split between # person by string count.} other {Files are split between # people by string count.}}",
    id: "wEzE8Pgeqa",
    description: "Hint shown when several assignees are picked for a native job",
  },
  splitByWordsLabel: {
    defaultMessage: "Split by words",
    id: "LlNP/7x6yd",
    description:
      "Create job dialog toggle that gives each picked person a part of the files' strings with about as many words, instead of whole files",
  },
  splitByWordsHint: {
    defaultMessage: "Cuts files, so that everyone gets about as many words",
    id: "svwdJi9ZxB",
    description: "Tooltip of the Split by words toggle in the create job dialog",
  },
  splitByWordsSummary: {
    defaultMessage:
      "{count, plural, one {The strings are split in file order: # person gets all the words.} other {The strings are split in file order between # people, with about as many words each.}}",
    id: "VrHWM07qvD",
    description: "Hint shown when Split by words is on and several assignees are picked",
  },
  summaryJobs: {
    defaultMessage: "{count, plural, one {# job} other {# jobs}}",
    id: "k8p/O2OkTh",
    description: "Footer summary: number of jobs that will be created",
  },
  summaryStrings: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "NLEX57lKCC",
    description: "Footer summary: number of strings the jobs hold",
  },
  summaryStringsAtLeast: {
    defaultMessage: "at least {count, plural, one {# string} other {# strings}}",
    id: "xBXvZvmYX4",
    description: "Footer summary when the string count is a lower bound",
  },
  nothingToDo: {
    defaultMessage: "Every string in these files is already done for the picked languages.",
    id: "0WQR7HJWll",
    description: "Footer hint when a filtered scope matches no strings",
  },
  needTitleHint: {
    defaultMessage: "Add a title",
    id: "Kadl1Jzwoh",
    description: "Footer hint when the job has no title",
  },
  needFilesHint: {
    defaultMessage: "Pick at least one file",
    id: "dIaZ/rej6L",
    description: "Footer hint when no file is picked",
  },
  needLocalesHint: {
    defaultMessage: "Pick at least one language",
    id: "es9jX+OjU9",
    description: "Footer hint when no language is picked",
  },
  createReviewFailed: {
    defaultMessage: "Translation jobs were created, but the proofread step failed: {errorMessage}",
    id: "z5ymak0pZv",
    description: "Error when the follow-up proofread job could not be created",
  },
  reviewTeamOption: {
    defaultMessage: "{team} (first to claim)",
    id: "btUydN/4wg",
    description:
      "Choice in the reviewer picker of the create job dialog: give the review to a team, and the first of them to claim it does it",
  },
  reviewTeamOptionHint: {
    defaultMessage: "Never the person who translated it",
    id: "lfyjvd88jB",
    description:
      "Second line of a team choice in the reviewer picker: the translator of the job is never given its review",
  },
  humanStepsIncomplete: {
    defaultMessage: "Say who does each step of the job template.",
    id: "qw137ynhVa",
    description: "Error when a job template step chosen at create time has no assignment yet",
  },
  applyTemplateFailed: {
    defaultMessage: "Couldn't apply the job template.",
    id: "x9JCwLaSkM",
    description: "Fallback error when applying a job template from the create job dialog fails",
  },
  referenceFilesHint: {
    defaultMessage: "To read, not to translate. Every job you create here gets them.",
    id: "sURfaWEmyQ",
    description: "Under the heading of the reference files picked in the create job dialog",
  },
});
