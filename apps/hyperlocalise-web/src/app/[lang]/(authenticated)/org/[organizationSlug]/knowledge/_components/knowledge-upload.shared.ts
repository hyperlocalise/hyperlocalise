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

/** Matches the go-svc guideline upload limit. */
export const KNOWLEDGE_UPLOAD_MAX_BYTES = 25 * 1024 * 1024;

/** Every format the guideline extractor reads. */
export const KNOWLEDGE_UPLOAD_ACCEPT = ".pdf,.docx,.md,.markdown,.txt";

/** Google Drive, SharePoint, Notion, and website import on the upload page. */
export const KNOWLEDGE_EXTERNAL_IMPORT_SOURCES_ENABLED = false;

export type KnowledgeUploadActionId =
  | "google-drive"
  | "sharepoint"
  | "notion"
  | "import-website"
  | "markdown-text";
