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
import type { ProjectFileCatTargetRow } from "@/api/routes/project/project.schema";
import type { Owner } from "@/lib/harmonia/replica";
import { SavedLists } from "@/lib/harmonia/saved-lists";
import { SAVED_LISTS_STORE } from "@/lib/harmonia/saved-lists-database";

import type { ProjectFileContentEditorQueuePage } from "../project-file-content-editor-api";

/** Lists kept per browser. The least recently opened goes first. */
export const MAX_SAVED_QUEUES = 40;

/** The first page of a list as it last loaded, with its rows' translations and QA. */
export type ContentEditorSavedQueue = {
  page: ProjectFileContentEditorQueuePage;
  targets: readonly ProjectFileCatTargetRow[];
};

/** Keeps the first page of each list a person opened in the editor. */
export class ContentEditorSavedQueues extends SavedLists<ContentEditorSavedQueue> {
  constructor(owner: Owner) {
    super(owner, SAVED_LISTS_STORE, MAX_SAVED_QUEUES);
  }
}
