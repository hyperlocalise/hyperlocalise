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
import { siZendesk } from "simple-icons";

import { queueZendeskPushRun } from "@/lib/zendesk/queue-zendesk-push-run";

import {
  ContentEditorPushButton,
  type ContentEditorPushButtonProps,
} from "./content-editor-push-button";
import type { ContentEditorPushConnector } from "./content-editor-push-connector";
import { contentEditorZendeskPushButtonMessages as messages } from "./content-editor-zendesk-push-button.messages";
import {
  contentEditorZendeskIngestQueryKey,
  contentEditorZendeskPushItemsQueryKey,
  contentEditorZendeskPushQueryKey,
  fetchContentEditorZendeskIngestCandidates,
  fetchContentEditorZendeskPushCandidates,
  fetchContentEditorZendeskPushItems,
  invalidateContentEditorZendeskPushQueries,
  zendeskItemTitleFromSourcePath,
} from "./content-editor-zendesk-push-queries";

type PushItem = Awaited<ReturnType<typeof fetchContentEditorZendeskPushItems>>[number];
type PushCandidate = Awaited<ReturnType<typeof fetchContentEditorZendeskPushCandidates>>[number];

const connector: ContentEditorPushConnector<PushItem, PushCandidate> = {
  logo: { icon: siZendesk },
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
    queryKey: contentEditorZendeskIngestQueryKey,
    fetch: fetchContentEditorZendeskIngestCandidates,
  },
  pushCandidates: {
    queryKey: contentEditorZendeskPushQueryKey,
    fetch: fetchContentEditorZendeskPushCandidates,
  },
  items: {
    queryKey: contentEditorZendeskPushItemsQueryKey,
    fetch: fetchContentEditorZendeskPushItems,
  },
  itemTitle: (item) => zendeskItemTitleFromSourcePath(item.sourcePath),
  queuePush: queueZendeskPushRun,
  invalidate: invalidateContentEditorZendeskPushQueries,
};

export function ContentEditorZendeskPushButton(props: ContentEditorPushButtonProps) {
  return <ContentEditorPushButton connector={connector} {...props} />;
}
