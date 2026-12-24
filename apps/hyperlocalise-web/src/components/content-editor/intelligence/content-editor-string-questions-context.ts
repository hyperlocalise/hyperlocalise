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
import { createContext, use } from "react";

import type {
  CatSegmentQuestion,
  CatSegmentQuestionsResponse,
} from "@/lib/go-svc/go-svc-cat-questions.types";

/**
 * Asking the project's team about a string, for someone who is here through a task. Queries and
 * its panel are closed to them, so Key details holds what they asked and what came back.
 */
export type ContentEditorStringQuestions = {
  /** Tells one file and language's questions from another's in the query cache. */
  scope: readonly (string | null)[];
  load: (segmentId: string, signal?: AbortSignal) => Promise<CatSegmentQuestionsResponse>;
  ask: (segmentId: string, text: string) => Promise<CatSegmentQuestion>;
};

/** Null for people on the project's team, who ask in Queries. */
export const ContentEditorStringQuestionsContext =
  createContext<ContentEditorStringQuestions | null>(null);

export function useContentEditorStringQuestions() {
  return use(ContentEditorStringQuestionsContext);
}
