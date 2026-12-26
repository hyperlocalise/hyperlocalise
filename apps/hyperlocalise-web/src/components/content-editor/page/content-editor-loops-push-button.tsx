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
import { FormattedMessage } from "react-intl";

import { queueLoopsPushRun } from "@/lib/loops/queue-loops-push-run";
import { isLoopsSourcePath } from "@/lib/loops/source-path";

import {
  ContentEditorPushButton,
  type ContentEditorPushButtonProps,
} from "./content-editor-push-button";
import type { ContentEditorPushConnector } from "./content-editor-push-connector";
import { contentEditorLoopsPushButtonMessages as messages } from "./content-editor-loops-push-button.messages";
import {
  contentEditorLoopsIngestQueryKey,
  contentEditorLoopsPushItemsQueryKey,
  contentEditorLoopsPushQueryKey,
  fetchContentEditorLoopsIngestCandidates,
  fetchContentEditorLoopsPushCandidates,
  fetchContentEditorLoopsPushItems,
  invalidateContentEditorLoopsPushQueries,
} from "./content-editor-loops-push-queries";

type PushItem = Awaited<ReturnType<typeof fetchContentEditorLoopsPushItems>>[number];
type PushCandidate = Awaited<ReturnType<typeof fetchContentEditorLoopsPushCandidates>>[number];

const connector: ContentEditorPushConnector<PushItem, PushCandidate> = {
  logo: { src: "/images/loops-logo.png" },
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
  isSourcePath: isLoopsSourcePath,
  ingestCandidates: {
    queryKey: contentEditorLoopsIngestQueryKey,
    fetch: fetchContentEditorLoopsIngestCandidates,
  },
  pushCandidates: {
    queryKey: contentEditorLoopsPushQueryKey,
    fetch: fetchContentEditorLoopsPushCandidates,
  },
  items: { queryKey: contentEditorLoopsPushItemsQueryKey, fetch: fetchContentEditorLoopsPushItems },
  itemTitle: (item) => item.name,
  newerCopies: {
    overwrites: (candidate) => candidate.overwriteWhenRemoteNewer,
    overwrite: messages.pushPolicyOverwrite,
    keep: messages.pushPolicyKeepRemote,
  },
  warning: () => <FormattedMessage {...messages.translationsReminder} />,
  queuePush: queueLoopsPushRun,
  invalidate: invalidateContentEditorLoopsPushQueries,
};

export function ContentEditorLoopsPushButton(props: ContentEditorPushButtonProps) {
  return <ContentEditorPushButton connector={connector} {...props} />;
}
