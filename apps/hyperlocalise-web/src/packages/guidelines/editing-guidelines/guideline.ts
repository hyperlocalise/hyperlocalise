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
import type { GuidelineSource } from "@/packages/guidelines/linking-notion-pages/guideline-source";

/** `processing` lasts until the text can be searched, not only until the file was read. */
export type GuidelineStatus = "processing" | "ready" | "failed";

/** A document with the rules that translations have to follow. */
export type Guideline = {
  id: string;
  title: string;
  filename: string;
  contentType: string;
  byteSize: number;
  characterCount: number;
  /** Only the beginning of a very long file is used. */
  truncated: boolean;
  /** Empty when it applies to every locale. */
  locales: string[];
  /** Applies to every project. */
  isGlobal: boolean;
  /** Always applies, instead of only where its text fits. */
  mandatory: boolean;
  status: GuidelineStatus;
  errorCode: string | null;
  content?: string;
  /** Set while the guideline follows a page in Notion. */
  source?: GuidelineSource | null;
};

/** The text of a file or of a linked page is not edited here. */
export function hasEditableText({
  contentType,
  source,
}: Pick<Guideline, "contentType" | "source">) {
  return source == null && contentType.startsWith("text/");
}
