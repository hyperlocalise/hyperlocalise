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
import type { MessageDescriptor } from "react-intl";
import { defineMessages } from "react-intl";

import { taskStepOfJob } from "@/lib/projects/jobs/person-task";
import type { JobStatus } from "@/packages/jobs/tracking-jobs/job-status";
import {
  getJobStatusMessage,
  jobStatusMessages,
} from "@/packages/jobs/tracking-jobs/job-status.messages";

export const jobsPageViewMessages = defineMessages({
  jobsSheet: {
    defaultMessage: "Jobs",
    id: "gf9CaGYa/q",
    description: "Name of the sheet in an Excel file with the list of jobs",
  },
  jobLinkHeading: {
    defaultMessage: "Link",
    id: "x1BRk3XMW9",
    description: "Column heading over the web address of each job, in a file with the list of jobs",
  },
  downloadFailed: {
    defaultMessage: "Couldn't download the jobs",
    id: "v+AYoFk7la",
    description: "Shown when the file with the list of jobs could not be made",
  },
  tooManyToDownload: {
    defaultMessage:
      "Couldn't download more than {count, plural, one {# job} other {# jobs}} at once",
    id: "bBN7nwijhE",
    description: "Shown when the list of jobs is too long for one file",
  },
  tooManyToDownloadHint: {
    defaultMessage: "Filter the list, then download each part.",
    id: "uXx/JRyuSH",
    description: "What to do when the list of jobs is too long for one file",
  },
  loadingJobs: {
    defaultMessage: "Loading jobs…",
    id: "Dwu72TwwL/",
    description: "Loading state while the jobs list is fetching",
  },
  columnName: {
    defaultMessage: "Name",
    id: "gApOTEuTv4",
    description: "Jobs list column header for job name",
  },
  columnSource: {
    defaultMessage: "Source",
    id: "tg/aV3KaU6",
    description: "Jobs list column header for job source provider",
  },
  columnProject: {
    defaultMessage: "Project",
    id: "e+qzXq1bUT",
    description: "Jobs list column header for project name",
  },
  columnStatus: {
    defaultMessage: "Status",
    id: "jFmVURLI4A",
    description: "Jobs list column header for job status",
  },
  columnTaskDetails: {
    defaultMessage: "Job details",
    id: "wz8hvTDyIb",
    description: "Jobs list column header for locales and assignees",
  },
  columnActions: {
    defaultMessage: "Actions",
    id: "k8AGhyD7g4",
    description: "Jobs list column header for row actions",
  },
  dueMeta: {
    defaultMessage: "Due {due}",
    id: "VpE6uCea0K",
    description: "Relative due date under job job details",
  },
  filterSearch: {
    defaultMessage: "Search",
    id: "kC3PfwuLdP",
    description: "Label above the jobs search field",
  },
  filterStatus: {
    defaultMessage: "Status",
    id: "HxcjgjcAgw",
    description: "Label above the jobs status filter",
  },
  filterView: {
    defaultMessage: "View",
    id: "PATshCyE6V",
    description: "Label above the jobs view mode toggle",
  },
  nativeJobsTitle: {
    defaultMessage: "Hyperlocalise jobs",
    id: "KOI3KSEDDk",
    description: "Section title for native Hyperlocalise jobs",
  },
  nativeJobsDescription: {
    defaultMessage: "Jobs created and tracked in this workspace.",
    id: "k3TrZpmKkB",
    description: "Description under the native jobs section title",
  },
  tmsJobsTitle: {
    defaultMessage: "TMS jobs",
    id: "Ze+mVOXG0h",
    description: "Section title for live TMS provider jobs",
  },
  tmsJobsDescription: {
    defaultMessage: "Live jobs fetched from your connected TMS provider.",
    id: "1e/ZaE2rH7",
    description: "Description under the TMS jobs section for workspace scope",
  },
  projectSectionLabel: {
    defaultMessage: "Jobs",
    id: "q4g35VNiZ5",
    description: "Project page section label for the jobs view",
  },
  pageTitleJobs: {
    defaultMessage: "Jobs",
    id: "Q+H5CN9hp3",
    description: "Workspace jobs page heading",
  },
  pageTitleMyJobs: {
    defaultMessage: "My Jobs",
    id: "AeHzXlSphR",
    description: "Personal jobs page heading",
  },
  unfinishedLocales: {
    defaultMessage: "Unfinished: {locales}",
    id: "lj5gu7kJqA",
    description: "Jobs list summary suffix for locales that did not finish translating",
  },
  kindTranslation: {
    defaultMessage: "translation",
    id: "Fkgfxe1y6x",
    description: "Job kind label for translation jobs",
  },
  kindResearch: {
    defaultMessage: "research",
    id: "knhexLkbYQ",
    description: "Job kind label for research jobs",
  },
  kindReview: {
    defaultMessage: "review",
    id: "+zez4H8ovm",
    description: "Job kind label for review jobs",
  },
  kindProofread: {
    defaultMessage: "proofread",
    id: "4wrSufGtmm",
    description: "Job kind label for proofread jobs",
  },
  kindSync: {
    defaultMessage: "sync",
    id: "QdvsoHtp53",
    description: "Job kind label for sync jobs",
  },
  kindAssetManagement: {
    defaultMessage: "asset management",
    id: "w7sk9jcVLD",
    description: "Job kind label for asset management jobs",
  },
  kindTranslationWithType: {
    defaultMessage: "translation · {type}",
    id: "YkxvISUXc3",
    description: "Translation job kind label including string or file type",
  },
  reviewJobName: {
    defaultMessage: "Review: {criteria}",
    id: "/S7W2Oty8S",
    description: "Fallback job name for a review job using its criteria",
  },
  syncJobName: {
    defaultMessage: "{direction} {connector}",
    id: "4gW2ktRuC/",
    description: "Fallback job name for a sync job",
  },
  assetJobName: {
    defaultMessage: "{operation} {assetType}",
    id: "hTbl8aKMIU",
    description: "Fallback job name for an asset management job",
  },
  researchJobName: {
    defaultMessage: "Research: {scope}",
    id: "0P12MNf4ZM",
    description: "Fallback job name for a research job using its scope",
  },
  syncDirectionFallback: {
    defaultMessage: "sync",
    id: "Z6XcD4K+oU",
    description: "Fallback sync direction word in a sync job name",
  },
  assetOperationFallback: {
    defaultMessage: "manage",
    id: "MR3nUfsG07",
    description: "Fallback asset operation word in an asset job name",
  },
  native: { defaultMessage: "Native", id: "2lCtRuTIMe", description: "Jobs list label for Native" },
  tms: { defaultMessage: "TMS", id: "VooKSBH4cp", description: "Jobs list label for TMS" },
  source: {
    defaultMessage: "Job source",
    id: "iW6B+CGUGY",
    description: "Jobs list label for Job source",
  },
});

