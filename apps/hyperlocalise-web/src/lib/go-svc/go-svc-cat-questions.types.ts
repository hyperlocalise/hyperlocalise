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
 * Questions about a string (go-svc `editor-cat-questions.go`,
 * `.../files/detail/cat/segments/{externalStringId}/questions`). Each is a query. A person reads
 * only the ones they asked, which is how a vendor asks: Queries itself is closed to them.
 */
export interface CatSegmentQuestionAnswer {
  id: string;
  author: string | null;
  fromAgent: boolean;
  /** Markdown, as written in the query's comments. */
  text: string;
  createdAt: string;
}

export interface CatSegmentQuestion {
  id: string;
  /** The query's own number, such as `WEB-12`, which the team knows it by. */
  identifier: string;
  text: string;
  status: string;
  createdAt: string;
  /** Oldest first. */
  answers: CatSegmentQuestionAnswer[];
}

export interface CatSegmentQuestionsResponse {
  /** Newest first. */
  questions: CatSegmentQuestion[];
  /** False when the person's role or the workspace's plan has no queries. */
  canAsk: boolean;
}

export interface CatAskQuestionBody {
  sourcePath: string;
  targetLocale: string;
  text: string;
}

export interface CatAskQuestionResponse {
  question: CatSegmentQuestion;
}
