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
import { queueIterablePushRun } from "@/lib/iterable/queue-iterable-push-run";
import { isIterableSourcePath } from "@/lib/iterable/source-path";

import {
  ContentEditorPushButton,
  type ContentEditorPushButtonProps,
} from "./content-editor-push-button";
import type { ContentEditorPushConnector } from "./content-editor-push-connector";
import { contentEditorIterablePushButtonMessages as messages } from "./content-editor-iterable-push-button.messages";
import {
  contentEditorIterableIngestQueryKey,
  contentEditorIterablePushItemsQueryKey,
  contentEditorIterablePushQueryKey,
  fetchContentEditorIterableIngestCandidates,
  fetchContentEditorIterablePushCandidates,
  fetchContentEditorIterablePushItems,
  invalidateContentEditorIterablePushQueries,
} from "./content-editor-iterable-push-queries";

type PushItem = Awaited<ReturnType<typeof fetchContentEditorIterablePushItems>>[number];
type PushCandidate = Awaited<ReturnType<typeof fetchContentEditorIterablePushCandidates>>[number];

const connector: ContentEditorPushConnector<PushItem, PushCandidate> = {
  logo: { src: "/images/iterable-logo.png" },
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
  isSourcePath: isIterableSourcePath,
  ingestCandidates: {
    queryKey: contentEditorIterableIngestQueryKey,
    fetch: fetchContentEditorIterableIngestCandidates,
  },
  pushCandidates: {
    queryKey: contentEditorIterablePushQueryKey,
    fetch: fetchContentEditorIterablePushCandidates,
  },
  items: {
    queryKey: contentEditorIterablePushItemsQueryKey,
    fetch: fetchContentEditorIterablePushItems,
  },
  itemTitle: (item) => item.name,
  newerCopies: {
    overwrites: (candidate) => candidate.overwriteWhenRemoteNewer,
    overwrite: messages.pushPolicyOverwrite,
    keep: messages.pushPolicyKeepRemote,
  },
  queuePush: queueIterablePushRun,
  invalidate: invalidateContentEditorIterablePushQueries,
};

export function ContentEditorIterablePushButton(props: ContentEditorPushButtonProps) {
  return <ContentEditorPushButton connector={connector} {...props} />;
}
