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
import type { QueryClient } from "@tanstack/react-query";
import type { MessageDescriptor } from "react-intl";
import type { SimpleIcon } from "simple-icons";

import type { PushLocaleProgressRow } from "@/lib/projects/locale-progress/push-translation-progress";

/** A file that an automation can send to the connected tool. */
export type ContentEditorPushItem = {
  sourcePath: string;
  status: string;
  /** How many locales have approved text. With none there is nothing to push. */
  eligibleLocaleCount: number;
  targetLocaleCount: number;
  eligibleLocales: string[];
  locales?: PushLocaleProgressRow[];
  lastError: string | null;
};

/** An automation that can push. */
export type ContentEditorPushCandidate = {
  automationId: string;
  name: string;
  eligibleLocaleCount: number;
  pushRunInProgress: boolean;
};

type FileQuery<T> = {
  queryKey: (
    organizationSlug: string,
    projectId: string,
    sourcePath?: string | null,
  ) => readonly unknown[];
  fetch: (input: {
    organizationSlug: string;
    projectId: string;
    sourcePath?: string | null;
  }) => Promise<T[]>;
};

/** All that differs between the tools that the content editor pushes to. */
export type ContentEditorPushConnector<
  Item extends ContentEditorPushItem = ContentEditorPushItem,
  Candidate extends ContentEditorPushCandidate = ContentEditorPushCandidate,
> = {
  logo: { src: string } | { icon: SimpleIcon };
  messages: {
    button: MessageDescriptor;
    queued: MessageDescriptor;
    failed: MessageDescriptor;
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
  /** Leave it out when the queries check the path themselves. */
  isSourcePath?: (sourcePath: string) => boolean;
  /** The automations that read this file. The button shows when there is one. */
  ingestCandidates: FileQuery<{ automationId: string; name: string }>;
  pushCandidates: FileQuery<Candidate>;
  items: {
    queryKey: (organizationSlug: string, automationId: string) => readonly unknown[];
    fetch: (input: { organizationSlug: string; automationId: string }) => Promise<Item[]>;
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
  queuePush: (input: {
    organizationSlug: string;
    automationId: string;
    sourcePaths: string[];
  }) => Promise<unknown>;
  invalidate: (queryClient: QueryClient, organizationSlug: string, projectId: string) => void;
};
