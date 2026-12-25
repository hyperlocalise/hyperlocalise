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
import { fn } from "storybook/test";
import { createElement } from "react";

import type { IssueCommentActions } from "./issue-comment-actions";
import type { IssueDetailIssue } from "./issue-detail";
import type { IssueComment, IssueFeedItem } from "./issue-feed";
import type { IssueRelationship } from "./issue-relationship";
import type { IssueSheetColumn } from "./issue-sheet-column-types";
import type { IssueSubscriber } from "./issue-watch-control";

export const answeredIssueFixture: IssueDetailIssue = {
  id: "issue_1",
  identifier: "WEB-1",
  number: 1,
  title: "Source string needs context",
  description: "Is this the **button** or the page title?",
  issueType: "context_request",
  status: "open",
  targetLocale: "de-DE",
  sourcePath: "messages/home.json",
  segmentId: null,
  translationKeyId: null,
  linkedCommentId: null,
  linkedAgentRunId: null,
  linkKind: null,
  linkLabel: null,
  linkUrl: null,
  templateKey: null,
  assigneeUserId: "user_otto",
  reporter: "Mina Chen",
  assignee: "Otto Klein",
  key: "home.hero.title",
  sourceText: "Launch faster",
  createdAt: "2026-06-06T09:00:00.000Z",
  updatedAt: "2026-06-07T11:30:00.000Z",
  resolvedAt: null,
  values: { priority: "P1", owner_note: "Ask the web team first." },
  isWatching: true,
};

export const duplicateRelationshipFixture: IssueRelationship = {
  id: "relationship_1",
  presentedKind: "duplicate_of",
  otherIssue: {
    issueId: "issue_7",
    projectId: "project_website",
    title: "What is the hero title?",
    status: "resolved",
  },
  createdAt: "2026-06-07T12:00:00.000Z",
};

export const issueSubscribersFixture: IssueSubscriber[] = [
  "Mina Chen",
  "Otto Klein",
  "Aiko Tanaka",
  "Luis Ortega",
  "Nadia Haddad",
].map((displayName, index) => ({ userId: `user_${index}`, displayName, avatarUrl: null }));

export function issueCommentFixture(overrides: Partial<IssueComment> = {}): IssueComment {
  return {
    id: "comment_1",
    issueId: "issue_1",
    projectId: "project_website",
    organizationId: "organization_acme",
    parentId: null,
    path: "comment_1",
    depth: 0,
    body: "It is the title at the top of the **home page**.",
    author: {
      kind: "user",
      userId: "user_mina",
      displayName: "Mina Chen",
      email: "mina@example.com",
      avatarUrl: null,
    },
    mentionedUserIds: [],
    mentionedIssueIds: [],
    createdAt: "2026-06-07T10:00:00.000Z",
    updatedAt: "2026-06-07T10:00:00.000Z",
    canEdit: true,
    canDelete: true,
    ...overrides,
  };
}

export const issueFeedFixture: IssueFeedItem[] = [
  {
    kind: "activity",
    activity: {
      id: "activity_1",
      type: "issue_created",
      actor: { userId: "user_mina", displayName: "Mina Chen", email: null, avatarUrl: null },
      createdAt: "2026-06-06T09:00:00.000Z",
    },
  },
  {
    kind: "comment_thread",
    root: issueCommentFixture(),
    replies: [
      issueCommentFixture({
        id: "comment_2",
        parentId: "comment_1",
        path: "comment_1.comment_2",
        depth: 1,
        body: "Thanks, then I'll keep it short.",
        author: {
          kind: "user",
          userId: "user_otto",
          displayName: "Otto Klein",
          email: "otto@example.com",
          avatarUrl: null,
        },
        createdAt: "2026-06-07T11:00:00.000Z",
        updatedAt: "2026-06-07T11:00:00.000Z",
        canEdit: false,
        canDelete: false,
      }),
    ],
  },
];

export function issueCommentActionsFixture(
  overrides: Partial<IssueCommentActions> = {},
): IssueCommentActions {
  return {
    writer: { id: "user_mina", name: "Mina Chen", avatarUrl: null },
    searchMentions: async () => ({ users: [], issues: [] }),
    onOpenMention: fn(),
    images: { upload: async () => ({ url: "https://placehold.co/640x360/png?text=New+image" }) },
    onCreate: fn(async () => {}),
    onEdit: fn(async () => {}),
    onDelete: fn(async (_, onDeleted) => onDeleted()),
    onAskAgentAgain: fn(async () => {}),
    repositorySettingsLink: createElement("a", { href: "/settings/repositories" }),
    ...overrides,
  };
}

function column(
  overrides: Pick<IssueSheetColumn, "key" | "label" | "type"> & Partial<IssueSheetColumn>,
): IssueSheetColumn {
  return {
    id: `column_${overrides.key}`,
    layer: "enrichment",
    config: {},
    sortOrder: 0,
    hidden: false,
    icon: null,
    ...overrides,
  };
}

export const issueColumnsFixture = {
  screen: column({ key: "screen", label: "Screen", type: "text" }),
  tone: column({
    key: "tone",
    label: "Tone",
    type: "select",
    config: {
      options: [
        { id: "formal", label: "Formal" },
        { id: "friendly", label: "Friendly" },
      ],
    },
  }),
  background: column({ key: "background", label: "Background", type: "long_text" }),
};
