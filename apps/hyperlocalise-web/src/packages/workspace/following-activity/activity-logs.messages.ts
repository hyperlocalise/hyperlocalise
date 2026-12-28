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

export const activityLogsPageContentMessages = defineMessages({
  pageTitle: {
    defaultMessage: "Activity logs",
    id: "RZLaeRVZkR",
    description: "Title for the activity logs settings page",
  },
  pageDescription: {
    defaultMessage: "Review activity and changes across your workspace.",
    id: "1WDstyLi9d",
    description: "Description beneath the activity logs page title",
  },
  activityHeading: {
    defaultMessage: "Activity",
    id: "+Q/7CMzBwx",
    description: "Heading above the workspace activity feed",
  },
  loadedEvents: {
    defaultMessage: "{count, plural, one {# event loaded} other {# events loaded}}",
    id: "2EajxuD3uM",
    description: "Count of activity events loaded in the feed so far",
  },
  viewSettings: {
    defaultMessage: "View settings",
    id: "cktE0Q3Py7",
    description: "Accessible label for the activity feed view options",
  },
  listView: {
    defaultMessage: "List",
    id: "W7qIk0Iy6F",
    description: "Activity feed comfortable list density option",
  },
  compactView: {
    defaultMessage: "Compact",
    id: "SbQ7YVKaw5",
    description: "Activity feed compact density option",
  },
  eventTypeLabel: {
    defaultMessage: "Event types",
    id: "JMjChjpgin",
    description: "Label for the activity log event type filter",
  },
  eventTypeHint: {
    defaultMessage: "Choose one or more event types.",
    id: "eylM+FrZVS",
    description: "Hint for the activity log event type filter",
  },
  allEventTypes: {
    defaultMessage: "All event types",
    id: "IFRCTnWoxJ",
    description: "Trigger label when no activity log event type filter is selected",
  },
  selectedEventTypes: {
    defaultMessage: "{count, plural, one {# event type} other {# event types}}",
    id: "N25DNkeGO9",
    description: "Trigger label showing how many activity log event types are selected",
  },
  eventTypePickerTitle: {
    defaultMessage: "Filter by event type",
    id: "IJZ5NzBvzc",
    description: "Title for the activity log event type picker popover",
  },
  searchEventTypes: {
    defaultMessage: "Search event types…",
    id: "fHlu5dBILg",
    description: "Search placeholder for the activity log event type picker",
  },
  selectAllEventTypes: {
    defaultMessage: "Select all",
    id: "wDUtJytI6K",
    description: "Action to select every activity log event type",
  },
  clearEventTypes: {
    defaultMessage: "Clear",
    id: "FZLS2UNMjT",
    description: "Action to clear the activity log event type filter",
  },
  noMatchingEventTypes: {
    defaultMessage: "No event types match your search.",
    id: "UeLBtvYSfh",
    description: "Empty search state for the activity log event type picker",
  },
  removeEventType: {
    defaultMessage: "Remove {eventType}",
    id: "+WsHQLSMmY",
    description: "Accessible label for removing an event type filter",
  },
  memberInvitedEventType: {
    defaultMessage: "Member Invited",
    id: "PuJ3SEIiZZ",
    description: "Activity log event type label for member invitations",
  },
  memberInviteResentEventType: {
    defaultMessage: "Member Invite Resent",
    id: "e/c1fGj/DO",
    description: "Activity log event type label for resent member invitations",
  },
  memberInviteRevokedEventType: {
    defaultMessage: "Member Invite Revoked",
    id: "ewyaR7flkI",
    description: "Activity log event type label for revoked member invitations",
  },
  memberJoinedEventType: {
    defaultMessage: "Member Joined",
    id: "YWltwemH+8",
    description: "Activity log event type label for members joining the workspace",
  },
  memberRoleChangedEventType: {
    defaultMessage: "Member Role Changed",
    id: "E0iZCqdGpv",
    description: "Activity log event type label for member role changes",
  },
  memberRemovedEventType: {
    defaultMessage: "Member Removed",
    id: "zSXHu53J/P",
    description: "Activity log event type label for member removals",
  },
  memberLeftEventType: {
    defaultMessage: "Member Left",
    id: "0sHkme+8tb",
    description: "Activity log event type label for members who left the workspace themselves",
  },
  workspaceUpdatedEventType: {
    defaultMessage: "Workspace Updated",
    id: "Q3Ax2I3isM",
    description: "Activity log event type label for workspace updates",
  },
  workspaceArchivedEventType: {
    defaultMessage: "Workspace Archived",
    id: "JgUJ2cfTOt",
    description: "Activity log event type label for archived workspaces",
  },
  personalAccessTokenCreatedEventType: {
    defaultMessage: "Personal Access Token Created",
    id: "nrNj6bYo1e",
    description: "Activity log event type label for personal access token creation",
  },
  personalAccessTokenRevokedEventType: {
    defaultMessage: "Personal Access Token Revoked",
    id: "OD2Mw78kw/",
    description: "Activity log event type label for personal access token revocation",
  },
  organizationApiKeyCreatedEventType: {
    defaultMessage: "API Key Created",
    id: "JrA+jNfHXy",
    description: "Activity log event type label for creating an organization API key",
  },
  organizationApiKeyRevokedEventType: {
    defaultMessage: "API Key Revoked",
    id: "v5xbuERHHQ",
    description: "Activity log event type label for revoking an organization API key",
  },
  integrationConnectedEventType: {
    defaultMessage: "Integration Connected",
    id: "qsKNiCPt7J",
    description: "Activity log event type label for connected integrations",
  },
  integrationDisconnectedEventType: {
    defaultMessage: "Integration Disconnected",
    id: "mVt29nZn4/",
    description: "Activity log event type label for disconnected integrations",
  },
  integrationCredentialRevealedEventType: {
    defaultMessage: "Integration Credential Revealed",
    id: "7tupY+pWK7",
    description: "Activity log event type label for revealed integration credentials",
  },
  integrationCredentialRotatedEventType: {
    defaultMessage: "Integration Credential Rotated",
    id: "fxhMfbdDxC",
    description: "Activity log event type label for rotated integration credentials",
  },
  projectCreatedEventType: {
    defaultMessage: "Project Created",
    id: "KEApTsZDLT",
    description: "Activity log event type label for project creation",
  },
  projectDeletedEventType: {
    defaultMessage: "Project Deleted",
    id: "KZCeYDEUrd",
    description: "Activity log event type label for project deletion",
  },
  projectSettingsChangedEventType: {
    defaultMessage: "Project Settings Changed",
    id: "6swneZPw1x",
    description: "Activity log event type label for project settings changes",
  },
  projectStringsUpdatedEventType: {
    defaultMessage: "Project Strings Updated",
    id: "l1G7XLzm4n",
    description: "Activity log event type label for strings created or updated in bulk",
  },
  glossaryCreatedEventType: {
    defaultMessage: "Glossary Created",
    id: "niVQ/efJm6",
    description: "Activity log event type label for glossary creation",
  },
  glossaryDeletedEventType: {
    defaultMessage: "Glossary Deleted",
    id: "p46MXtZbsQ",
    description: "Activity log event type label for glossary deletion",
  },
  glossaryImportedEventType: {
    defaultMessage: "Glossary Imported",
    id: "xPJS2krjks",
    description: "Activity log event type label for glossary imports",
  },
  glossaryExportedEventType: {
    defaultMessage: "Glossary Exported",
    id: "+7Y3hMdLcS",
    description: "Activity log event type label for glossary exports",
  },
  glossaryProjectAttachedEventType: {
    defaultMessage: "Glossary Project Attached",
    id: "1weHpJduuv",
    description: "Activity log event type label for attaching a glossary to a project",
  },
  glossaryProjectDetachedEventType: {
    defaultMessage: "Glossary Project Detached",
    id: "PnvBts6aih",
    description: "Activity log event type label for detaching a glossary from a project",
  },
  translationMemoryCreatedEventType: {
    defaultMessage: "Translation Memory Created",
    id: "wRbiydtdN8",
    description: "Activity log event type label for translation memory creation",
  },
  translationMemoryDeletedEventType: {
    defaultMessage: "Translation Memory Deleted",
    id: "+aMfkDjWcF",
    description: "Activity log event type label for translation memory deletion",
  },
  translationMemoryImportedEventType: {
    defaultMessage: "Translation Memory Imported",
    id: "OaCoyjeTFP",
    description: "Activity log event type label for translation memory imports",
  },
  translationMemoryExportedEventType: {
    defaultMessage: "Translation Memory Exported",
    id: "7u4XqrtDZ0",
    description: "Activity log event type label for translation memory exports",
  },
  translationMemoryEntriesDeletedEventType: {
    defaultMessage: "Translation Memory Entries Deleted",
    id: "iFy5aFSPQZ",
    description: "Activity log event type label for deleting translation memory entries",
  },
  translationMemoryProjectAttachedEventType: {
    defaultMessage: "Translation Memory Project Attached",
    id: "nn5YVrUh9W",
    description: "Activity log event type label for attaching translation memory to a project",
  },
  translationMemoryProjectDetachedEventType: {
    defaultMessage: "Translation Memory Project Detached",
    id: "WMQy9MxPzs",
    description: "Activity log event type label for detaching translation memory from a project",
  },
  translationMemoryPromotedEventType: {
    defaultMessage: "Translation Memory Promoted",
    id: "R/8yOcxu9S",
    description:
      "Activity log event type label for promoting approved translations into a Master TM",
  },
  translationMemoryActionRejectedEventType: {
    defaultMessage: "Translation Memory Action Rejected",
    id: "V9EOgHjiEJ",
    description: "Activity log event type label for a rejected translation memory action",
  },
  jobCreatedEventType: {
    defaultMessage: "Job Created",
    id: "GlcR7TOaql",
    description: "Activity log event type label for job creation",
  },
  jobCancelledEventType: {
    defaultMessage: "Job Cancelled",
    id: "2gIxGrBEow",
    description: "Activity log event type label for job cancellation",
  },
  jobDeletedEventType: {
    defaultMessage: "Job Deleted",
    id: "W3hoQH3JcO",
    description: "Activity log event type label for job deletion",
  },
  jobFailedEventType: {
    defaultMessage: "Job Failed",
    id: "dnuXZ5sBJ3",
    description: "Activity log event type label for job failure",
  },
  jobUpdatedEventType: {
    defaultMessage: "Job Updated",
    id: "knAumzrJwC",
    description: "Activity log event type label for job detail changes",
  },
  jobRetriedEventType: {
    defaultMessage: "Job Retried",
    id: "NfuqoqqC9O",
    description: "Activity log event type label for a job sent back to the queue",
  },
  jobCompletedEventType: {
    defaultMessage: "Job Done",
    id: "FnhULiYIKg",
    description: "Activity log event type label for a job marked done",
  },
  jobClaimedEventType: {
    defaultMessage: "Job Claimed",
    id: "H7KKMLg6VT",
    description: "Activity log event type label for a person taking a job given to a group",
  },
  jobAcceptedEventType: {
    defaultMessage: "Job Accepted",
    id: "fuc1N2+Kuo",
    description: "Activity log event type label for a person accepting a job given to them",
  },
  jobDeclinedEventType: {
    defaultMessage: "Job Declined",
    id: "4v3BEEwD1E",
    description:
      "Activity log event type label for a person declining a job given or offered to them",
  },
  jobReferenceFileOpenedEventType: {
    defaultMessage: "Reference File Opened",
    id: "W5N7Ty8lUf",
    description:
      "Activity log event type label for a person reading or downloading a reference file of a job, such as a brief",
  },
  jobReleasedEventType: {
    defaultMessage: "Job Released",
    id: "irMJCpX4wN",
    description: "Activity log event type label for a person giving a job back to its group",
  },
  jobReopenedEventType: {
    defaultMessage: "Job Reopened",
    id: "RD7qaugEET",
    description:
      "Activity log event type label for a done job that opened again because a reviewer sent one of its strings back",
  },
  jobOpenedEventType: {
    defaultMessage: "Job Opened",
    id: "V7rpQYvLmm",
    description:
      "Activity log event type label for a job that opened when the job before it was finished",
  },
  automationRunStartedEventType: {
    defaultMessage: "Automation Run Started",
    id: "Rrk/UZvARR",
    description: "Activity log event type label for automation runs",
  },
  automationEnabledEventType: {
    defaultMessage: "Automation Turned On",
    id: "aczR5R9zCc",
    description: "Activity log event type label for enabling automations",
  },
  automationDisabledEventType: {
    defaultMessage: "Automation Turned Off",
    id: "/3ESGHDZFW",
    description: "Activity log event type label for disabling automations",
  },
  automationCreatedEventType: {
    defaultMessage: "Automation Created",
    id: "8jiuCoyVpa",
    description: "Activity log event type label for creating automations",
  },
  automationDeletedEventType: {
    defaultMessage: "Automation Deleted",
    id: "ZdtDJMNEWA",
    description: "Activity log event type label for deleting automations",
  },
  visualWorkflowCreatedEventType: {
    defaultMessage: "Visual Workflow Created",
    id: "+RFsBEni8d",
    description: "Activity log event type label for creating visual workflows",
  },
  visualWorkflowDeletedEventType: {
    defaultMessage: "Visual Workflow Deleted",
    id: "/SBxHj0JY1",
    description: "Activity log event type label for deleting visual workflows",
  },
  visualWorkflowPublishedEventType: {
    defaultMessage: "Visual Workflow Published",
    id: "5ZRJIF2YEf",
    description: "Activity log event type label for publishing visual workflows",
  },
  visualWorkflowEnabledEventType: {
    defaultMessage: "Visual Workflow Turned On",
    id: "Oj1pYdufKV",
    description: "Activity log event type label for enabling visual workflows",
  },
  visualWorkflowDisabledEventType: {
    defaultMessage: "Visual Workflow Turned Off",
    id: "zA3iLhTdFG",
    description: "Activity log event type label for disabling visual workflows",
  },
  visualWorkflowRunStartedEventType: {
    defaultMessage: "Visual Workflow Run Started",
    id: "/jSn20wHsp",
    description: "Activity log event type label for visual workflow runs",
  },
  visualWorkflowApprovalRequestedEventType: {
    defaultMessage: "Visual Workflow Approval Requested",
    id: "tOii2mJ8OS",
    description: "Activity log event type label for visual workflow approval requests",
  },
  visualWorkflowApprovalDecidedEventType: {
    defaultMessage: "Visual Workflow Approval Decided",
    id: "0NzbW+DFmc",
    description: "Activity log event type label for visual workflow approval decisions",
  },
  queryCreatedEventType: {
    defaultMessage: "Query Created",
    id: "Ds+zJSK1Kp",
    description: "Activity log event type label for creating a Query",
  },
  queryDeletedEventType: {
    defaultMessage: "Query Deleted",
    id: "VSw3JkkdYk",
    description: "Activity log event type label for deleting a Query",
  },
  queryImportedEventType: {
    defaultMessage: "Queries Imported",
    id: "HsTC/VyFCY",
    description: "Activity log event type label for importing Queries",
  },
  fileUploadedEventType: {
    defaultMessage: "File Uploaded",
    id: "b0hzgbcjSl",
    description: "Activity log event type label for file uploads",
  },
  fileTranslationsImportedEventType: {
    defaultMessage: "File Translations Imported",
    id: "fKmUmenDYW",
    description: "Activity log event type label for file translation imports",
  },
  stringSegmentTranslationUpdatedEventType: {
    defaultMessage: "String Translation Updated",
    id: "rGgaa02kAU",
    description: "Activity log event type label for string translation edits",
  },
  stringSegmentApprovedEventType: {
    defaultMessage: "String Approved",
    id: "4IGqbe4A0j",
    description: "Activity log event type label for string approval",
  },
  stringSegmentStatusChangedEventType: {
    defaultMessage: "String Status Changed",
    id: "NtW3KnFblK",
    description: "Activity log event type label for string status changes",
  },
  stringSegmentHiddenEventType: {
    defaultMessage: "String Hidden",
    id: "Qw3AuwhQJ4",
    description: "Activity log event type label for hiding strings",
  },
  stringSegmentUnhiddenEventType: {
    defaultMessage: "String Unhidden",
    id: "ZJtpLzte1C",
    description: "Activity log event type label for unhiding strings",
  },
  stringSegmentSourceApprovedEventType: {
    defaultMessage: "Source Text Approved",
    id: "SXAmK4pax0",
    description: "Activity log event type label for approving strings' source text",
  },
  stringSegmentSourceReviewRequestedEventType: {
    defaultMessage: "Source Text Sent to Review",
    id: "zM61P36f3I",
    description: "Activity log event type label for sending strings' source text back to review",
  },
  stringSegmentLockedEventType: {
    defaultMessage: "String Locked",
    id: "79CAb1uFN6",
    description: "Activity log event type label for locking strings",
  },
  stringSegmentUnlockedEventType: {
    defaultMessage: "String Unlocked",
    id: "4pUrDejiya",
    description: "Activity log event type label for unlocking strings",
  },
  stringSegmentCommentedEventType: {
    defaultMessage: "String Commented",
    id: "o2Y08elyIM",
    description: "Activity log event type label for string comments",
  },
  stringSegmentCommentsDeletedEventType: {
    defaultMessage: "String Comments Deleted",
    id: "r8E8CfpEAE",
    description: "Activity log event type label for deleting the comments on strings",
  },
  stringSegmentQaFindingIgnoredEventType: {
    defaultMessage: "QA Issue Ignored",
    id: "GILUuurR/X",
    description: "Activity log event type label for ignoring a QA issue on a string",
  },
  stringSegmentQaFindingReopenedEventType: {
    defaultMessage: "QA Issue Reopened",
    id: "txxyAMPLMK",
    description: "Activity log event type label for reopening an ignored QA issue",
  },
  stringSegmentQaErrorMarkedEventType: {
    defaultMessage: "QA Error Marked",
    id: "6WivSePJSg",
    description: "Activity log event type label for a reviewer marking an error on a string",
  },
  stringSegmentQaErrorRemovedEventType: {
    defaultMessage: "QA Error Removed",
    id: "QxBFRydDQa",
    description: "Activity log event type label for removing an error a reviewer marked",
  },
  stringSegmentQaFindingReclassifiedEventType: {
    defaultMessage: "QA Issue Reclassified",
    id: "nK3xiP1Ksx",
    description: "Activity log event type label for changing a QA issue's category or severity",
  },
  membershipEventGroup: {
    defaultMessage: "Membership",
    id: "3Di0YY2oCY",
    description: "Activity log event type group for membership changes",
  },
  workspaceEventGroup: {
    defaultMessage: "Workspace",
    id: "aywt09Rd3f",
    description: "Activity log event type group for workspace changes",
  },
  accessEventGroup: {
    defaultMessage: "Access",
    id: "1B4aT4LjmI",
    description: "Activity log event type group for access credentials",
  },
  integrationEventGroup: {
    defaultMessage: "Integrations",
    id: "uGEhX6O1Cq",
    description: "Activity log event type group for integrations",
  },
  projectEventGroup: {
    defaultMessage: "Projects",
    id: "PtuAq3jpEr",
    description: "Activity log event type group for projects",
  },
  glossaryEventGroup: {
    defaultMessage: "Glossaries",
    id: "jzcCuqtaG/",
    description: "Activity log event type group for glossaries",
  },
  translationMemoryEventGroup: {
    defaultMessage: "Translation memory",
    id: "c8j3V+HaKx",
    description: "Activity log event type group for translation memory",
  },
  jobEventGroup: {
    defaultMessage: "Jobs",
    id: "bOrc6CzqiC",
    description: "Activity log event type group for jobs",
  },
  automationEventGroup: {
    defaultMessage: "Automations",
    id: "JA+rxr35jC",
    description: "Activity log event type group for automations",
  },
  visualWorkflowEventGroup: {
    defaultMessage: "Visual workflows",
    id: "aV3ehfeMLX",
    description: "Activity log event type group for visual workflows",
  },
  queryEventGroup: {
    defaultMessage: "Queries",
    id: "c2AEweY0yB",
    description: "Activity log event type group for Queries",
  },
  fileEventGroup: {
    defaultMessage: "Files",
    id: "gWW0AlUbAk",
    description: "Activity log event type group for files",
  },
  stringSegmentEventGroup: {
    defaultMessage: "Strings",
    id: "HAcQZdyjXj",
    description: "Activity log event type group for string segments",
  },
  dictionaryEventGroup: {
    defaultMessage: "Dictionaries",
    id: "TWTIbFfjVV",
    description: "Activity log event type group for spellcheck dictionaries",
  },
  linkedDomainEventGroup: {
    defaultMessage: "Linked domains",
    id: "scjKnowuFr",
    description: "Activity log event type group for linked domains",
  },
  dictionaryWordsAddedEventType: {
    defaultMessage: "Dictionary Words Added",
    id: "+wTJUkMgVe",
    description: "Activity log event type label for dictionary_words_added",
  },
  dictionaryWordsRemovedEventType: {
    defaultMessage: "Dictionary Words Removed",
    id: "ahNdpHscf4",
    description: "Activity log event type label for dictionary_words_removed",
  },
  dictionaryWordsMovedEventType: {
    defaultMessage: "Dictionary Words Moved",
    id: "doIhMVjk4x",
    description: "Activity log event type label for dictionary_words_moved",
  },
  dictionaryWordMatchCaseChangedEventType: {
    defaultMessage: "Dictionary Match Case Changed",
    id: "wKY0lyEwEI",
    description: "Activity log event type label for dictionary_word_match_case_changed",
  },
  dictionaryUpdatedEventType: {
    defaultMessage: "Dictionary Updated",
    id: "cpbWCzBlgH",
    description: "Activity log event type label for dictionary_updated",
  },
  dictionaryStatusChangedEventType: {
    defaultMessage: "Dictionary Status Changed",
    id: "as8PrMRMZ4",
    description: "Activity log event type label for dictionary_status_changed",
  },
  dictionaryCreatedEventType: {
    defaultMessage: "Dictionary Created",
    id: "vlJmij48Pk",
    description: "Activity log event type label for dictionary creation",
  },
  dictionaryDeletedEventType: {
    defaultMessage: "Dictionary Deleted",
    id: "s6NLAIiQ6o",
    description: "Activity log event type label for dictionary deletion",
  },
  dictionaryImportedEventType: {
    defaultMessage: "Dictionary Imported",
    id: "vdeP2Xo4gi",
    description: "Activity log event type label for dictionary word imports",
  },
  dictionaryProjectAttachedEventType: {
    defaultMessage: "Dictionary Project Attached",
    id: "M20HVGjx7C",
    description: "Activity log event type label for attaching a dictionary to a project",
  },
  linkedDomainCreatedEventType: {
    defaultMessage: "Linked Domain Created",
    id: "/rZ4ZyulJi",
    description: "Activity log event type label for creating a linked domain",
  },
  linkedDomainVerifiedEventType: {
    defaultMessage: "Linked Domain Verified",
    id: "x/ixOXudXh",
    description: "Activity log event type label for verifying a linked domain",
  },
  linkedDomainCancelledEventType: {
    defaultMessage: "Linked Domain Cancelled",
    id: "qBpW7LbE1Z",
    description: "Activity log event type label for cancelling a linked domain claim",
  },
  linkedDomainMarketsChangedEventType: {
    defaultMessage: "Linked Domain Markets Changed",
    id: "R/hnP/HG+W",
    description: "Activity log event type label for changing linked domain markets",
  },
  actorLabel: {
    defaultMessage: "Actor",
    id: "DsCAD1RMQU",
    description: "Label for the activity log actor filter",
  },
  allActors: {
    defaultMessage: "All actors",
    id: "lx599Z7rNo",
    description: "Option for showing activity from every actor",
  },
  selectedActor: {
    defaultMessage: "Selected member",
    id: "/xTdcZI0Vn",
    description: "Fallback label for a selected user absent from the current activity page",
  },
  systemActor: {
    defaultMessage: "System",
    id: "hG2aICUYGv",
    description: "Activity log actor filter option for system events",
  },
  agentActor: {
    defaultMessage: "Agent",
    id: "8U3urKYKTg",
    description: "Activity log actor filter option for agent events",
  },
  apiKeyActor: {
    defaultMessage: "API credential",
    id: "WPxe7oDZ6H",
    description: "Activity log actor filter option for API credential events",
  },
  rangeLabel: {
    defaultMessage: "Date range",
    id: "rw3sEB416D",
    description: "Label for the activity log time range filter",
  },
  range24h: {
    defaultMessage: "Last 24 hours",
    id: "HxXrdebYXD",
    description: "Activity log range option for the last 24 hours",
  },
  range7d: {
    defaultMessage: "Last 7 days",
    id: "P5PPN7NCNo",
    description: "Activity log range option for the last 7 days",
  },
  range30d: {
    defaultMessage: "Last 30 days",
    id: "GjSV4h+zSK",
    description: "Activity log range option for the last 30 days",
  },
  rangeAll: {
    defaultMessage: "All time",
    id: "z3rfJZn/iw",
    description: "Activity log range option for all time",
  },
  activityListLabel: {
    defaultMessage: "Workspace activity",
    id: "RVgaLGNH6a",
    description: "Accessible label for the activity log list",
  },
  loading: {
    defaultMessage: "Loading activity…",
    id: "6At7mQKfX7",
    description: "Loading state for activity logs",
  },
  emptyTitle: {
    defaultMessage: "No activity yet",
    id: "qzupTaytsB",
    description: "Empty state title for activity logs",
  },
  emptyDescription: {
    defaultMessage: "Changes made by workspace operators will appear here.",
    id: "0nWdyNoMtT",
    description: "Empty state description for activity logs",
  },
  loadErrorTitle: {
    defaultMessage: "Couldn't load activity logs",
    id: "gprBkxGY/y",
    description: "Error title when activity logs fail to load",
  },
  loadErrorFallback: {
    defaultMessage: "Try again in a moment.",
    id: "3DTP0kcy7g",
    description: "Fallback error description for activity logs",
  },
  clearFilters: {
    defaultMessage: "Clear filters",
    id: "nOnn7HtqN6",
    description: "Button to clear activity log filters",
  },
  loadMore: {
    defaultMessage: "Load more",
    id: "z4rY7Y3WKu",
    description: "Load more button for activity logs",
  },
  eventDescription: {
    defaultMessage: "{actor} {action}{target}",
    id: "MpneVvPxE9",
    description: "Human-readable activity log event sentence",
  },
  viaApiKey: {
    defaultMessage: "via {name}",
    id: "nVpf5SOxZJ",
    description: "Shows the API key used to perform an activity",
  },
  viaApiKeyWithPrefix: {
    defaultMessage: "via {name} ({prefix})",
    id: "EKx1s7RxNY",
    description: "Shows the API key name and prefix used to perform an activity",
  },
  filterByActor: {
    defaultMessage: "Show activity by {name}",
    id: "XzWD0aBfVa",
    description: "Accessible label for filtering activity logs to one user",
  },
  filterByApiKey: {
    defaultMessage: "Show activity from {name}",
    id: "zfkygqA3L+",
    description: "Accessible label for filtering activity logs to one API key",
  },
  viewApiKeys: {
    defaultMessage: "Open API keys",
    id: "OHXGeaHgF2",
    description: "Link from an activity actor to the workspace API keys page",
  },
  showDetails: {
    defaultMessage: "Show details",
    id: "/t0AsVdAjV",
    description: "Expands granular audit fields for one activity",
  },
  detailsLabel: {
    defaultMessage: "Audit details",
    id: "IlhKG5f3r5",
    description: "Accessible label for the expanded activity audit panel",
  },
  actorKindDetail: {
    defaultMessage: "Actor kind",
    id: "dZ204EcI3R",
    description: "Audit detail label for the actor kind",
  },
  userIdDetail: {
    defaultMessage: "User ID",
    id: "mv0siYdD9f",
    description: "Audit detail label for the actor user ID",
  },
  credentialIdDetail: {
    defaultMessage: "API key ID",
    id: "QxO48L3N9f",
    description: "Audit detail label for the actor API key ID",
  },
  credentialNameDetail: {
    defaultMessage: "API key name",
    id: "eJnqaPixXK",
    description: "Audit detail label for the actor API key name",
  },
  keyPrefixDetail: {
    defaultMessage: "API key prefix",
    id: "TWTSM0Nfet",
    description: "Audit detail label for the actor API key prefix",
  },
  eventTypeDetail: {
    defaultMessage: "Event",
    id: "bKPrJiNBf6",
    description: "Audit detail label for the activity event type",
  },
  targetKindDetail: {
    defaultMessage: "Target kind",
    id: "wx9aaNej3W",
    description: "Audit detail label for the activity target kind",
  },
  targetIdDetail: {
    defaultMessage: "Target ID",
    id: "Sqn6+LQmY6",
    description: "Audit detail label for the activity target ID",
  },
  occurredAtDetail: {
    defaultMessage: "Occurred",
    id: "Pnbp7F2YBu",
    description: "Audit detail label for the activity timestamp",
  },
  payloadDetail: {
    defaultMessage: "Payload",
    id: "cF190Fnmgc",
    description: "Audit detail label for the safe activity payload",
  },
  selectedApiKey: {
    defaultMessage: "Selected API key",
    id: "TREQw433nk",
    description: "Fallback label for a selected API key absent from the current activity page",
  },
  memberInvitedAction: {
    defaultMessage: "invited a member",
    id: "1xfAnPlbdy",
    description: "Action for a member invitation activity",
  },
  memberInviteResentAction: {
    defaultMessage: "resent a member invitation",
    id: "C2s1+2PcGk",
    description: "Action for a resent member invitation activity",
  },
  memberInviteRevokedAction: {
    defaultMessage: "revoked a member invitation",
    id: "QpVjJkSa/W",
    description: "Action for a revoked member invitation activity",
  },
  memberJoinedAction: {
    defaultMessage: "joined the workspace",
    id: "TjhkeaKNqh",
    description: "Action for a member joined activity",
  },
  memberRoleChangedAction: {
    defaultMessage: "changed a member's role",
    id: "ZJldmeEodt",
    description: "Action for a changed member role activity",
  },
  memberRemovedAction: {
    defaultMessage: "removed a member",
    id: "R32W5WVswi",
    description: "Action for a removed member activity",
  },
  memberLeftAction: {
    defaultMessage: "left the workspace",
    id: "ZVIyFNqsnD",
    description: "Action for a member who left the workspace themselves",
  },
  workspaceUpdatedAction: {
    defaultMessage: "updated workspace settings",
    id: "QJD09qoHFD",
    description: "Action for a workspace settings activity",
  },
  workspaceAiSwitchedOffAction: {
    defaultMessage: "switched AI off for the workspace",
    id: "3JOvLW90D2",
    description: "Action for an admin switching AI off for the workspace",
  },
  workspaceAiSwitchedOnAction: {
    defaultMessage: "switched AI on for the workspace",
    id: "OKPnA8fU+H",
    description: "Action for an admin switching AI on for the workspace",
  },
  teamAiSwitchedOffAction: {
    defaultMessage: "switched AI off for a team",
    id: "E1NsPM5CD1",
    description: "Action for an admin switching AI off for a team",
  },
  teamAiSwitchedOnAction: {
    defaultMessage: "switched AI on for a team",
    id: "do/s/RjEVO",
    description: "Action for an admin switching AI on for a team",
  },
  projectAiSwitchedOffAction: {
    defaultMessage: "switched AI off for a project",
    id: "oDcN4Y/oet",
    description: "Action for someone switching AI off for a project",
  },
  projectAiSwitchedOnAction: {
    defaultMessage: "switched AI on for a project",
    id: "vi8bIks0Me",
    description: "Action for someone switching AI on for a project",
  },
  workspaceArchivedAction: {
    defaultMessage: "archived the workspace",
    id: "MAb2UWyPPS",
    description: "Action for a workspace archived activity",
  },
  personalAccessTokenCreatedAction: {
    defaultMessage: "created a personal access token",
    id: "rkBJkeQXS6",
    description: "Action for a personal access token creation activity",
  },
  personalAccessTokenRevokedAction: {
    defaultMessage: "revoked a personal access token",
    id: "KUk2sS3WzB",
    description: "Action for a personal access token revocation activity",
  },
  organizationApiKeyCreatedAction: {
    defaultMessage: "created an API key",
    id: "G03HnOcSA7",
    description: "Action for an organization API key creation activity",
  },
  organizationApiKeyRevokedAction: {
    defaultMessage: "revoked an API key",
    id: "0iCmLfILOO",
    description: "Action for an organization API key revocation activity",
  },
  integrationConnectedAction: {
    defaultMessage: "connected an integration",
    id: "GMqTpOh8aZ",
    description: "Action for an integration connection activity",
  },
  integrationDisconnectedAction: {
    defaultMessage: "disconnected an integration",
    id: "d7IQwgk/dt",
    description: "Action for an integration disconnection activity",
  },
  integrationCredentialRevealedAction: {
    defaultMessage: "revealed an integration credential",
    id: "+S1jk6jfe8",
    description: "Action for an integration credential reveal activity",
  },
  integrationCredentialRotatedAction: {
    defaultMessage: "rotated an integration credential",
    id: "5oTR8PfQti",
    description: "Action for an integration credential rotation activity",
  },
  projectCreatedAction: {
    defaultMessage: "created a project",
    id: "ENauN48xg5",
    description: "Action for a project creation activity",
  },
  projectDeletedAction: {
    defaultMessage: "deleted a project",
    id: "fSTcFbGhuZ",
    description: "Action for a project deletion activity",
  },
  projectSettingsChangedAction: {
    defaultMessage: "changed project settings",
    id: "ZJQEqdYVdl",
    description: "Action for a project settings activity",
  },
  projectStringsUpdatedAction: {
    defaultMessage: "updated project strings",
    id: "LCEhMig6eV",
    description: "Action for strings created or updated in bulk",
  },
  glossaryCreatedAction: {
    defaultMessage: "created a glossary",
    id: "e0taRiVgjL",
    description: "Action for a glossary creation activity",
  },
  glossaryDeletedAction: {
    defaultMessage: "deleted a glossary",
    id: "08svfZAX+A",
    description: "Action for a glossary deletion activity",
  },
  glossaryImportedAction: {
    defaultMessage: "imported a glossary",
    id: "3gQZQhrwGd",
    description: "Action for a glossary import activity",
  },
  glossaryExportedAction: {
    defaultMessage: "exported a glossary",
    id: "mYvtIxq6nm",
    description: "Action for a glossary export activity",
  },
  glossaryProjectAttachedAction: {
    defaultMessage: "attached a glossary to a project",
    id: "8AAU54/Ifs",
    description: "Action for attaching a glossary to a project",
  },
  glossaryProjectDetachedAction: {
    defaultMessage: "detached a glossary from a project",
    id: "aS+CWaJmSS",
    description: "Action for detaching a glossary from a project",
  },
  translationMemoryCreatedAction: {
    defaultMessage: "created translation memory",
    id: "CI8KudXI0N",
    description: "Action for a translation memory creation activity",
  },
  translationMemoryDeletedAction: {
    defaultMessage: "deleted translation memory",
    id: "ubBkJvCd51",
    description: "Action for a translation memory deletion activity",
  },
  translationMemoryImportedAction: {
    defaultMessage: "imported translation memory",
    id: "TYisbjRrWY",
    description: "Action for a translation memory import activity",
  },
  translationMemoryExportedAction: {
    defaultMessage: "exported translation memory",
    id: "HsKYBaml0e",
    description: "Action for a translation memory export activity",
  },
  translationMemoryEntriesDeletedAction: {
    defaultMessage: "deleted translation memory entries",
    id: "qjmszbKIig",
    description: "Action for deleting entries from a translation memory",
  },
  translationMemoryProjectAttachedAction: {
    defaultMessage: "attached translation memory to a project",
    id: "HSs8QGWi6n",
    description: "Action for attaching translation memory to a project",
  },
  translationMemoryProjectDetachedAction: {
    defaultMessage: "detached translation memory from a project",
    id: "sz2LfqYMb0",
    description: "Action for detaching translation memory from a project",
  },
  translationMemoryPromotedAction: {
    defaultMessage: "promoted approved translations into a Master TM",
    id: "oXsfI/72fp",
    description: "Action for promoting approved project translations into a Master TM",
  },
  translationMemoryActionRejectedAction: {
    defaultMessage: "was denied a translation memory action",
    id: "5T9j+Au8xH",
    description: "Action for a rejected translation memory action activity",
  },
  jobCreatedAction: {
    defaultMessage: "created a job",
    id: "H81hDnXoeT",
    description: "Action for job creation",
  },
  jobCancelledAction: {
    defaultMessage: "cancelled a job",
    id: "mDY8Zlbd4D",
    description: "Action for job cancellation",
  },
  jobDeletedAction: {
    defaultMessage: "deleted a job",
    id: "GJJdbkKQYv",
    description: "Action for job deletion",
  },
  jobFailedAction: {
    defaultMessage: "recorded a failed job",
    id: "xOg2DDTtXl",
    description: "Action for job failure",
  },
  jobUpdatedAction: {
    defaultMessage: "updated a job",
    id: "Nwo7t+Ovaq",
    description: "Action for job detail changes",
  },
  jobRetriedAction: {
    defaultMessage: "retried a job",
    id: "C7roe81PQS",
    description: "Action for a job sent back to the queue",
  },
  jobCompletedAction: {
    defaultMessage: "marked a job done",
    id: "un+E6F9b2b",
    description: "Action for a job marked done",
  },
  jobClaimedAction: {
    defaultMessage: "claimed a job",
    id: "Ubh3SqMCz1",
    description: "Action for a person taking a job given to a group they are in",
  },
  jobAcceptedAction: {
    defaultMessage: "accepted a job",
    id: "CwZAHZR4Ji",
    description: "Action for a person saying they will do a job given to them",
  },
  jobDeclinedAction: {
    defaultMessage: "declined a job",
    id: "BM3igUikE2",
    description: "Action for a person saying no to a job given or offered to them",
  },
  unknownEventAction: {
    defaultMessage: "made a change",
    id: "Kp5HzxxQPz",
    description:
      "Action phrase for an activity log event this version of the app does not know yet",
  },
  jobReferenceFileOpenedAction: {
    defaultMessage: "opened a reference file",
    id: "9W5jDBwzBw",
    description:
      "Action for a person reading or downloading a reference file of a job, such as a brief. The job's name follows",
  },
  jobReleasedAction: {
    defaultMessage: "gave a job back to its group",
    id: "iGkWGhg6aV",
    description: "Action for a person giving a job they claimed back to the group it was given to",
  },
  jobReopenedAction: {
    defaultMessage: "reopened a job by sending a string back",
    id: "nH/LCss84F",
    description:
      "Action for a reviewer whose send back opened the translator's done job again, so they can fix the string",
  },
  jobOpenedAction: {
    defaultMessage: "opened a job after the one before it ended",
    id: "+C2rzTdIGx",
    description:
      "Action for a job that opened when the job it waited for was marked done or cancelled",
  },
  automationRunStartedAction: {
    defaultMessage: "started an automation run",
    id: "U76tWGMJVU",
    description: "Action for starting an automation run",
  },
  automationEnabledAction: {
    defaultMessage: "turned on an automation",
    id: "IuObjOdwjU",
    description: "Action for enabling an automation",
  },
  automationDisabledAction: {
    defaultMessage: "turned off an automation",
    id: "yiErueZE3y",
    description: "Action for disabling an automation",
  },
  automationCreatedAction: {
    defaultMessage: "created an automation",
    id: "9Cs6CzvjiC",
    description: "Action for creating an automation",
  },
  automationDeletedAction: {
    defaultMessage: "deleted an automation",
    id: "Gl+LobSOlL",
    description: "Action for deleting an automation",
  },
  visualWorkflowCreatedAction: {
    defaultMessage: "created a visual workflow",
    id: "vwjPgomhSV",
    description: "Action for creating a visual workflow",
  },
  visualWorkflowDeletedAction: {
    defaultMessage: "deleted a visual workflow",
    id: "XOFGS0/TGY",
    description: "Action for deleting a visual workflow",
  },
  visualWorkflowPublishedAction: {
    defaultMessage: "published a visual workflow",
    id: "qF8Df1EKi9",
    description: "Action for publishing a visual workflow",
  },
  visualWorkflowEnabledAction: {
    defaultMessage: "turned on a visual workflow",
    id: "nG+eUDlB/4",
    description: "Action for enabling a visual workflow",
  },
  visualWorkflowDisabledAction: {
    defaultMessage: "turned off a visual workflow",
    id: "cP1t/Kbbv0",
    description: "Action for disabling a visual workflow",
  },
  visualWorkflowRunStartedAction: {
    defaultMessage: "started a visual workflow run",
    id: "5lw2B8GGrH",
    description: "Action for starting a visual workflow run",
  },
  visualWorkflowApprovalRequestedAction: {
    defaultMessage: "requested visual workflow approval",
    id: "TgL4sBNIk6",
    description: "Action for requesting visual workflow approval",
  },
  visualWorkflowApprovalDecidedAction: {
    defaultMessage: "decided a visual workflow approval",
    id: "dT3mTxEcVn",
    description: "Action for deciding visual workflow approval",
  },
  queryCreatedAction: {
    defaultMessage: "created a query",
    id: "BAB3xRzd3f",
    description: "Action for creating a Query",
  },
  queryDeletedAction: {
    defaultMessage: "deleted a query",
    id: "eD/DPyafBd",
    description: "Action for deleting a Query",
  },
  queryImportedAction: {
    defaultMessage: "imported queries",
    id: "DuGUFMT/N4",
    description: "Action for importing Queries",
  },
  fileUploadedAction: {
    defaultMessage: "uploaded a file",
    id: "qICJFGMBSv",
    description: "Action for a file upload activity",
  },
  fileTranslationsImportedAction: {
    defaultMessage: "imported translations",
    id: "2evxUsSaO3",
    description: "Action for a file translation import activity",
  },
  stringSegmentTranslationUpdatedAction: {
    defaultMessage: "updated a translation",
    id: "ee8QZoTHdn",
    description: "Action for a string translation edit activity",
  },
  stringSegmentTranslationAddedAction: {
    defaultMessage: "added a translation",
    id: "l7fgs//RJp",
    description: "Action for an activity where a translation was written into an empty string",
  },
  translationModel: {
    defaultMessage: "Model: {model}",
    id: "9S5sl/r811",
    description:
      "Activity log meta line naming the AI model that wrote a translation, for example Claude Sonnet 4.5",
  },
  viewJob: {
    defaultMessage: "Open job",
    id: "clQGqsjezH",
    description: "Link from an activity log entry to the translation job that made the change",
  },
  stringSegmentApprovedAction: {
    defaultMessage: "approved a string",
    id: "9d14HnH3r+",
    description: "Action for a string approval activity",
  },
  stringSegmentStatusChangedAction: {
    defaultMessage: "changed a string status",
    id: "D4SMVMIcIp",
    description: "Action for a string status change activity",
  },
  stringSegmentHiddenAction: {
    defaultMessage: "hid a string",
    id: "e5w8XM92TM",
    description: "Action for a hidden string activity",
  },
  stringSegmentUnhiddenAction: {
    defaultMessage: "unhid a string",
    id: "LCaZaBXgAV",
    description: "Action for an unhidden string activity",
  },
  stringSegmentSourceApprovedAction: {
    defaultMessage: "approved source text",
    id: "3ajrlzwfuK",
    description: "Action for an activity in which strings' source text was approved",
  },
  stringSegmentSourceReviewRequestedAction: {
    defaultMessage: "sent source text back to review",
    id: "Zisildviwk",
    description: "Action for an activity in which strings' source text was sent back to review",
  },
  stringSegmentLockedAction: {
    defaultMessage: "locked a string",
    id: "Lhr+5G4eBn",
    description: "Action for a locked string activity",
  },
  stringSegmentUnlockedAction: {
    defaultMessage: "unlocked a string",
    id: "BfavHio26Z",
    description: "Action for an unlocked string activity",
  },
  stringSegmentCommentedAction: {
    defaultMessage: "commented on a string",
    id: "UKiNYTCKL8",
    description: "Action for a string comment activity",
  },
  stringSegmentCommentsDeletedAction: {
    defaultMessage: "deleted comments on strings",
    id: "YYnkhMFO9O",
    description: "Action for an activity of deleting the comments on one or several strings",
  },
  stringSegmentQaFindingIgnoredAction: {
    defaultMessage: "ignored a QA issue on a string",
    id: "hbSX2yIO8N",
    description: "Action for an activity of ignoring a QA issue on a string",
  },
  stringSegmentQaFindingReopenedAction: {
    defaultMessage: "reopened a QA issue on a string",
    id: "wEqR0mJ5/Y",
    description: "Action for an activity of reopening an ignored QA issue",
  },
  stringSegmentQaErrorMarkedAction: {
    defaultMessage: "marked an error on a string",
    id: "hvggN7KtwY",
    description: "Action for an activity of a reviewer marking an error on a string",
  },
  stringSegmentQaErrorRemovedAction: {
    defaultMessage: "removed a marked error from a string",
    id: "pL0SEIlNPa",
    description: "Action for an activity of removing an error a reviewer marked",
  },
  stringSegmentQaFindingReclassifiedAction: {
    defaultMessage: "reclassified a QA issue on a string",
    id: "IRMd8QiDhD",
    description: "Action for an activity of changing a QA issue's category or severity",
  },
  dictionaryWordsAddedAction: {
    defaultMessage: "added words to a dictionary",
    id: "dKS+gZzpGR",
    description: "Action for a dictionary_words_added activity",
  },
  dictionaryWordsRemovedAction: {
    defaultMessage: "removed words from a dictionary",
    id: "z4rUx70ZGg",
    description: "Action for a dictionary_words_removed activity",
  },
  dictionaryWordsMovedAction: {
    defaultMessage: "moved words in a dictionary",
    id: "+jrVrsKAA0",
    description: "Action for a dictionary_words_moved activity",
  },
  dictionaryWordMatchCaseChangedAction: {
    defaultMessage: "changed Match case for a word in a dictionary",
    id: "ZW/J/NEYUT",
    description: "Action for a dictionary_word_match_case_changed activity",
  },
  dictionaryUpdatedAction: {
    defaultMessage: "edited a dictionary",
    id: "/bKEaLk+lI",
    description: "Action for a dictionary_updated activity",
  },
  dictionaryStatusChangedAction: {
    defaultMessage: "changed a dictionary's status",
    id: "rKCj3l2D7p",
    description: "Action for a dictionary_status_changed activity",
  },
  dictionaryCreatedAction: {
    defaultMessage: "created a dictionary",
    id: "p+l9yp3+PH",
    description: "Action for a spellcheck dictionary creation activity",
  },
  dictionaryDeletedAction: {
    defaultMessage: "deleted a dictionary",
    id: "ids+317avp",
    description: "Action for a spellcheck dictionary deletion activity",
  },
  dictionaryImportedAction: {
    defaultMessage: "imported dictionary words",
    id: "Cz3dpIMRmN",
    description: "Action for a spellcheck dictionary word import activity",
  },
  dictionaryProjectAttachedAction: {
    defaultMessage: "attached a dictionary to a project",
    id: "lV7c6rxgZX",
    description: "Action for attaching a spellcheck dictionary to a project",
  },
  linkedDomainCreatedAction: {
    defaultMessage: "created a linked domain",
    id: "lEmnokrrS2",
    description: "Action for a linked domain creation activity",
  },
  linkedDomainVerifiedAction: {
    defaultMessage: "verified a linked domain",
    id: "7K7+VuCgvb",
    description: "Action for a linked domain verification activity",
  },
  linkedDomainCancelledAction: {
    defaultMessage: "cancelled a linked domain claim",
    id: "PyDhCP5QIy",
    description: "Action for a linked domain cancellation activity",
  },
  linkedDomainMarketsChangedAction: {
    defaultMessage: "changed linked domain markets",
    id: "HzMhwpgFt2",
    description: "Action for a linked domain market change activity",
  },
  webhookEndpointCreatedEventType: {
    defaultMessage: "Webhook Endpoint Created",
    id: "Y4ZDuaIEPV",
    description: "Activity log event type label for webhook endpoint created",
  },
  webhookEndpointCreatedAction: {
    defaultMessage: "added a webhook endpoint",
    id: "NFE4s2+MVp",
    description: "Activity log action for webhook endpoint created",
  },
  webhookEndpointUpdatedEventType: {
    defaultMessage: "Webhook Endpoint Updated",
    id: "AQ2cKmeFri",
    description: "Activity log event type label for webhook endpoint updated",
  },
  webhookEndpointUpdatedAction: {
    defaultMessage: "updated a webhook endpoint",
    id: "AUB4iqeq0/",
    description: "Activity log action for webhook endpoint updated",
  },
  notificationEmailUpdatedEventType: {
    defaultMessage: "Notification Email Updated",
    id: "B4ptyDCrL/",
    description: "Activity log event type label for a changed text of a notification email",
  },
  notificationEmailUpdatedAction: {
    defaultMessage: "changed the words of a notification email",
    id: "c19NpxrzFK",
    description: "Activity log action for a changed text of a notification email",
  },
  webhookEndpointDeletedEventType: {
    defaultMessage: "Webhook Endpoint Deleted",
    id: "/T/7uCXhU3",
    description: "Activity log event type label for webhook endpoint deleted",
  },
  webhookEndpointDeletedAction: {
    defaultMessage: "deleted a webhook endpoint",
    id: "ZC2V6sXxau",
    description: "Activity log action for webhook endpoint deleted",
  },
  webhookEndpointSecretRotatedEventType: {
    defaultMessage: "Webhook Secret Rotated",
    id: "23cNCf4Pzf",
    description: "Activity log event type label for webhook endpoint secret rotated",
  },
  webhookEndpointSecretRotatedAction: {
    defaultMessage: "rotated a webhook signing secret",
    id: "yuUUPOGzAZ",
    description: "Activity log action for webhook endpoint secret rotated",
  },
  cdnDestinationCreatedEventType: {
    defaultMessage: "CDN Destination Created",
    id: "173XL/3S70",
    description: "Activity log event type label for cdn destination created",
  },
  cdnDestinationCreatedAction: {
    defaultMessage: "added a CDN destination",
    id: "tY83B+cS+b",
    description: "Activity log action for cdn destination created",
  },
  cdnDestinationUpdatedEventType: {
    defaultMessage: "CDN Destination Updated",
    id: "YgXhmICSty",
    description: "Activity log event type label for cdn destination updated",
  },
  cdnDestinationUpdatedAction: {
    defaultMessage: "updated a CDN destination",
    id: "pnh890ym2u",
    description: "Activity log action for cdn destination updated",
  },
  cdnDestinationDeletedEventType: {
    defaultMessage: "CDN Destination Deleted",
    id: "VFR4FnBr2H",
    description: "Activity log event type label for cdn destination deleted",
  },
  cdnDestinationDeletedAction: {
    defaultMessage: "deleted a CDN destination",
    id: "16uENkF1Cz",
    description: "Activity log action for cdn destination deleted",
  },
  otaDistributionCreatedEventType: {
    defaultMessage: "OTA Distribution Created",
    id: "bZu8WSu4tY",
    description: "Activity log event type label for ota distribution created",
  },
  otaDistributionCreatedAction: {
    defaultMessage: "created an over-the-air distribution",
    id: "gFf/y1IqOt",
    description: "Activity log action for ota distribution created",
  },
  otaDistributionUpdatedEventType: {
    defaultMessage: "OTA Distribution Updated",
    id: "x5a5B38YnZ",
    description: "Activity log event type label for ota distribution updated",
  },
  otaDistributionUpdatedAction: {
    defaultMessage: "updated an over-the-air distribution",
    id: "oHfwjpu2Ru",
    description: "Activity log action for ota distribution updated",
  },
  otaDistributionReleasedEventType: {
    defaultMessage: "OTA Release Published",
    id: "eaQ/bhuqO+",
    description: "Activity log event type label for ota distribution released",
  },
  otaDistributionReleasedAction: {
    defaultMessage: "published an over-the-air release",
    id: "/WMRO5lYlg",
    description: "Activity log action for ota distribution released",
  },
  otaDistributionRotatedEventType: {
    defaultMessage: "OTA Distribution Rotated",
    id: "vcPfrsW8/o",
    description: "Activity log event type label for ota distribution rotated",
  },
  otaDistributionRotatedAction: {
    defaultMessage: "rotated an over-the-air distribution link",
    id: "eKqrePZxeF",
    description: "Activity log action for ota distribution rotated",
  },
  otaDistributionRevokedEventType: {
    defaultMessage: "OTA Distribution Revoked",
    id: "AVgFR11gVG",
    description: "Activity log event type label for ota distribution revoked",
  },
  otaDistributionRevokedAction: {
    defaultMessage: "revoked an over-the-air distribution",
    id: "wPR0dVkwxh",
    description: "Activity log action for ota distribution revoked",
  },
  otaDistributionMovedEventType: {
    defaultMessage: "OTA Distribution Moved",
    id: "38sVlapWO+",
    description: "Activity log event type label for ota distribution moved",
  },
  otaDistributionMovedAction: {
    defaultMessage: "moved an over-the-air distribution to another destination",
    id: "RVLz82jEyu",
    description: "Activity log action for ota distribution moved",
  },
  hyperlabExperimentCreatedEventType: {
    defaultMessage: "Experiment Created",
    id: "UmennLR9Dz",
    description: "Activity log event type label for hyperlab experiment created",
  },
  hyperlabExperimentCreatedAction: {
    defaultMessage: "created an experiment",
    id: "Bi+H8aUJ3Q",
    description: "Activity log action for hyperlab experiment created",
  },
  hyperlabExperimentUpdatedEventType: {
    defaultMessage: "Experiment Updated",
    id: "S4QTS0LF2z",
    description: "Activity log event type label for hyperlab experiment updated",
  },
  hyperlabExperimentUpdatedAction: {
    defaultMessage: "updated an experiment",
    id: "rHC3tf156T",
    description: "Activity log action for hyperlab experiment updated",
  },
  hyperlabExperimentStatusChangedEventType: {
    defaultMessage: "Experiment Status Changed",
    id: "GT0aXOzI+v",
    description: "Activity log event type label for hyperlab experiment status changed",
  },
  hyperlabExperimentStatusChangedAction: {
    defaultMessage: "changed the status of an experiment",
    id: "yMTgvlq5Lr",
    description: "Activity log action for hyperlab experiment status changed",
  },
  hyperlabExperimentDeletedEventType: {
    defaultMessage: "Experiment Deleted",
    id: "4rGo4ImPcJ",
    description: "Activity log event type label for hyperlab experiment deleted",
  },
  hyperlabExperimentDeletedAction: {
    defaultMessage: "deleted an experiment",
    id: "5fAb62awfF",
    description: "Activity log action for hyperlab experiment deleted",
  },
  tmsAgentAutomationUpdatedEventType: {
    defaultMessage: "TMS Agent Automation Updated",
    id: "Swdop++JgF",
    description: "Activity log event type label for tms agent automation updated",
  },
  tmsAgentAutomationUpdatedAction: {
    defaultMessage: "changed TMS agent automation settings",
    id: "wLlQgd3wcj",
    description: "Activity log action for tms agent automation updated",
  },
  tmsAgentAutomationRemovedEventType: {
    defaultMessage: "TMS Agent Automation Removed",
    id: "AyMUW3lmMs",
    description: "Activity log event type label for tms agent automation removed",
  },
  tmsAgentAutomationRemovedAction: {
    defaultMessage: "removed TMS agent automation settings",
    id: "1evA/SrITC",
    description: "Activity log action for tms agent automation removed",
  },
  teamCreatedEventType: {
    defaultMessage: "Team Created",
    id: "NCcxOgSdxx",
    description: "Activity log event type label for team created",
  },
  teamCreatedAction: {
    defaultMessage: "created a team",
    id: "3845QE1ghg",
    description: "Activity log action for team created",
  },
  teamUpdatedEventType: {
    defaultMessage: "Team Updated",
    id: "1FQrlojTUC",
    description: "Activity log event type label for team updated",
  },
  teamUpdatedAction: {
    defaultMessage: "updated a team",
    id: "0CGUZ9JAc6",
    description: "Activity log action for team updated",
  },
  teamDeletedEventType: {
    defaultMessage: "Team Deleted",
    id: "Zw/JCAADto",
    description: "Activity log event type label for team deleted",
  },
  teamDeletedAction: {
    defaultMessage: "deleted a team",
    id: "bM232L0uCf",
    description: "Activity log action for team deleted",
  },
  teamMemberAddedEventType: {
    defaultMessage: "Team Member Added",
    id: "hMSOT7gDCB",
    description: "Activity log event type label for team member added",
  },
  teamMemberAddedAction: {
    defaultMessage: "added a team member",
    id: "YGSgJgjRNo",
    description: "Activity log action for team member added",
  },
  teamMemberRemovedEventType: {
    defaultMessage: "Team Member Removed",
    id: "tUrOmhZRpe",
    description: "Activity log event type label for team member removed",
  },
  teamMemberRemovedAction: {
    defaultMessage: "removed a team member",
    id: "YwwsEozv5N",
    description: "Activity log action for team member removed",
  },
  projectAccessGrantedEventType: {
    defaultMessage: "Project Shared",
    id: "MQVQdLLhAD",
    description: "Activity log event type label for project shared",
  },
  projectAccessGrantedAction: {
    defaultMessage: "shared a project",
    id: "Cg5t+6gTPd",
    description: "Activity log action for project shared",
  },
  projectAccessUpdatedEventType: {
    defaultMessage: "Project Access Changed",
    id: "s6q+q9Jf60",
    description: "Activity log event type label for project access changed",
  },
  projectAccessUpdatedAction: {
    defaultMessage: "changed project access",
    id: "w3l+3BkQmG",
    description: "Activity log action for project access changed",
  },
  projectAccessRevokedEventType: {
    defaultMessage: "Project Access Removed",
    id: "EIacs18WvM",
    description: "Activity log event type label for project access removed",
  },
  projectAccessRevokedAction: {
    defaultMessage: "removed project access",
    id: "i2RUaAERH9",
    description: "Activity log action for project access removed",
  },
  dictionaryProjectDetachedEventType: {
    defaultMessage: "Dictionary Detached",
    id: "lV2azDaFhc",
    description: "Activity log event type label for dictionary project detached",
  },
  dictionaryProjectDetachedAction: {
    defaultMessage: "detached a dictionary from a project",
    id: "cCowrSX60/",
    description: "Activity log action for dictionary project detached",
  },
  guidelineDocumentUploadedEventType: {
    defaultMessage: "Guideline Uploaded",
    id: "bLvB8HvQZe",
    description: "Activity log event type label for guideline document uploaded",
  },
  guidelineDocumentUploadedAction: {
    defaultMessage: "uploaded a guideline document",
    id: "2HqIpYjQv7",
    description: "Activity log action for guideline document uploaded",
  },
  guidelineDocumentUpdatedEventType: {
    defaultMessage: "Guideline Updated",
    id: "NF0B7tXSfx",
    description: "Activity log event type label for guideline document updated",
  },
  guidelineDocumentUpdatedAction: {
    defaultMessage: "updated a guideline document",
    id: "VL6Z/GXgU4",
    description: "Activity log action for guideline document updated",
  },
  guidelineDocumentDeletedEventType: {
    defaultMessage: "Guideline Deleted",
    id: "hYEAM1vQWZ",
    description: "Activity log event type label for guideline document deleted",
  },
  guidelineDocumentDeletedAction: {
    defaultMessage: "deleted a guideline document",
    id: "DEFsHe4667",
    description: "Activity log action for guideline document deleted",
  },
  guidelineDocumentLinkedEventType: {
    defaultMessage: "Guideline Linked",
    id: "pj/C3iRzkR",
    description: "Activity log event type label: linked a guideline to a page in another tool",
  },
  guidelineDocumentLinkedAction: {
    defaultMessage: "linked a guideline to a page in another tool",
    id: "v63pfnchB1",
    description: "Activity log action, after the name of who did it",
  },
  guidelineDocumentUnlinkedEventType: {
    defaultMessage: "Guideline Unlinked",
    id: "ZxJX+fC4lz",
    description: "Activity log event type label: unlinked a guideline from its page",
  },
  guidelineDocumentUnlinkedAction: {
    defaultMessage: "unlinked a guideline from its page",
    id: "bwBsxTaU97",
    description: "Activity log action, after the name of who did it",
  },
  guidelineDocumentSourceChangedEventType: {
    defaultMessage: "Guideline Followed Its Page",
    id: "6Dhe7Sf5wk",
    description: "Activity log event type label: updated a guideline from its linked page",
  },
  guidelineDocumentSourceChangedAction: {
    defaultMessage: "updated a guideline from its linked page",
    id: "9LWsQbM5bQ",
    description: "Activity log action, after the name of who did it",
  },
  guidelineDocumentSourceFailedEventType: {
    defaultMessage: "Guideline Page Unreadable",
    id: "2PcVqX1Rz3",
    description: "Activity log event type label: could not read the page a guideline is linked to",
  },
  guidelineDocumentSourceFailedAction: {
    defaultMessage: "found that the page a guideline is linked to can't be read",
    id: "8d8ujcIOv0",
    description: "Activity log action, after the name of who did it",
  },
  guidelineDocumentProjectAttachedEventType: {
    defaultMessage: "Guideline Attached",
    id: "NDUJKZx1Ez",
    description: "Activity log event type label for guideline document project attached",
  },
  guidelineDocumentProjectAttachedAction: {
    defaultMessage: "attached a guideline document to a project",
    id: "NsQFAfTMYz",
    description: "Activity log action for guideline document project attached",
  },
  guidelineDocumentProjectDetachedEventType: {
    defaultMessage: "Guideline Detached",
    id: "KIEZn1Ex9X",
    description: "Activity log event type label for guideline document project detached",
  },
  guidelineDocumentProjectDetachedAction: {
    defaultMessage: "detached a guideline document from a project",
    id: "98swJOkrbB",
    description: "Activity log action for guideline document project detached",
  },
  projectBranchCreatedEventType: {
    defaultMessage: "Branch Created",
    id: "kNppD3Ao1U",
    description: "Activity log event type label for project branch created",
  },
  projectBranchCreatedAction: {
    defaultMessage: "created a branch",
    id: "mlQ9PYEvFo",
    description: "Activity log action for project branch created",
  },
  projectBranchUpdatedEventType: {
    defaultMessage: "Branch Updated",
    id: "XHB2MLfBn5",
    description: "Activity log event type label for project branch updated",
  },
  projectBranchUpdatedAction: {
    defaultMessage: "updated a branch",
    id: "9MLd3x7ZnF",
    description: "Activity log action for project branch updated",
  },
  projectBranchDeletedEventType: {
    defaultMessage: "Branch Deleted",
    id: "RVK2maVnBg",
    description: "Activity log event type label for project branch deleted",
  },
  projectBranchDeletedAction: {
    defaultMessage: "deleted a branch",
    id: "fKWDQFkL+8",
    description: "Activity log action for project branch deleted",
  },
  projectBranchMergedEventType: {
    defaultMessage: "Branch Merged",
    id: "Tg1gKa0ede",
    description: "Activity log event type label for project branch merged",
  },
  projectBranchMergedAction: {
    defaultMessage: "merged a branch",
    id: "K4Vv0h6O4B",
    description: "Activity log action for project branch merged",
  },
  projectBranchSyncedEventType: {
    defaultMessage: "Branch Synced",
    id: "ykpbb8nqna",
    description: "Activity log event type label for project branch synced",
  },
  projectBranchSyncedAction: {
    defaultMessage: "synced a branch",
    id: "MedaYcnkyH",
    description: "Activity log action for project branch synced",
  },
  translationsRevertedEventType: {
    defaultMessage: "Translations Undone",
    id: "M8HmUMEBR8",
    description: "Activity log event type label for undoing the translations that a job saved",
  },
  translationsRevertedAction: {
    defaultMessage: "undid the translations of a job",
    id: "RnZG04AYSO",
    description: "Activity log action for undoing the translations that a job saved",
  },
  projectTemplateCreatedEventType: {
    defaultMessage: "Project Template Created",
    id: "/h/BcgXFlz",
    description: "Activity log event type label for project template created",
  },
  projectTemplateCreatedAction: {
    defaultMessage: "created a project template",
    id: "WeHzraAErU",
    description: "Activity log action for project template created",
  },
  projectTemplateUpdatedEventType: {
    defaultMessage: "Project Template Updated",
    id: "CHcGePOe5U",
    description: "Activity log event type label for project template updated",
  },
  projectTemplateUpdatedAction: {
    defaultMessage: "updated a project template",
    id: "5SA5kAzVbS",
    description: "Activity log action for project template updated",
  },
  projectTemplateDeletedEventType: {
    defaultMessage: "Project Template Deleted",
    id: "YbsktAuT6Q",
    description: "Activity log event type label for project template deleted",
  },
  projectTemplateDeletedAction: {
    defaultMessage: "deleted a project template",
    id: "jpNQBPTTKF",
    description: "Activity log action for project template deleted",
  },
  linkedDomainProjectChangedEventType: {
    defaultMessage: "Linked Domain Project Changed",
    id: "dTyc9/yQa2",
    description: "Activity log event type label for linked domain project changed",
  },
  linkedDomainProjectChangedAction: {
    defaultMessage: "changed a linked domain's project",
    id: "8PVKJlAr7V",
    description: "Activity log action for linked domain project changed",
  },
  deliveryEventGroup: {
    defaultMessage: "Webhooks and delivery",
    id: "3TtLgNRz+0",
    description:
      "Activity log event type group for webhooks, CDN destinations and over-the-air distributions",
  },
  teamEventGroup: {
    defaultMessage: "Teams",
    id: "ooZNGD32Ji",
    description: "Activity log event type group for team changes",
  },
  guidelineEventGroup: {
    defaultMessage: "Guidelines",
    id: "B0U6S8KXaY",
    description: "Activity log event type group for guideline document changes",
  },
  moreEventTypes: {
    defaultMessage: "+{count, number} more",
    id: "Ll3E11vN43",
    description: "Badge after the first three chosen event types that counts the others",
  },
});
