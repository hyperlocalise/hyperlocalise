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
import type { ContentEditorGlossaryConceptTerm } from "@/packages/strings/describing-strings/string-types";

export type ContentEditorGlossaryTermStatus =
  | "preferred"
  | "admitted"
  | "draft"
  | "not_recommended"
  | "obsolete";

export function normalizedCatGlossaryTermStatus(
  term: ContentEditorGlossaryConceptTerm,
): ContentEditorGlossaryTermStatus {
  const normalized = term.status?.trim().toLowerCase().replaceAll(" ", "_");

  if (normalized) {
    if (normalized === "forbidden" || normalized === "not_recommended") {
      return "not_recommended";
    }
    if (normalized === "obsolete") {
      return "obsolete";
    }
    // An imported term can be both admitted and forbidden. The ban is what a translator needs.
    if (term.forbidden) {
      return "not_recommended";
    }
    if (normalized === "preferred" || normalized === "admitted" || normalized === "draft") {
      return normalized;
    }
  }

  if (term.forbidden) {
    return "not_recommended";
  }
  if (term.preferred) {
    return "preferred";
  }
  return "draft";
}
