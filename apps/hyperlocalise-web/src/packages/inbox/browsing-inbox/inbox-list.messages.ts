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

export const inboxListMessages = defineMessages({
  nextRow: {
    defaultMessage: "Next conversation or notification",
    id: "/VYu/M4WXY",
    description: "Keyboard shortcut that opens the next row of the inbox",
  },
  previousRow: {
    defaultMessage: "Previous conversation or notification",
    id: "DwrPxng82i",
    description: "Keyboard shortcut that opens the previous row of the inbox",
  },
  loadError: {
    defaultMessage: "Couldn't load conversations.",
    id: "tPxSCfKylh",
    description: "Error message when the inbox conversation list fails to load",
  },
  empty: {
    defaultMessage: "No conversations yet.",
    id: "Dcqju+Z+Wb",
    description: "Empty state when the organization has no inbox conversations",
  },
  noMessagesYet: {
    defaultMessage: "No messages yet",
    id: "k9uRw1QXC6",
    description: "Preview text when a conversation in the inbox list has no messages",
  },
  newRequestTitle: {
    defaultMessage: "New Request",
    id: "sHACVcApZT",
    description: "Inbox list row title for a dedicated new localisation request chat",
  },
  newRequestPreview: {
    defaultMessage: "Start a localisation request",
    id: "Leoig5Z0u9",
    description: "Inbox list row preview for a dedicated new localisation request chat",
  },
  filterReadAria: {
    defaultMessage: "Filter by read state",
    id: "fsmYjMN/9O",
    description: "Accessible label for the inbox read-state filter group",
  },
  filterReadAll: {
    defaultMessage: "All",
    id: "m9OT0Oi2mc",
    description: "Inbox filter that shows read and unread items",
  },
  filterReadUnread: {
    defaultMessage: "Unread",
    id: "m7sC7R0rtG",
    description: "Inbox filter that shows unread notifications",
  },
  filterReadRead: {
    defaultMessage: "Read",
    id: "tI6FJ9DXvD",
    description: "Inbox filter that shows read notifications and conversations",
  },
  filterPriority: {
    defaultMessage: "Priority",
    id: "qytEn9M2H/",
    description: "Inbox filter field: the priority of a query",
  },
  filterPriorityP0: {
    defaultMessage: "P0",
    id: "xHpeWF3wBJ",
    description: "Inbox priority filter for P0 issues",
  },
  filterPriorityP1: {
    defaultMessage: "P1",
    id: "tIBFMHgcgW",
    description: "Inbox priority filter for P1 issues",
  },
  filterPriorityP2: {
    defaultMessage: "P2",
    id: "U7Oa7ZDE9f",
    description: "Inbox priority filter for P2 issues",
  },
  filterPriorityNone: {
    defaultMessage: "No priority",
    id: "ipXlmfoH58",
    description: "Inbox priority filter for issues without a priority",
  },
  filterTypeConversations: {
    defaultMessage: "All conversations",
    id: "p3ZCepFTc4",
    description: "Inbox type filter that shows every conversation source",
  },
  filterTypeNotifications: {
    defaultMessage: "All notifications",
    id: "pVrSa6moYP",
    description: "Inbox type filter that shows every issue notification",
  },
  filterTypeGroupConversations: {
    defaultMessage: "Conversations",
    id: "JnYwS1yQSP",
    description: "Inbox filter field: conversations, by where they came from",
  },
  filterTypeGroupNotifications: {
    defaultMessage: "Notifications",
    id: "t+6ODQRvmG",
    description: "Inbox filter field: notifications, by what they are about",
  },
  filterEmpty: {
    defaultMessage: "No inbox items match these filters.",
    id: "7+t227O8ET",
    description: "Empty state when inbox filters hide every loaded item",
  },
  filterEmptyHasMore: {
    defaultMessage: "No matching inbox items on this page.",
    id: "xuDh1i0+CJ",
    description:
      "Empty state when inbox filters hide the loaded page but older notifications can still be loaded",
  },
  clearFilters: {
    defaultMessage: "Clear filters",
    id: "s5bizftpco",
    description: "Button that resets inbox read and type filters",
  },
  sectionToday: {
    defaultMessage: "Today",
    id: "bbC0Sv5Y7R",
    description: "Inbox list section heading for items from today",
  },
  sectionYesterday: {
    defaultMessage: "Yesterday",
    id: "2fIP5kqf0x",
    description: "Inbox list section heading for items from yesterday",
  },
  sectionEarlier: {
    defaultMessage: "Earlier",
    id: "PbFiblHJiS",
    description: "Inbox list section heading for items older than yesterday",
  },
  earlierUpdates: {
    defaultMessage: "{count, plural, one {# earlier update} other {# earlier updates}}",
    id: "SiiThc31f0",
    description:
      "Inbox row note counting older notifications about the same task, collapsed under the newest",
  },
  dueIn: {
    defaultMessage: "Due in {duration}",
    id: "/n8/QC+poR",
    description: "Inbox row chip with a task's due date, for example Due in 3h",
  },
  overdueBy: {
    defaultMessage: "Overdue by {duration}",
    id: "xOzGBLfdJ3",
    description: "Inbox row chip for a task past its due date, for example Overdue by 6h",
  },
  unreadLabel: {
    defaultMessage: "Unread",
    id: "Dos0TfZsKL",
    description: "Screen reader label for the unread dot on an inbox row",
  },
  pageTitle: {
    defaultMessage: "Inbox",
    id: "2f2Oa8dJQI",
    description: "App shell breadcrumb title for the inbox page",
  },
  filterTypeMentions: {
    defaultMessage: "Mentions and comments",
    id: "36vB0wMZQE",
    description: "Inbox type filter that shows mentions and comments",
  },
  filterTypeTasks: {
    defaultMessage: "Tasks",
    id: "9spQzJVvc5",
    description: "Inbox type filter that shows news about tasks and strings sent back",
  },
  filterTypeQueries: {
    defaultMessage: "Queries",
    id: "v517qMoxWX",
    description: "Inbox type filter that shows news about queries and their answers",
  },
  filterTypeQa: {
    defaultMessage: "QA",
    id: "/PJBYLPAZx",
    description: "Inbox type filter that shows QA alerts",
  },
  filterTypeGlossary: {
    defaultMessage: "Glossary",
    id: "41BeFKAs2T",
    description: "Inbox type filter that shows decisions on proposed glossary terms",
  },
  filterTypeGuidelines: {
    defaultMessage: "Guidelines",
    id: "XROfUuFIMB",
    description: "Inbox type filter: guidelines whose linked page can't be read",
  },
  filterTypeAutomations: {
    defaultMessage: "Automations",
    id: "LhzWJva/vO",
    description: "Inbox type filter: failed runs of workflows and automations",
  },
  filterTypeWorkspace: {
    defaultMessage: "Workspace",
    id: "4kZZCAaH5v",
    description:
      "Inbox type filter: news for those who run the workspace, about its AI credit, webhooks and content syncs",
  },
  filterTypeApprovals: {
    defaultMessage: "Approvals",
    id: "PkFIFuhJHr",
    description: "Inbox type filter that shows workflows waiting for the reader to approve them",
  },
  showNeedsYou: {
    defaultMessage: "Show what needs you",
    id: "ZvHQKSXqXG",
    description: "Keyboard shortcut that shows the inbox view Needs you",
  },
  showOther: {
    defaultMessage: "Show other updates",
    id: "00V4Q/mgKZ",
    description: "Keyboard shortcut that shows the inbox view Other",
  },
});
