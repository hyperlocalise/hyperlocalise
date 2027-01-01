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

import type { JobComment, JobCommentActions } from "./job-comment";

const MINUTE_MS = 60_000;
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE_MS).toISOString();

const mia = { userId: "2f4d8e10-6b7a-4c9d-9a1b-3c5e7f9a0b1c", name: "Mia Tran", avatarUrl: null };
const ana = { userId: "7c1b6a52-9e0f-4a53-8f0e-1d2a3b4c5d6e", name: "Ana Souza", avatarUrl: null };
const kenji = { userId: "user_kenji", name: "Kenji Mori", avatarUrl: null };

export function jobCommentFixture(overrides: Partial<JobComment> = {}): JobComment {
  return {
    id: "comment_1",
    parentId: null,
    body: "Is “Checkout” the button or the page title? German needs two different words.",
    author: ana,
    mentionedUserIds: [],
    createdAt: ago(180),
    editedAt: null,
    canEdit: false,
    canDelete: true,
    ...overrides,
  };
}

/** Ana translates, Mia manages the project and Kenji reviews. Mia reads the page. */
export const jobCommentsFixture: JobComment[] = [
  jobCommentFixture(),
  jobCommentFixture({
    id: "comment_2",
    parentId: "comment_1",
    body: "The button, [@Ana Souza](mention:user:7c1b6a52-9e0f-4a53-8f0e-1d2a3b4c5d6e). The page title is **Your order**.",
    author: mia,
    mentionedUserIds: ["7c1b6a52-9e0f-4a53-8f0e-1d2a3b4c5d6e"],
    createdAt: ago(150),
    editedAt: ago(149),
    canEdit: true,
  }),
  jobCommentFixture({
    id: "comment_3",
    parentId: "comment_1",
    body: "Thanks, then it's “Zur Kasse”.",
    createdAt: ago(140),
  }),
  jobCommentFixture({
    id: "comment_4",
    body: "[@Mia Tran](mention:user:2f4d8e10-6b7a-4c9d-9a1b-3c5e7f9a0b1c) the legal text is formal, the rest is casual. Keep it like that?",
    author: kenji,
    mentionedUserIds: ["2f4d8e10-6b7a-4c9d-9a1b-3c5e7f9a0b1c"],
    createdAt: ago(12),
  }),
];

/** Names and words that are longer, shorter or stranger than usual. */
export const oddJobCommentsFixture: JobComment[] = [
  jobCommentFixture({
    body: "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft https://example.com/a/very/long/address/without/any/space/that/has/to/break/somewhere",
    author: {
      userId: "user_long",
      name: "Aleksandra Wiśniewska-Kowalczyk de la Santísima Trinidad",
      avatarUrl: null,
    },
  }),
  ...Array.from({ length: 9 }, (_, index) =>
    jobCommentFixture({
      id: `reply_${index}`,
      parentId: "comment_1",
      body: index % 2 ? "好的" : "تم، شكرًا",
      author: index % 3 ? { userId: "user_jo", name: "Jo", avatarUrl: null } : null,
      createdAt: ago(100 - index),
    }),
  ),
  jobCommentFixture({
    id: "comment_no_name",
    body: "From someone whose address a vendor may not read",
    author: { userId: "user_x", name: null, avatarUrl: null },
  }),
];

export function jobCommentActionsFixture(
  overrides: Partial<JobCommentActions> = {},
): JobCommentActions {
  return {
    writer: { id: "2f4d8e10-6b7a-4c9d-9a1b-3c5e7f9a0b1c", name: "Mia Tran", avatarUrl: null },
    searchMentions: async () => ({ users: [], issues: [] }),
    onOpenMention: fn(),
    onCreate: fn(async () => {}),
    onEdit: fn(async () => {}),
    onDelete: fn(async (_, onDeleted) => onDeleted()),
    ...overrides,
  };
}
