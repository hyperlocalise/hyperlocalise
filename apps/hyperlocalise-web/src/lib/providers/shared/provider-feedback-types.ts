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
export type ProviderCommentChangedItem = {
  type: "provider_comment";
  findingId: string;
  status: "posted" | "skipped" | "failed";
  externalIssueUid?: string | null;
  hashcode?: string | null;
  locale?: string | null;
  message?: string | null;
};

export type ProviderTranslationWritebackChangedItem = {
  type: "provider_translation_writeback";
  itemId: string;
  externalStringId: string;
  key: string;
  locale: string;
  status: "uploaded" | "skipped" | "failed";
  sourceAgentRunId?: string | null;
  message?: string | null;
};
