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
import type {
  ProjectFileContentEditorComment,
  ProjectFileContentEditorTranslationResponse,
} from "@/api/routes/project/project.schema";

/**
 * A reviewer sends a translated string back to its translator (go-svc `editor-cat-send-back.go`,
 * `POST .../files/detail/cat/segments/{externalStringId}/send-back`).
 */
export interface CatSendBackBody {
  sourcePath: string;
  targetLocale: string;
  /** Required. Posted as a comment on the string and quoted in the translator's notification. */
  reason: string;
  /** The translation version the reviewer saw; a newer one is refused with `stale_base`. */
  baseVersion?: number;
}

export interface CatSendBackResponse {
  /** The translation, now `rejected`, with its text kept. */
  translation: ProjectFileContentEditorTranslationResponse["translation"];
  /** The reason, as a comment on the string. */
  comment: ProjectFileContentEditorComment;
  /** Who got a `sent_back` notification: the string's last human translator, or nobody. */
  notifiedUserIds: string[];
  /**
   * The translator's done task that holds the string, opened again so they can fix it, or null
   * when none was. Older go-svc builds leave it out.
   */
  reopenedJobId?: string | null;
}
