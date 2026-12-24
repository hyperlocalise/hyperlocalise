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
import type { GlossarySourceTerm } from "@/lib/glossary/glossary-term-match";

export type ProviderQaGlossaryTerm = {
  sourceTerm: string;
  targetTerm: string;
  targetLocale: string;
  forbidden: boolean;
  caseSensitive: boolean;
  /** True when word forms are off: only the term as written matches the source text. */
  exactFormOnly?: boolean;
  /** Admitted terms that also satisfy a preferred term. */
  acceptedTargetTerms?: string[];
  /** Higher-priority terms: the rule does not apply to source text that holds one of them. */
  overriddenBy?: GlossarySourceTerm[];
};
