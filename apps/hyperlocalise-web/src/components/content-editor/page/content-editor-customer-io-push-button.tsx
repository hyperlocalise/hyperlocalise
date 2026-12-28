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
import { queueCustomerIoPushRun } from "@/lib/customer-io/queue-customer-io-push-run";
import { isCustomerIoSourcePath } from "@/lib/customer-io/source-path";

import {
  ContentEditorPushButton,
  type ContentEditorPushButtonProps,
} from "./content-editor-push-button";
import type { ContentEditorPushConnector } from "./content-editor-push-connector";
import { contentEditorCustomerIoPushButtonMessages as messages } from "./content-editor-customer-io-push-button.messages";
import {
  contentEditorCustomerIoIngestQueryKey,
  contentEditorCustomerIoPushItemsQueryKey,
  contentEditorCustomerIoPushQueryKey,
  fetchContentEditorCustomerIoIngestCandidates,
  fetchContentEditorCustomerIoPushCandidates,
  fetchContentEditorCustomerIoPushItems,
  invalidateContentEditorCustomerIoPushQueries,
} from "./content-editor-customer-io-push-queries";

type PushItem = Awaited<ReturnType<typeof fetchContentEditorCustomerIoPushItems>>[number];
type PushCandidate = Awaited<ReturnType<typeof fetchContentEditorCustomerIoPushCandidates>>[number];

const connector: ContentEditorPushConnector<PushItem, PushCandidate> = {
  logo: { src: "/images/customerio-logo.svg" },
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
  isSourcePath: isCustomerIoSourcePath,
  ingestCandidates: {
    queryKey: contentEditorCustomerIoIngestQueryKey,
    fetch: fetchContentEditorCustomerIoIngestCandidates,
  },
  pushCandidates: {
    queryKey: contentEditorCustomerIoPushQueryKey,
    fetch: fetchContentEditorCustomerIoPushCandidates,
  },
  items: {
    queryKey: contentEditorCustomerIoPushItemsQueryKey,
    fetch: fetchContentEditorCustomerIoPushItems,
  },
  itemTitle: (item) => item.name,
  newerCopies: {
    overwrites: (candidate) => candidate.overwriteWhenRemoteNewer,
    overwrite: messages.pushPolicyOverwrite,
    keep: messages.pushPolicyKeepRemote,
  },
  queuePush: queueCustomerIoPushRun,
  invalidate: invalidateContentEditorCustomerIoPushQueries,
};

export function ContentEditorCustomerIoPushButton(props: ContentEditorPushButtonProps) {
  return <ContentEditorPushButton connector={connector} {...props} />;
}
