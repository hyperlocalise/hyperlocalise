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
  fieldsNotSaved: {
    defaultMessage: "Couldn't save the custom fields of the new jobs",
    id: "9RaL8OS4aB",
    description:
      "Shown when jobs were created but the values of the workspace's own fields were not",
  },
  title: {
    defaultMessage: "New job",
    id: "yRg4x8kKbX",
    description: "Create job dialog title",
  },
  description: {
    defaultMessage: "Create a job with context, files, languages, and assignees.",
    id: "V2efiCwW0g",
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
    defaultMessage: "Target languages",
    id: "8XCKs895De",
    description: "Label for the target locales selection list",
  },
  localesPlaceholder: {
    defaultMessage: "Languages",
    id: "1uVpgGu7cP",
    description: "Chip placeholder when no target locales are selected",
  },
  noTargetLocalesConfigured: {
    defaultMessage: "Add target languages in project settings before creating jobs.",
    id: "qT34E0v1L0",
    description: "Hint when the project has no target locales configured",
  },
  assigneesLabel: {
    defaultMessage: "Assignees",
    id: "0A/FtMSjnF",
    description: "Label for multi-assignee selection on Crowdin jobs",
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
    defaultMessage: "Select at least one target language.",
    id: "qZTQTD/Umg",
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
  createSuccessMany: {
    defaultMessage: "{count, plural, one {# job created} other {# jobs created}}",
    id: "NMD9xJyLCx",
    description: "Shown for two seconds beside the New job button after jobs were created",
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
  reviewerTranslates: {
    defaultMessage:
      "The proofreader also translates these files, so they would review their own work. Choose a different proofreader.",
    id: "Q29mI2DSh1",
    description:
      "Error when the create-job dialog's proofreader is also one of the people who translate the files",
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
  assignPlaceholder: {
    defaultMessage: "Assign people",
    id: "JXfST+P6Ud",
    description: "Value of the Assignees field of the New job dialog while nobody is assigned",
  },
  unfinishedTitle: {
    defaultMessage: "Couldn't create every job: {createdCount} of {totalCount} created",
    id: "sEBNp5l+54",
    description: "Title after some jobs were created and others failed",
  },
  unfinishedReason: {
    defaultMessage:
      "{errorMessage} {filesLeft, plural, =0 {} one {# file without a job is still selected.} other {# files without a job are still selected.}}",
    id: "eyznc3c2+H",
    description:
      "Under Couldn't create every job. {errorMessage} is a sentence with the first failure. The files without a job stay selected so the person can try again",
  },
});
