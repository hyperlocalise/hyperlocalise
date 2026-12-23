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

export const myJobsViewMessages = defineMessages({
  availableTitle: {
    defaultMessage: "Available to claim",
    id: "TDnJD6OhnM",
    description:
      "Heading of the My jobs list of tasks given to a group the reader is in that nobody has claimed",
  },
  availableDescription: {
    defaultMessage: "The first to claim a task does it",
    id: "+4GLyNJBqW",
    description: "Short explanation next to the Available to claim heading on My jobs",
  },
  availableAction: {
    defaultMessage: "View and claim",
    id: "nB9r8OZp9Q",
    description: "Link on an unclaimed task in My jobs to its page, where the reader can claim it",
  },
  availableDue: {
    defaultMessage: "Due {when}",
    id: "Zrj9hczEa3",
    description: "Due date of an unclaimed task in My jobs, for example 'Due in 2 days'",
  },
  tabsAriaLabel: {
    defaultMessage: "My jobs lists",
    id: "F6V26YfJpm",
    description: "Accessible label for the tabs that switch between assigned and created jobs",
  },
  activeCountAria: {
    defaultMessage: "{count, plural, one {# active job} other {# active jobs}}",
    id: "FkCZDI3RHO",
    description: "Accessible label for the active-job count badge on a My Jobs tab",
  },
  sectionAttention: {
    defaultMessage: "Needs your attention",
    id: "4h8GxehxiY",
    description:
      "My Jobs section for jobs that need the current user: failed, waiting for review, or assigned and not started",
  },
  sectionAttentionAssignedDescription: {
    defaultMessage: "Not started, waiting for review, or failed.",
    id: "16o+7lGUt9",
    description: "Description under the Needs your attention section on the Assigned to me tab",
  },
  sectionAttentionCreatedDescription: {
    defaultMessage: "Waiting for review or failed.",
    id: "U8FVKXPrrC",
    description: "Description under the Needs your attention section on the Created by me tab",
  },
  sectionInProgress: {
    defaultMessage: "In progress",
    id: "Us01Tn7QML",
    description: "My Jobs section for queued and running jobs",
  },
  sectionStale: {
    defaultMessage: "No recent activity",
    id: "eyqUhIUZyO",
    description: "My Jobs section for open jobs that have not been updated for a long time",
  },
  sectionStaleDescription: {
    defaultMessage: "Open, but not updated for more than 30 days.",
    id: "R0ikfURm/Q",
    description: "Description under the No recent activity section on My Jobs",
  },
  sectionCompleted: {
    defaultMessage: "Completed",
    id: "BNuyPnOj05",
    description: "My Jobs section for succeeded and cancelled jobs",
  },
  expandSectionAria: {
    defaultMessage: "Show {section}",
    id: "R8SN61XsN5",
    description: "Accessible label to expand a My Jobs section",
  },
  collapseSectionAria: {
    defaultMessage: "Hide {section}",
    id: "d5WM9hy5Eq",
    description: "Accessible label to collapse a My Jobs section",
  },
  showMore: {
    defaultMessage: "Show {count} more",
    id: "XN8jBQXyWF",
    description: "Button that reveals more rows in a long My Jobs section",
  },
  allCaughtUpTitle: {
    defaultMessage: "You're all caught up",
    id: "o6PZPgzIe1",
    description: "Title shown on a My Jobs tab when every job on it is finished",
  },
  allCaughtUpDescription: {
    defaultMessage: "Nothing here needs you right now.",
    id: "IuQ1AtE3ke",
    description: "Line under the all caught up title on a My Jobs tab",
  },
  emptyAssigned: {
    defaultMessage: "Nothing is assigned to you yet.",
    id: "1YQsIz9Br4",
    description: "Empty state on the Assigned to me tab",
  },
  emptyCreated: {
    defaultMessage: "You haven't started any jobs yet.",
    id: "8Wy5rIDIWg",
    description: "Empty state on the Created by me tab",
  },
  emptyFiltered: {
    defaultMessage: "No jobs match your search or filter.",
    id: "ZkMfQ/KVc2",
    description: "Empty state on a My Jobs tab when search or filters hide every job",
  },
  loadingAria: {
    defaultMessage: "Loading jobs",
    id: "4+LRtrBx3P",
    description: "Accessible label while a My Jobs tab is loading",
  },
  loadingProviderJobs: {
    defaultMessage: "Loading jobs from your translation tool…",
    id: "XC51hi3M4D",
    description: "Shown on the Assigned to me tab while jobs from the connected TMS are loading",
  },
  relatedJobsCount: {
    defaultMessage: "{count, plural, one {# job} other {# jobs}}",
    id: "8+fnEqTiGB",
    description:
      "Count of jobs folded into one My Jobs row for a source file translated into several locales",
  },
  expandRelatedAria: {
    defaultMessage:
      "{count, plural, one {Show the # job for {title}} other {Show the # jobs for {title}}}",
    id: "W6ZbWMp0Ax",
    description: "Accessible label to expand a My Jobs row that folds several locale jobs",
  },
  collapseRelatedAria: {
    defaultMessage: "Hide the jobs for {title}",
    id: "76ceuC+znN",
    description: "Accessible label to collapse a My Jobs row that folds several locale jobs",
  },
  actionReview: {
    defaultMessage: "Review",
    id: "E6Fn3+ogyC",
    description: "Button to open a job waiting for review in the editor",
  },
  actionOpenEditor: {
    defaultMessage: "Open editor",
    id: "IFGHVN3Y8X",
    description: "Button to open a job in the editor",
  },
  actionViewError: {
    defaultMessage: "View error",
    id: "7C8lHx0bgo",
    description: "Button to open the details of a failed job",
  },
  actionDetails: {
    defaultMessage: "Details",
    id: "kKu6SyvS99",
    description: "Button to open a job's details",
  },
  updatedMeta: {
    defaultMessage: "Updated {time}",
    id: "FhfJcoYtH4",
    description: "Tooltip for when a job on My Jobs was last updated",
  },
});
