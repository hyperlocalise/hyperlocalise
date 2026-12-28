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
/**
 * The details of a memory match that people can hide. The score, and what warns about a match (it
 * needs review, differs from the translation or comes from another language), always show.
 */
export const CONTENT_EDITOR_TM_MATCH_DETAILS = [
  "source",
  "memory",
  "kind",
  "penalty",
  "adapted",
  "person",
  "project",
  "changed",
] as const;

export type ContentEditorTmMatchDetail = (typeof CONTENT_EDITOR_TM_MATCH_DETAILS)[number];

export function isContentEditorTmMatchDetail(value: unknown): value is ContentEditorTmMatchDetail {
  return CONTENT_EDITOR_TM_MATCH_DETAILS.includes(value as ContentEditorTmMatchDetail);
}
