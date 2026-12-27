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
import type { TranslationFacts } from "./translation-facts";

/** An AI translation with nothing kept about it, and what a case adds. */
export function howTranslated(facts: Partial<TranslationFacts> = {}): TranslationFacts {
  return {
    origin: "machine",
    translatedAt: "2026-12-26T14:14:00Z",
    model: { provider: "openai", model: "gpt-6-luna" },
    saved: true,
    machineTranslation: false,
    originalText: null,
    edit: null,
    earlierSourceText: null,
    glossaryTerms: [],
    askedAgain: false,
    matches: [],
    guidelines: [],
    projectContext: "",
    jobDescription: "",
    stringContext: "",
    screenshot: false,
    memoryMatchPercent: null,
    quality: null,
    checks: [],
    ...facts,
  };
}

/** AI missed one of three terms, with everything AI can be given. */
export const MISSED_TERM = howTranslated({
  askedAgain: true,
  checks: ["glossary_term", "low_quality"],
  glossaryTerms: [
    { source: "review", target: "lượt duyệt", forbidden: false, followed: false },
    { source: "Dashboard", target: "Bảng điều khiển", forbidden: false, followed: true },
    { source: "approval", target: "phê duyệt", forbidden: false, followed: true },
  ],
  matches: [
    {
      source: "Dashboard card showing how many translations need review.",
      target: "Thẻ bảng điều khiển hiển thị số bản dịch cần duyệt.",
      matchPercent: 92,
      memoryName: "Product UI",
    },
  ],
  guidelines: [
    { title: "Product voice", version: 3, mandatory: true },
    { title: "Vietnamese tone", version: 1, mandatory: false },
  ],
  projectContext: "A tool where teams review and approve translations.",
  jobDescription: "New dashboard, release 4.2",
  screenshot: true,
  quality: {
    score: 62,
    reason: "“đánh giá” can read as a customer rating.",
    estimatedAt: "2026-12-27T09:00:00Z",
  },
});
