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
import type { ReactElement } from "react";

import type { MarkdownImages } from "@/packages/documents/editing-markdown/markdown-editor.types";
import type {
  MarkdownMentions,
  ParsedMarkdownMention,
} from "@/packages/documents/editing-markdown/mention-links";

export type IssueCommentText = {
  body: string;
  mentionedUserIds: string[];
  mentionedIssueIds: string[];
};

/** Who writes the comments, and what the app does with what they write. */
export type IssueCommentActions = {
  writer: { id: string | undefined; name: string | undefined; avatarUrl: string | null };
  searchMentions: MarkdownMentions["search"];
  onOpenMention: (mention: ParsedMarkdownMention) => void;
  images: MarkdownImages;
  onCreate: (comment: IssueCommentText & { parentId?: string }) => Promise<void>;
  onEdit: (comment: IssueCommentText & { commentId: string }) => Promise<void>;
  /** Call `onDeleted` before the comments are loaded again, so that the comment can say it is gone. */
  onDelete: (commentId: string, onDeleted: () => void) => Promise<void>;
  /** Left out for someone who may not ask the agent. */
  onAskAgentAgain?: (commentId: string) => Promise<void>;
  /** An empty link to where a repository is connected, which the agent reads. */
  repositorySettingsLink: ReactElement;
};
