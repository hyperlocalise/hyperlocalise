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

export const notificationGroupsTableMessages = defineMessages({
  title: {
    defaultMessage: "What you hear about",
    id: "FXtymiG90D",
    description:
      "Title of the notification settings that choose groups of updates for each channel",
  },
  updates: {
    defaultMessage: "Updates",
    id: "mNip5nPrnu",
    description: "Column title of the groups of updates in the notification settings",
  },
  inbox: {
    defaultMessage: "Inbox",
    id: "VaNIVSGq/j",
    description: "Column title: whether a group of updates shows in the Inbox",
  },
  email: {
    defaultMessage: "Email",
    id: "+iYX68n1vK",
    description: "Column title: whether a group of updates comes by email",
  },
  slack: {
    defaultMessage: "Slack",
    id: "2UI4jdcGRl",
    description: "Column title: whether a group of updates comes as a Slack direct message",
  },
  inChannel: {
    defaultMessage: "{group}: {channel}",
    id: "hGvRVWq2NL",
    description:
      "Name of a checkbox that turns a group of updates on in a channel, such as Queries: Email",
  },
  tasks: {
    defaultMessage: "Tasks and approvals",
    id: "8jEyPCMJD3",
    description: "Row of the notification settings: group name",
  },
  tasksDescription: {
    defaultMessage:
      "Given to you, ready to start, sent back, due soon, late, waiting for your approval",
    id: "lqydg1lFqm",
    description: "Row of the notification settings: what Tasks and approvals holds",
  },
  claimable: {
    defaultMessage: "Tasks you can claim",
    id: "g7z0S0DQ5L",
    description: "Row of the notification settings: group name",
  },
  claimableDescription: {
    defaultMessage: "Offered to your team or group, until someone claims them",
    id: "GNDodPP8tC",
    description: "Row of the notification settings: what Tasks you can claim holds",
  },
  mentions: {
    defaultMessage: "Mentions and comments",
    id: "GCzPGdx9eq",
    description: "Row of the notification settings: group name",
  },
  mentionsDescription: {
    defaultMessage: "Someone mentions you, or comments on a string or query of yours",
    id: "Cx1Njo4s84",
    description: "Row of the notification settings: what Mentions and comments holds",
  },
  queries: {
    defaultMessage: "Queries",
    id: "3Fb28It8KL",
    description: "Row of the notification settings: group name",
  },
  queriesDescription: {
    defaultMessage: "Given to you, answered, or changed status",
    id: "hkn3dppZLM",
    description: "Row of the notification settings: what Queries holds",
  },
  qa: {
    defaultMessage: "QA",
    id: "1KdOLgZ+ie",
    description: "Row of the notification settings: group name",
  },
  qaDescription: {
    defaultMessage: "New errors, or a scan that failed",
    id: "V61Z9SUguo",
    description: "Row of the notification settings: what QA holds",
  },
  glossaries: {
    defaultMessage: "Glossaries and guidelines",
    id: "FIMyqvqbyP",
    description: "Row of the notification settings: group name",
  },
  glossariesDescription: {
    defaultMessage: "Terms to review, decisions on your terms, a linked page that can't be read",
    id: "UQM97SVhg1",
    description: "Row of the notification settings: what Glossaries and guidelines holds",
  },
  projects: {
    defaultMessage: "Projects",
    id: "Ghu77uQVl+",
    description: "Row of the notification settings: group name",
  },
  projectsDescription: {
    defaultMessage: "Due soon or late with jobs still open",
    id: "F9joy2BSML",
    description: "Row of the notification settings: what Projects holds",
  },
  workspace: {
    defaultMessage: "Workspace",
    id: "Zgu+AH8kFU",
    description: "Row of the notification settings: group name",
  },
  workspaceDescription: {
    defaultMessage: "AI credit, and webhooks, content syncs and automation runs that stopped",
    id: "16FI/VAlbR",
    description: "Row of the notification settings: what Workspace holds",
  },
});
