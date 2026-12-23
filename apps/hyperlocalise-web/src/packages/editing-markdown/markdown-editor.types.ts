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
/** How the app stores an image that someone adds. Leave it out and only image addresses work. */
export type MarkdownImages = {
  /**
   * Stores the file and returns its address. To explain a failure, throw an `Error` whose message
   * is `unsupported_image_type` or `image_too_large`.
   */
  upload: (file: File) => Promise<{ url: string }>;
};

export type MarkdownSelectionAiRequest = {
  selectedText: string;
  instruction: string;
  documentContext: string;
};

export type MarkdownSelectionAiResult = {
  suggestion: string;
  reasoning: string;
};

export type MarkdownSelectionAiConfig = {
  sourceLocale: string;
  targetLocale: string;
  request: (input: MarkdownSelectionAiRequest) => Promise<MarkdownSelectionAiResult>;
  /** Text for a failure that trying again can't fix, or null for the usual message and a retry. */
  getErrorMessage?: (error: unknown) => string | null;
};
