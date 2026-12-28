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
import type { AssignableIssueMember } from "./issue-assignee-options";
import type { IssueGroupedListItem } from "./issue-grouped-list";
import type { IssueMenuEditing } from "./issue-row-menu";

export function listedIssueFixture(
  overrides: Partial<IssueGroupedListItem> = {},
): IssueGroupedListItem {
  return {
    id: "issue_1",
    identifier: "WEB-1",
    projectId: "project_website",
    projectName: "Website localization",
    title: "Source string needs context",
    status: "open",
    targetLocale: "de-DE",
    assignee: "Otto Klein",
    assigneeUserId: "user_otto",
    priority: "P1",
    issueType: "context_request",
    updatedAt: "2026-06-07T11:30:00.000Z",
    ...overrides,
  };
}

export const listedIssuesFixture = [
  listedIssueFixture(),
  listedIssueFixture({
    id: "issue_2",
    identifier: "WEB-2",
    title: "Glossary violation in onboarding",
    issueType: "glossary_violation",
    targetLocale: "fr-FR",
    assignee: null,
    assigneeUserId: null,
    priority: "P0",
  }),
  listedIssueFixture({
    id: "issue_3",
    identifier: "APP-3",
    projectId: "project_mobile",
    projectName: "Mobile app",
    title: "Which form of address do we use here?",
    status: "in_progress",
    targetLocale: null,
    priority: "P2",
  }),
  listedIssueFixture({
    id: "issue_5",
    identifier: "WEB-5",
    title: "Is this button a verb or a noun?",
    status: "in_progress",
    targetLocale: null,
    key: "home.cta",
  }),
  listedIssueFixture({
    id: "issue_4",
    identifier: "APP-4",
    projectId: "project_mobile",
    projectName: "Mobile app",
    title: "QA failure on hero headline",
    status: "resolved",
    targetLocale: "es-ES",
    assignee: "Mina Chen",
    assigneeUserId: "user_mina",
    priority: null,
  }),
];

export const listedIssuesSummaryFixture = { open: 2, inProgress: 2, resolved: 1, wontFix: 0 };

function member(
  overrides: Pick<AssignableIssueMember, "userId" | "email" | "displayName"> &
    Partial<AssignableIssueMember>,
): AssignableIssueMember {
  return {
    workosUserId: overrides.userId,
    firstName: null,
    lastName: null,
    avatarUrl: null,
    isCurrentUser: false,
    ...overrides,
  };
}

export const assignableMembersFixture = [
  member({
    userId: "user_mina",
    email: "mina@example.com",
    displayName: "Mina Chen",
    isCurrentUser: true,
    languages: ["zh-CN", "fr-FR"],
    workload: { openJobs: 3, dueSoonJobs: 1, overdueJobs: 0 },
  }),
  member({
    userId: "user_otto",
    email: "otto@example.com",
    displayName: "Otto Klein",
    languages: ["de-DE", "nl-NL"],
    workload: { openJobs: 9, dueSoonJobs: 0, overdueJobs: 2 },
  }),
  member({
    userId: "user_lea",
    email: "lea@example.com",
    displayName: "",
    languages: [],
    workload: { openJobs: 0, dueSoonJobs: 0, overdueJobs: 0 },
  }),
];

/** What the menu of a query can change, for `editing`. */
export function storyIssueEditing(
  issues: readonly IssueGroupedListItem[],
  { selectedIds = [], ...changes }: Partial<IssueMenuEditing> & { selectedIds?: string[] } = {},
) {
  return (issue: IssueGroupedListItem): IssueMenuEditing => ({
    targets: selectedIds.includes(issue.id)
      ? issues.filter(({ id }) => selectedIds.includes(id))
      : [issue],
    people: { list: assignableMembersFixture, isLoading: false },
    disabled: false,
    onOpen: () => {},
    onAssign: () => {},
    onSetStatus: () => {},
    onSetPriority: () => {},
    onSetIssueType: () => {},
    ...changes,
  });
}
