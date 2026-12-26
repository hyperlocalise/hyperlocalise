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
import { siGoogledrive } from "simple-icons";

import { queueGoogleDrivePushRun } from "@/lib/google-drive/queue-google-drive-push-run";
import { isGoogleDriveSourcePath } from "@/lib/google-drive/constants";

import {
  ContentEditorPushButton,
  type ContentEditorPushButtonProps,
} from "./content-editor-push-button";
import type { ContentEditorPushConnector } from "./content-editor-push-connector";
import { contentEditorGoogleDrivePushButtonMessages as messages } from "./content-editor-google-drive-push-button.messages";
import {
  contentEditorGoogleDriveIngestQueryKey,
  contentEditorGoogleDrivePushFilesQueryKey,
  contentEditorGoogleDrivePushQueryKey,
  fetchContentEditorGoogleDriveIngestCandidates,
  fetchContentEditorGoogleDrivePushCandidates,
  fetchContentEditorGoogleDrivePushFiles,
  googleDriveFileTitleFromSourcePath,
  invalidateContentEditorGoogleDrivePushQueries,
} from "./content-editor-google-drive-push-queries";

type PushItem = Awaited<ReturnType<typeof fetchContentEditorGoogleDrivePushFiles>>[number];
type PushCandidate = Awaited<
  ReturnType<typeof fetchContentEditorGoogleDrivePushCandidates>
>[number];

const connector: ContentEditorPushConnector<PushItem, PushCandidate> = {
  logo: { icon: siGoogledrive },
  messages: {
    button: messages.pushButton,
    queued: messages.pushQueued,
    failed: messages.pushFailed,
    title: messages.selectFilesTitle,
    description: messages.selectFilesDescription,
    search: messages.searchFilesLabel,
    loading: messages.loadingFiles,
    loadFailed: messages.loadFilesError,
    empty: messages.noFiles,
    noMatches: messages.noMatchingFiles,
    submit: messages.pushSelectedFiles,
  },
  isSourcePath: isGoogleDriveSourcePath,
  ingestCandidates: {
    queryKey: contentEditorGoogleDriveIngestQueryKey,
    fetch: fetchContentEditorGoogleDriveIngestCandidates,
  },
  pushCandidates: {
    queryKey: contentEditorGoogleDrivePushQueryKey,
    fetch: fetchContentEditorGoogleDrivePushCandidates,
  },
  items: {
    queryKey: contentEditorGoogleDrivePushFilesQueryKey,
    fetch: fetchContentEditorGoogleDrivePushFiles,
  },
  itemTitle: (item) => googleDriveFileTitleFromSourcePath(item.sourcePath),
  queuePush: queueGoogleDrivePushRun,
  invalidate: invalidateContentEditorGoogleDrivePushQueries,
};

export function ContentEditorGoogleDrivePushButton(props: ContentEditorPushButtonProps) {
  return <ContentEditorPushButton connector={connector} {...props} />;
}
