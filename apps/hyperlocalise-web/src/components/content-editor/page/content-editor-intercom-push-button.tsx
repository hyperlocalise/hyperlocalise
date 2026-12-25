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
import { siIntercom } from "simple-icons";

import { queueIntercomPushRun } from "@/lib/intercom/queue-intercom-push-run";
import { isIntercomSourcePath } from "@/lib/intercom/source-path";

import {
  ContentEditorPushButton,
  type ContentEditorPushButtonProps,
} from "./content-editor-push-button";
import type { ContentEditorPushConnector } from "./content-editor-push-connector";
import { contentEditorIntercomPushButtonMessages as messages } from "./content-editor-intercom-push-button.messages";
import {
  contentEditorIntercomIngestQueryKey,
  contentEditorIntercomPushArticlesQueryKey,
  contentEditorIntercomPushQueryKey,
  fetchContentEditorIntercomIngestCandidates,
  fetchContentEditorIntercomPushArticles,
  fetchContentEditorIntercomPushCandidates,
  intercomArticleTitleFromSourcePath,
  invalidateContentEditorIntercomPushQueries,
} from "./content-editor-intercom-push-queries";

type PushItem = Awaited<ReturnType<typeof fetchContentEditorIntercomPushArticles>>[number];
type PushCandidate = Awaited<ReturnType<typeof fetchContentEditorIntercomPushCandidates>>[number];

const connector: ContentEditorPushConnector<PushItem, PushCandidate> = {
  logo: { icon: siIntercom },
  messages: {
    button: messages.pushButton,
    queued: messages.pushQueued,
    failed: messages.pushFailed,
    title: messages.selectArticlesTitle,
    description: messages.selectArticlesDescription,
    search: messages.searchArticlesLabel,
    loading: messages.loadingArticles,
    loadFailed: messages.loadArticlesError,
    empty: messages.noArticles,
    noMatches: messages.noMatchingArticles,
    submit: messages.pushSelectedArticles,
  },
  isSourcePath: isIntercomSourcePath,
  ingestCandidates: {
    queryKey: contentEditorIntercomIngestQueryKey,
    fetch: fetchContentEditorIntercomIngestCandidates,
  },
  pushCandidates: {
    queryKey: contentEditorIntercomPushQueryKey,
    fetch: fetchContentEditorIntercomPushCandidates,
  },
  items: {
    queryKey: contentEditorIntercomPushArticlesQueryKey,
    fetch: fetchContentEditorIntercomPushArticles,
  },
  itemTitle: (item) => intercomArticleTitleFromSourcePath(item.sourcePath),
  newerCopies: {
    overwrites: (candidate) => candidate.overwriteIntercomDrafts,
    overwrite: messages.pushPolicyOverwrite,
    keep: messages.pushPolicyKeepRemote,
  },
  queuePush: queueIntercomPushRun,
  invalidate: invalidateContentEditorIntercomPushQueries,
};

export function ContentEditorIntercomPushButton(props: ContentEditorPushButtonProps) {
  return <ContentEditorPushButton connector={connector} {...props} />;
}
