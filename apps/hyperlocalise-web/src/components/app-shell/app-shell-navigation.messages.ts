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

export const appShellNavigationMessages = defineMessages({
  scopedNavigationAriaLabel: {
    defaultMessage: "Section navigation",
    id: "DbIxOXyX+Z",
    description:
      "Accessible name for the project, domain or Hyperlab menu shown beside the page content",
  },
  allProjects: {
    defaultMessage: "All projects",
    id: "SUXI1fXBfn",
    description: "Sidebar link to return from a project to the projects list",
  },
  projectSection: {
    defaultMessage: "Project",
    id: "73pQzYGwei",
    description: "Sidebar section label above the current project name and project nav items",
  },
  projectFallbackName: {
    defaultMessage: "Project",
    id: "E2040akAix",
    description: "Fallback project name in the sidebar while the project is loading",
  },
  allDomains: {
    defaultMessage: "All domains",
    id: "Cp1xBabTj3",
    description: "Sidebar link to return from a domain to the domains list",
  },
  domainSection: {
    defaultMessage: "Domain",
    id: "c6gXHs0rHi",
    description: "Sidebar section label above the current domain name and domain nav items",
  },
  domainFallbackName: {
    defaultMessage: "Domain",
    id: "v4ozYql2bQ",
    description: "Fallback domain name in the sidebar while the domain is loading",
  },
  badgeSeparator: {
    defaultMessage: "{label} · {badge}",
    id: "90L8I4Y/Gl",
    description: "Sidebar tooltip combining a navigation item label and its badge",
  },
  qaErrorsBadge: {
    defaultMessage: "{count, plural, one {# error} other {# errors}}",
    id: "P8NGHREOfh",
    description:
      "Sidebar QA badge description with the number of errors in the latest completed QA scans",
  },
  unreadBadge: {
    defaultMessage: "{count, number} unread",
    id: "8RhJpVwj06",
    description:
      "What the dot on the sidebar's Inbox item means, for its tooltip and screen readers: the number of unread notifications",
  },
  previewBadge: {
    defaultMessage: "Preview",
    id: "qiPX0q5vvf",
    description: "Sidebar badge for gated features that link to teaser pages",
  },
  trySection: {
    defaultMessage: "Try",
    id: "cCjEeqCM8J",
    description: "Sidebar group label for gated features that are not yet enabled",
  },
  workspace: {
    defaultMessage: "Workspace",
    id: "eycmrBubUR",
    description: "Sidebar link to return from Hyperlab to the workspace overview",
  },
  hyperlabSection: {
    defaultMessage: "Hyperlab",
    id: "pJnog+S4bX",
    description: "Sidebar section label above Hyperlab navigation items",
  },
  workspaceSection: {
    defaultMessage: "Workspace",
    id: "5RYXpxJmvr",
    description: "Sidebar group label for workspace navigation items",
  },
  contentStudioSection: {
    defaultMessage: "Content Studio",
    id: "GCOyt/P/VO",
    description: "Sidebar group label for content studio navigation items",
  },
  contentIntelligenceSection: {
    defaultMessage: "Content Intelligence",
    id: "x4rENGJxzk",
    description: "Sidebar group label for content intelligence navigation items",
  },
});
