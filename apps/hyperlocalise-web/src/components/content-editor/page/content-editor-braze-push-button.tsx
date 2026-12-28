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
import { queueBrazePushRun } from "@/lib/braze/queue-braze-push-run";
import { isBrazeSourcePath } from "@/lib/braze/source-paths";

import {
  ContentEditorPushButton,
  type ContentEditorPushButtonProps,
} from "./content-editor-push-button";
import type { ContentEditorPushConnector } from "./content-editor-push-connector";
import { contentEditorBrazePushButtonMessages as messages } from "./content-editor-braze-push-button.messages";
import {
  brazeItemTitleFromSourcePath,
  contentEditorBrazeIngestQueryKey,
  contentEditorBrazePushItemsQueryKey,
  contentEditorBrazePushQueryKey,
  fetchContentEditorBrazeIngestCandidates,
  fetchContentEditorBrazePushCandidates,
  fetchContentEditorBrazePushItems,
  invalidateContentEditorBrazePushQueries,
} from "./content-editor-braze-push-queries";

type PushItem = Awaited<ReturnType<typeof fetchContentEditorBrazePushItems>>[number];
type PushCandidate = Awaited<ReturnType<typeof fetchContentEditorBrazePushCandidates>>[number];

const connector: ContentEditorPushConnector<PushItem, PushCandidate> = {
  logo: { src: "/images/braze-logo.svg" },
  messages: {
    button: messages.pushButton,
    queued: messages.pushQueued,
    failed: messages.pushFailed,
    title: messages.selectItemsTitle,
    description: messages.selectItemsDescription,
    search: messages.searchItemsLabel,
    loading: messages.loadingItems,
    loadFailed: messages.loadItemsError,
    empty: messages.noItems,
    noMatches: messages.noMatchingItems,
    submit: messages.pushSelectedItems,
  },
  isSourcePath: isBrazeSourcePath,
  ingestCandidates: {
    queryKey: contentEditorBrazeIngestQueryKey,
    fetch: fetchContentEditorBrazeIngestCandidates,
  },
  pushCandidates: {
    queryKey: contentEditorBrazePushQueryKey,
    fetch: fetchContentEditorBrazePushCandidates,
  },
  items: { queryKey: contentEditorBrazePushItemsQueryKey, fetch: fetchContentEditorBrazePushItems },
  itemTitle: (item) => brazeItemTitleFromSourcePath(item.sourcePath),
  newerCopies: {
    overwrites: (candidate) => candidate.overwriteWhenRemoteNewer,
    overwrite: messages.pushPolicyOverwrite,
    keep: messages.pushPolicyKeepRemote,
  },
  queuePush: queueBrazePushRun,
  invalidate: invalidateContentEditorBrazePushQueries,
};

export function ContentEditorBrazePushButton(props: ContentEditorPushButtonProps) {
  return <ContentEditorPushButton connector={connector} {...props} />;
}
