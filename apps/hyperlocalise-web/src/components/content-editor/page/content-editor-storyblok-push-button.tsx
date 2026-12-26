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
import { siStoryblok } from "simple-icons";

import { queueStoryblokPushRun } from "@/lib/storyblok/queue-storyblok-push-run";

import {
  ContentEditorPushButton,
  type ContentEditorPushButtonProps,
} from "./content-editor-push-button";
import type { ContentEditorPushConnector } from "./content-editor-push-connector";
import { contentEditorStoryblokPushButtonMessages as messages } from "./content-editor-storyblok-push-button.messages";
import {
  contentEditorStoryblokIngestQueryKey,
  contentEditorStoryblokPushItemsQueryKey,
  contentEditorStoryblokPushQueryKey,
  fetchContentEditorStoryblokIngestCandidates,
  fetchContentEditorStoryblokPushCandidates,
  fetchContentEditorStoryblokPushItems,
  invalidateContentEditorStoryblokPushQueries,
  storyblokItemTitleFromSourcePath,
} from "./content-editor-storyblok-push-queries";

type PushItem = Awaited<ReturnType<typeof fetchContentEditorStoryblokPushItems>>[number];
type PushCandidate = Awaited<ReturnType<typeof fetchContentEditorStoryblokPushCandidates>>[number];

const connector: ContentEditorPushConnector<PushItem, PushCandidate> = {
  logo: { icon: siStoryblok },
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
    queryKey: contentEditorStoryblokIngestQueryKey,
    fetch: fetchContentEditorStoryblokIngestCandidates,
  },
  pushCandidates: {
    queryKey: contentEditorStoryblokPushQueryKey,
    fetch: fetchContentEditorStoryblokPushCandidates,
  },
  items: {
    queryKey: contentEditorStoryblokPushItemsQueryKey,
    fetch: fetchContentEditorStoryblokPushItems,
  },
  itemTitle: (item) => storyblokItemTitleFromSourcePath(item.sourcePath),
  queuePush: queueStoryblokPushRun,
  invalidate: invalidateContentEditorStoryblokPushQueries,
};

export function ContentEditorStoryblokPushButton(props: ContentEditorPushButtonProps) {
  return <ContentEditorPushButton connector={connector} {...props} />;
}
