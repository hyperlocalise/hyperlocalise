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

export const jobDetailLayoutHelpersMessages = defineMessages({
  loadingProgress: {
    defaultMessage: "Loading progress…",
    id: "M+N6SmzTI9",
    description: "Metric and property value while locale readiness is loading",
  },
  keyJobStrings: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "sXWeKaV7cz",
    description: "Metric on a key job: how many strings the job holds",
  },
  sourceFilesLinked: {
    defaultMessage: "Source files linked",
    id: "czsCIKk1f7",
    description: "Fallback metric when a job has linked source files but no words-to-do count",
  },
  updatedAt: {
    defaultMessage: "Updated {date}",
    id: "l5rW+I/q5y",
    description: "Metric showing when the job was last updated",
  },
  percentTranslated: {
    defaultMessage: "{progress}% translated",
    id: "FtS1qUeQJM",
    description:
      "Progress property fallback when readiness has a percentage but no formatted label",
  },
  percentApproved: {
    defaultMessage: "{progress}% approved",
    id: "8aaBMcPXfN",
    description: "How much of a job of a connected TMS is approved. The number can be <1",
  },
  percentTranslatedAndApproved: {
    defaultMessage: "{translated}% translated · {approved}% approved",
    id: "WUKUoEZkWu",
    description: "How far a job of a connected TMS is. The numbers can be <1",
  },
  providerStatus: {
    defaultMessage: "Provider status: {status}",
    id: "BMoL51WOJW",
    description: "Progress property when only the external provider status string is available",
  },
  labelStatus: {
    defaultMessage: "Status",
    id: "WPDWJsbAQo",
    description: "Job property row label for status",
  },
  labelFollowUpJob: {
    defaultMessage: "Retry job",
    id: "b7mlRb+8CA",
    description: "Job property row label for the automatic follow-up translation job",
  },
  labelProgress: {
    defaultMessage: "Progress",
    id: "AdBFuupWOp",
    description: "Job property row label for translation progress",
  },
  labelProvider: {
    defaultMessage: "Provider",
    id: "xFn0NDIq1p",
    description: "Job property row label for TMS provider name",
  },
  labelTaskType: {
    defaultMessage: "Task type",
    id: "KkmE6ygIj4",
    description: "Job property row label for task type",
  },
  labelTargetLocales: {
    defaultMessage: "Target locales",
    id: "sNPTwegSVn",
    description: "Job property row label for target locales",
  },
  labelAssignees: {
    defaultMessage: "Assignees",
    id: "l4izKn2eyP",
    description: "Job property row label for assigned users",
  },
  labelDueDate: {
    defaultMessage: "Due date",
    id: "2AqSyPCt6M",
    description: "Job property row label for due date",
  },
  labelWordsToDo: {
    defaultMessage: "Words to do",
    id: "NEC/JxS1Sr",
    description: "Job property row label for remaining words",
  },
  labelProject: {
    defaultMessage: "Project",
    id: "6p1y0a4MjE",
    description: "Secondary job property row label for project",
  },
  labelLanguage: {
    defaultMessage: "Language",
    id: "9J9XsqiDxS",
    description: "Secondary job property row label for language",
  },
  labelExternalJobId: {
    defaultMessage: "External job ID",
    id: "YvzCKqEm+j",
    description: "Secondary job property row label for external job ID",
  },
  labelExternalTaskId: {
    defaultMessage: "External task ID",
    id: "fUojJ4Vzcu",
    description: "Secondary job property row label for external task ID",
  },
  emptyValue: {
    defaultMessage: "—",
    id: "GpsLS8ojw/",
    description: "Placeholder when a job layout property value is empty",
  },
  kindTranslation: {
    defaultMessage: "Translation",
    id: "f54I24NQZz",
    description: "Job task type label for translation jobs",
  },
  kindResearch: {
    defaultMessage: "Research",
    id: "ACyFoehSSc",
    description: "Job task type label for research jobs",
  },
  kindReview: {
    defaultMessage: "Review",
    id: "x71sGlLkHa",
    description: "Job task type label for review jobs",
  },
  kindProofread: {
    defaultMessage: "Proofread",
    id: "YSNcbNZ9DI",
    description: "Job task type label for proofreading jobs",
  },
  kindSync: {
    defaultMessage: "Sync",
    id: "kcZeR4Ub6N",
    description: "Job task type label for sync jobs",
  },
  kindAssetManagement: {
    defaultMessage: "Asset management",
    id: "H3txk4r87t",
    description: "Job task type label for asset management jobs",
  },
});
