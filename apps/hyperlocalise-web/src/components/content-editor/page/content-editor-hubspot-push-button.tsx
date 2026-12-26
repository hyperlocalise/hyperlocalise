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

import { Text } from "@/components/ui/typography";
import { queueHubspotPushRun } from "@/lib/hubspot/queue-hubspot-push-run";
import { isHubspotSourcePath } from "@/lib/hubspot/source-path";

import {
  ContentEditorPushButton,
  type ContentEditorPushButtonProps,
} from "./content-editor-push-button";
import type { ContentEditorPushConnector } from "./content-editor-push-connector";
import { contentEditorHubspotPushButtonMessages as messages } from "./content-editor-hubspot-push-button.messages";
import {
  contentEditorHubspotIngestQueryKey,
  contentEditorHubspotPushItemsQueryKey,
  contentEditorHubspotPushQueryKey,
  fetchContentEditorHubspotIngestCandidates,
  fetchContentEditorHubspotPushCandidates,
  fetchContentEditorHubspotPushItems,
  invalidateContentEditorHubspotPushQueries,
} from "./content-editor-hubspot-push-queries";

type PushItem = Awaited<ReturnType<typeof fetchContentEditorHubspotPushItems>>[number];
type PushCandidate = Awaited<ReturnType<typeof fetchContentEditorHubspotPushCandidates>>[number];

const connector: ContentEditorPushConnector<PushItem, PushCandidate> = {
  logo: { src: "/images/hubspot-logo.svg" },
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
  isSourcePath: isHubspotSourcePath,
  ingestCandidates: {
    queryKey: contentEditorHubspotIngestQueryKey,
    fetch: fetchContentEditorHubspotIngestCandidates,
  },
  pushCandidates: {
    queryKey: contentEditorHubspotPushQueryKey,
    fetch: fetchContentEditorHubspotPushCandidates,
  },
  items: {
    queryKey: contentEditorHubspotPushItemsQueryKey,
    fetch: fetchContentEditorHubspotPushItems,
  },
  itemTitle: (item) => item.name,
  newerCopies: {
    overwrites: (candidate) => candidate.overwriteWhenRemoteNewer,
    overwrite: messages.pushPolicyOverwrite,
    keep: messages.pushPolicyKeepRemote,
  },
  warning: (items) =>
    items.some((item) => item.resourceKind === "blog") ? (
      <>
        <Text tagName="span" size="inherit" weight="medium">
          <FormattedMessage {...messages.blogLanguageReminderTitle} />
        </Text>{" "}
        <FormattedMessage {...messages.blogLanguageReminder} />
      </>
    ) : null,
  queuePush: queueHubspotPushRun,
  invalidate: invalidateContentEditorHubspotPushQueries,
};

export function ContentEditorHubspotPushButton(props: ContentEditorPushButtonProps) {
  return <ContentEditorPushButton connector={connector} {...props} />;
}
