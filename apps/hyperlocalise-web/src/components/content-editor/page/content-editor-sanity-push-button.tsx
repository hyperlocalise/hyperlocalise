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
import { siSanity } from "simple-icons";

import { queueSanityPushRun } from "@/lib/sanity/queue-sanity-push-run";
import { isSanityCatSourcePath } from "@/lib/sanity/segment-file";

import {
  ContentEditorPushButton,
  type ContentEditorPushButtonProps,
} from "./content-editor-push-button";
import type { ContentEditorPushConnector } from "./content-editor-push-connector";
import { contentEditorSanityPushButtonMessages as messages } from "./content-editor-sanity-push-button.messages";
import {
  contentEditorSanityIngestQueryKey,
  contentEditorSanityPushDocumentsQueryKey,
  contentEditorSanityPushQueryKey,
  fetchContentEditorSanityIngestCandidates,
  fetchContentEditorSanityPushCandidates,
  fetchContentEditorSanityPushDocuments,
  invalidateContentEditorSanityPushQueries,
  sanityDocumentTitleFromSourcePath,
} from "./content-editor-sanity-push-queries";

type PushItem = Awaited<ReturnType<typeof fetchContentEditorSanityPushDocuments>>[number];
type PushCandidate = Awaited<ReturnType<typeof fetchContentEditorSanityPushCandidates>>[number];

const connector: ContentEditorPushConnector<PushItem, PushCandidate> = {
  logo: { icon: siSanity },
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
  isSourcePath: isSanityCatSourcePath,
  ingestCandidates: {
    queryKey: contentEditorSanityIngestQueryKey,
    fetch: fetchContentEditorSanityIngestCandidates,
  },
  pushCandidates: {
    queryKey: contentEditorSanityPushQueryKey,
    fetch: fetchContentEditorSanityPushCandidates,
  },
  items: {
    queryKey: contentEditorSanityPushDocumentsQueryKey,
    fetch: fetchContentEditorSanityPushDocuments,
  },
  itemTitle: (item) => sanityDocumentTitleFromSourcePath(item.sourcePath),
  newerCopies: {
    overwrites: (candidate) => candidate.overwriteSanityDrafts,
    overwrite: messages.pushPolicyOverwrite,
    keep: messages.pushPolicyKeepRemote,
  },
  queuePush: queueSanityPushRun,
  invalidate: invalidateContentEditorSanityPushQueries,
};

export function ContentEditorSanityPushButton(props: ContentEditorPushButtonProps) {
  return <ContentEditorPushButton connector={connector} {...props} />;
}
