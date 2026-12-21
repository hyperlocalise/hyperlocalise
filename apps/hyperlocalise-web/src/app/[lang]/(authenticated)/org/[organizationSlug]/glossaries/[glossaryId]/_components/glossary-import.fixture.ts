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
import type {
  GlossaryImportInspection,
  GlossaryInterchangeReport,
} from "@/lib/go-svc/go-svc-client.types";

/** A file with one column per language, two of whose columns match nothing. */
export const wideInspectionFixture: GlossaryImportInspection = {
  layout: "wide",
  columns: [
    {
      header: "en",
      sample: ["Checkout", "Cart"],
      suggestion: { kind: "locale", value: "en-US" },
      exact: true,
    },
    {
      header: "vi_VN",
      sample: ["Thanh toán", "Giỏ hàng"],
      suggestion: { kind: "locale", value: "vi-VN" },
      exact: true,
    },
    { header: "Français", sample: ["Paiement", "Panier"], suggestion: null, exact: false },
    {
      header: "Notes",
      sample: ["Button on the cart page"],
      suggestion: { kind: "field", value: "note" },
      exact: true,
    },
    { header: "Owner", sample: ["Growth team"], suggestion: null, exact: false },
  ],
  locales: ["en-US", "vi-VN"],
  sourceLocale: "en-US",
  availableLocales: ["en-US", "vi-VN", "fr-FR"],
};

export const previewReportFixture: GlossaryInterchangeReport = {
  report: {
    id: "run-preview",
    operation: "import",
    status: "completed",
    format: "csv",
    mode: "preview",
    sourceFilename: "terms.csv",
    counts: { concepts: 6, terms: 14, new: 1, updated: 1, unchanged: 4, skipped: 2 },
    createdAt: "2026-08-19T12:00:00.000Z",
    completedAt: "2026-08-19T12:00:04.000Z",
    committedRunId: null,
    preview: {
      rows: [
        {
          conceptId: null,
          primaryTerm: "Wishlist",
          kind: "new",
          changes: [
            { locale: "en-US", field: "term", before: null, after: "Wishlist" },
            { locale: "vi-VN", field: "term", before: null, after: "Danh sách yêu thích" },
          ],
        },
        {
          conceptId: "concept-1",
          primaryTerm: "Checkout",
          kind: "updated",
          changes: [
            {
              locale: null,
              field: "note",
              before: "Payment page",
              after: "Button on the cart page",
            },
          ],
        },
      ],
      skipped: [
        {
          sourceRow: 5,
          term: "Giỏ hàng",
          code: "missing_source_locale",
          message: "Concept has no valid source-locale term.",
        },
        { sourceRow: 9, term: "", code: "row_has_no_terms", message: "The row has no term." },
      ],
      truncated: false,
      replaceBlocked: false,
    },
  },
  entries: [],
};

/** A preview of a file the glossary already has in full. */
export const unchangedPreviewReportFixture: GlossaryInterchangeReport = {
  report: {
    ...previewReportFixture.report,
    counts: { concepts: 6, terms: 14, new: 0, updated: 0, unchanged: 6, skipped: 0 },
    preview: { rows: [], skipped: [], truncated: false, replaceBlocked: false },
  },
  entries: [],
};

/** A Replace all preview that cannot be applied, because a row has an error. */
export const blockedReplaceReportFixture: GlossaryInterchangeReport = {
  report: {
    ...previewReportFixture.report,
    counts: { concepts: 2, terms: 4, new: 1, updated: 0, unchanged: 1, removed: 1, skipped: 1 },
    preview: {
      rows: [
        previewReportFixture.report.preview!.rows[0]!,
        {
          conceptId: "concept-2",
          primaryTerm: "Basket",
          kind: "removed",
          changes: [{ locale: "en-US", field: "term", before: "Basket", after: null }],
        },
      ],
      skipped: [
        {
          sourceRow: 4,
          term: "inconnu",
          code: "invalid_locale",
          message: "not a locale is not a language tag.",
        },
      ],
      truncated: false,
      replaceBlocked: true,
    },
  },
  entries: [],
};
