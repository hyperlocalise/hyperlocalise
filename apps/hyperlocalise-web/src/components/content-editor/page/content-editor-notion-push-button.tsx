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
import { siNotion } from "simple-icons";

import { queueNotionPushRun } from "@/lib/notion/queue-notion-push-run";

import {
  ContentEditorPushButton,
  type ContentEditorPushButtonProps,
} from "./content-editor-push-button";
import type { ContentEditorPushConnector } from "./content-editor-push-connector";
import { contentEditorNotionPushButtonMessages as messages } from "./content-editor-notion-push-button.messages";
import {
  contentEditorNotionIngestQueryKey,
  contentEditorNotionPushItemsQueryKey,
  contentEditorNotionPushQueryKey,
  fetchContentEditorNotionIngestCandidates,
  fetchContentEditorNotionPushCandidates,
  fetchContentEditorNotionPushItems,
  invalidateContentEditorNotionPushQueries,
  notionItemTitleFromSourcePath,
} from "./content-editor-notion-push-queries";

type PushItem = Awaited<ReturnType<typeof fetchContentEditorNotionPushItems>>[number];
type PushCandidate = Awaited<ReturnType<typeof fetchContentEditorNotionPushCandidates>>[number];

const connector: ContentEditorPushConnector<PushItem, PushCandidate> = {
  logo: { icon: siNotion },
  messages: {
    button: messages.pushButton,
    queued: messages.pushQueued,
    failed: messages.pushFailed,
    title: messages.selectDocumentsTitle,
    description: messages.selectDocumentsDescription,
    search: messages.searchDocumentsLabel,
    loading: messages.loadingDocuments,
    loadFailed: messages.loadDocumentsError,
    empty: messages.noDocuments,
    noMatches: messages.noMatchingDocuments,
    submit: messages.pushSelectedDocuments,
  },
  ingestCandidates: {
    queryKey: contentEditorNotionIngestQueryKey,
    fetch: fetchContentEditorNotionIngestCandidates,
  },
  pushCandidates: {
    queryKey: contentEditorNotionPushQueryKey,
    fetch: fetchContentEditorNotionPushCandidates,
  },
  items: {
    queryKey: contentEditorNotionPushItemsQueryKey,
    fetch: fetchContentEditorNotionPushItems,
  },
  itemTitle: (item) => notionItemTitleFromSourcePath(item.sourcePath),
  newerCopies: {
    overwrites: (candidate) => candidate.overwritesChanges,
    overwrite: messages.pushPolicyOverwrite,
    keep: messages.pushPolicyKeep,
  },
  queuePush: queueNotionPushRun,
  invalidate: invalidateContentEditorNotionPushQueries,
};

export function ContentEditorNotionPushButton(props: ContentEditorPushButtonProps) {
  return <ContentEditorPushButton connector={connector} {...props} />;
}
