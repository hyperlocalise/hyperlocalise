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
import type { TranslationOrigin } from "@/lib/projects/translations/translation-origin-rule";

/** What a person should check in an AI translation. */
export type TranslationCheck = "glossary_term" | "text_only" | "source_changed" | "low_quality";

/** How a string's saved translation was made (`editorCatHowTranslated` in go-svc). */
export interface TranslationFacts {
  origin: TranslationOrigin;
  /** When the origin's text was written, before anyone edited it. */
  translatedAt: string;
  model: { provider: string; model: string } | null;
  /** Whether what AI was given was kept. Without it the lists below are empty. */
  saved: boolean;
  /** An engine such as Lara, which gets the text alone. */
  machineTranslation: boolean;
  /** AI's own text, when someone changed it since. */
  originalText: string | null;
  edit: { name: string; at: string } | null;
  /** The source text AI translated, when it changed since. */
  earlierSourceText: string | null;
  /** Terms the string holds, and whether the translation has them now. */
  glossaryTerms: { source: string; target: string; forbidden: boolean; followed: boolean }[];
  /** AI's first answer broke a rule, so it was asked again. */
  askedAgain: boolean;
  matches: { source: string; target: string; matchPercent: number | null; memoryName?: string }[];
  guidelines: { title: string; version: number; mandatory: boolean; omitted?: boolean }[];
  projectContext: string;
  jobDescription: string;
  stringContext: string;
  screenshot: boolean;
  /** The score of the match a translation memory filled the string with. */
  memoryMatchPercent: number | null;
  /** The QA scan's estimate, out of 100. */
  quality: { score: number; reason: string; estimatedAt: string } | null;
  checks: TranslationCheck[];
}