/** What a job's status label needs to know to tell a task for people from an AI job. */
export type JobStatusDisplayInput = {
  status: JobStatus;
  kind: string;
  assigneeType?: string | null;
  inputPayload?: unknown;
  ownerUserId?: string | null;
  /** A job mirrored from a provider keeps the provider's job statuses. */
  externalProviderKind?: string | null;
};

const personTaskStatusMessages = {
  queued: jobStatusMessages.statusTaskWaiting,
  running: jobStatusMessages.statusRunning,
  succeeded: jobStatusMessages.statusTaskDone,
  failed: jobStatusMessages.statusFailed,
  waiting_for_review: jobStatusMessages.statusTaskOpen,
  cancelled: jobStatusMessages.statusCancelled,
} as const satisfies Record<JobStatus, MessageDescriptor>;

/**
 * The status label for one job. A translate, post-edit or proofread task for a person is stored
 * with the AI job statuses, which read wrong for people's work, so it gets its own: Waiting (for
 * the step before it), Open (ready, nobody holds it), To do (ready and given to someone), Done
 * and Cancelled. Nothing records that a person started work, so there is no "In progress".
 * Every other job keeps `getJobStatusMessage`. Display only: filters and groups still use the
 * stored status.
 */
export function getJobDisplayStatusMessage(job: JobStatusDisplayInput): MessageDescriptor {
  if (job.externalProviderKind || taskStepOfJob(job) === null) {
    return getJobStatusMessage(job.status);
  }
  if (job.status === "waiting_for_review" && job.ownerUserId) {
    return jobStatusMessages.statusTaskToDo;
  }
  return personTaskStatusMessages[job.status];
}
