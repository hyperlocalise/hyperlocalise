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
// Glossary import and export run in Go (go-svc, the public API and the glossary interchange
// lambda). These types remain only for the test seeding helper in seed-glossary-import-document.ts.

export type InterchangeSeverity = "warning" | "error";

export type InterchangeDiagnostic = {
  severity: InterchangeSeverity;
  outcome?: "skipped" | "failed";
  counted?: boolean;
  code: string;
  message: string;
  sourceRow?: number;
  conceptId?: string;
  termId?: string;
  field?: string;
};

export type GlossaryInterchangeTerm = {
  id: string;
  conceptId: string;
  locale: string;
  term: string;
  description: string;
  note: string;
  partOfSpeech: string;
  gender: string | null;
  termType: string | null;
  url: string | null;
  lemma: string | null;
  status: string;
  caseSensitive: boolean;
  forbidden: boolean;
  provenance: string;
  reviewStatus: string;
  createdByUserId?: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type GlossaryInterchangeConcept = {
  id: string;
  primaryTerm: string;
  subject: string;
  definition: string;
  translatable: boolean;
  note: string;
  url: string | null;
  figure: string | null;
  languageDetails: Array<{
    locale: string;
    definition: string;
    note: string;
    userId: number | null;
    createdAt: string | null;
    updatedAt: string | null;
  }>;
  metadata: Record<string, unknown>;
  createdAt?: string | null;
  updatedAt?: string | null;
  terms: GlossaryInterchangeTerm[];
};

export type GlossaryImportDocument = {
  concepts: Array<{
    id: string;
    primaryTerm?: string;
    subject?: string;
    definition?: string;
    translatable?: boolean;
    note?: string;
    url?: string | null;
    figure?: string | null;
    languageDetails?: GlossaryInterchangeConcept["languageDetails"];
    metadata?: Record<string, unknown>;
    createdAt?: string;
    updatedAt?: string;
    terms: Array<
      Pick<GlossaryInterchangeTerm, "id" | "locale" | "term"> &
        Partial<Omit<GlossaryInterchangeTerm, "id" | "conceptId" | "locale" | "term">> & {
          conceptId?: string;
        }
    >;
  }>;
  diagnostics: InterchangeDiagnostic[];
};
