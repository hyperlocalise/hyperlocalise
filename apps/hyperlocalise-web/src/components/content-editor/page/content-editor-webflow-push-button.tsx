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
import { siWebflow } from "simple-icons";

import { queueWebflowPushRun } from "@/lib/webflow/queue-webflow-push-run";

import {
  ContentEditorPushButton,
  type ContentEditorPushButtonProps,
} from "./content-editor-push-button";
import type { ContentEditorPushConnector } from "./content-editor-push-connector";
import { contentEditorWebflowPushButtonMessages as messages } from "./content-editor-webflow-push-button.messages";
import {
  contentEditorWebflowIngestQueryKey,
  contentEditorWebflowPushItemsQueryKey,
  contentEditorWebflowPushQueryKey,
  fetchContentEditorWebflowIngestCandidates,
  fetchContentEditorWebflowPushCandidates,
  fetchContentEditorWebflowPushItems,
  invalidateContentEditorWebflowPushQueries,
  webflowItemTitleFromSourcePath,
} from "./content-editor-webflow-push-queries";

type PushItem = Awaited<ReturnType<typeof fetchContentEditorWebflowPushItems>>[number];
type PushCandidate = Awaited<ReturnType<typeof fetchContentEditorWebflowPushCandidates>>[number];

const connector: ContentEditorPushConnector<PushItem, PushCandidate> = {
  logo: { icon: siWebflow },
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
    queryKey: contentEditorWebflowIngestQueryKey,
    fetch: fetchContentEditorWebflowIngestCandidates,
  },
  pushCandidates: {
    queryKey: contentEditorWebflowPushQueryKey,
    fetch: fetchContentEditorWebflowPushCandidates,
  },
  items: {
    queryKey: contentEditorWebflowPushItemsQueryKey,
    fetch: fetchContentEditorWebflowPushItems,
  },
  itemTitle: (item) => webflowItemTitleFromSourcePath(item.sourcePath),
  queuePush: queueWebflowPushRun,
  invalidate: invalidateContentEditorWebflowPushQueries,
};

export function ContentEditorWebflowPushButton(props: ContentEditorPushButtonProps) {
  return <ContentEditorPushButton connector={connector} {...props} />;
}
