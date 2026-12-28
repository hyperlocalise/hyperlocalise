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
import type { ReactNode } from "react";
import type { MessageDescriptor } from "react-intl";

/** How far a file is in one language, in percent. */
export type ContentEditorPushLocaleProgress = {
  locale: string;
  translationProgress: number;
  approvalProgress: number;
};

/** A file that an automation can send to the connected tool. */
export type ContentEditorPushItem = {
  sourcePath: string;
  status: string;
  /** How many locales have approved text. With none there is nothing to push. */
  eligibleLocaleCount: number;
  targetLocaleCount: number;
  eligibleLocales: string[];
  locales?: ContentEditorPushLocaleProgress[];
  lastError: string | null;
};

/** An automation that can push. */
export type ContentEditorPushCandidate = {
  automationId: string;
  name: string;
  eligibleLocaleCount: number;
  pushRunInProgress: boolean;
};

/** What the dialog says about the tool that files are pushed to. */
export type ContentEditorPushTool<
  Item extends ContentEditorPushItem = ContentEditorPushItem,
  Candidate extends ContentEditorPushCandidate = ContentEditorPushCandidate,
> = {
  messages: {
    title: MessageDescriptor;
    /** What pushing does in the tool, and what it doesn't: "Nothing is published". */
    description: MessageDescriptor;
    search: MessageDescriptor;
    loading: MessageDescriptor;
    loadFailed: MessageDescriptor;
    empty: MessageDescriptor;
    noMatches: MessageDescriptor;
    /** With a `count`: "Push 2 templates". */
    submit: MessageDescriptor;
  };
  itemTitle: (item: Item) => string;
  /** What happens to a copy that somebody edited in the tool after the last push. */
  newerCopies?: {
    overwrites: (candidate: Candidate) => boolean;
    overwrite: MessageDescriptor;
    keep: MessageDescriptor;
  };
  /** What people have to set up in the tool first. */
  warning?: (selectedItems: readonly Item[]) => ReactNode;
};
