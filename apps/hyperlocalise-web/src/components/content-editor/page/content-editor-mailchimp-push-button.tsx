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
import { queueMailchimpPushRun } from "@/lib/mailchimp/queue-mailchimp-push-run";
import { isMailchimpSourcePath } from "@/lib/mailchimp/html-envelope";

import {
  ContentEditorPushButton,
  type ContentEditorPushButtonProps,
} from "./content-editor-push-button";
import type { ContentEditorPushConnector } from "./content-editor-push-connector";
import { contentEditorMailchimpPushButtonMessages as messages } from "./content-editor-mailchimp-push-button.messages";
import {
  contentEditorMailchimpIngestQueryKey,
  contentEditorMailchimpPushItemsQueryKey,
  contentEditorMailchimpPushQueryKey,
  fetchContentEditorMailchimpIngestCandidates,
  fetchContentEditorMailchimpPushCandidates,
  fetchContentEditorMailchimpPushItems,
  invalidateContentEditorMailchimpPushQueries,
} from "./content-editor-mailchimp-push-queries";

type PushItem = Awaited<ReturnType<typeof fetchContentEditorMailchimpPushItems>>[number];
type PushCandidate = Awaited<ReturnType<typeof fetchContentEditorMailchimpPushCandidates>>[number];

const connector: ContentEditorPushConnector<PushItem, PushCandidate> = {
  logo: { src: "/images/mailchimp-logo.svg" },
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
  isSourcePath: isMailchimpSourcePath,
  ingestCandidates: {
    queryKey: contentEditorMailchimpIngestQueryKey,
    fetch: fetchContentEditorMailchimpIngestCandidates,
  },
  pushCandidates: {
    queryKey: contentEditorMailchimpPushQueryKey,
    fetch: fetchContentEditorMailchimpPushCandidates,
  },
  items: {
    queryKey: contentEditorMailchimpPushItemsQueryKey,
    fetch: fetchContentEditorMailchimpPushItems,
  },
  itemTitle: (item) => item.name,
  newerCopies: {
    overwrites: (candidate) => candidate.overwriteWhenRemoteNewer,
    overwrite: messages.pushPolicyOverwrite,
    keep: messages.pushPolicyKeepRemote,
  },
  queuePush: queueMailchimpPushRun,
  invalidate: invalidateContentEditorMailchimpPushQueries,
};

export function ContentEditorMailchimpPushButton(props: ContentEditorPushButtonProps) {
  return <ContentEditorPushButton connector={connector} {...props} />;
}
