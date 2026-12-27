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
import { describe, expect, it } from "vite-plus/test";

import type { ProjectLocaleProgressRow } from "@/api/routes/project/project.schema";

import type { ApiJob } from "../../../jobs/_components/job-row";

import {
  buildLanguageRows,
  countLanguagesByFilter,
  deriveLanguageStatus,
  filterLanguageRows,
  paginate,
  wordProgressTotals,
  type LanguageSort,
  openJobsByLocale,
} from "./project-overview-languages-model";
import { projectOverviewJobsFixture } from "./project-overview.fixture";

function row(
  locale: string,
  words: ProjectLocaleProgressRow["words"],
  phrases: ProjectLocaleProgressRow["phrases"] = words,
): ProjectLocaleProgressRow {
  return {
    locale,
    translationProgress: 0,
    approvalProgress: 0,
    words,
    phrases,
    lastActivityAt: null,
  };
}

function job(overrides: Partial<ApiJob>): ApiJob {
  return { ...projectOverviewJobsFixture[0]!, ...overrides };
}

describe("deriveLanguageStatus", () => {
  it("reads word counts when no job is open", () => {
    expect(deriveLanguageStatus(row("fr", { total: 10, translated: 10, approved: 10 })).kind).toBe(
      "approved",
    );
    expect(deriveLanguageStatus(row("fr", { total: 10, translated: 6, approved: 2 })).kind).toBe(
      "needs-review",
    );
    expect(deriveLanguageStatus(row("fr", { total: 10, translated: 0, approved: 0 })).kind).toBe(
      "not-started",
    );
    expect(deriveLanguageStatus(row("fr", { total: 10, translated: 4, approved: 4 }))).toEqual({
      kind: "words-left",
      words: 6,
      strings: 6,
    });
  });

  it("does not finish a language while a string without words is left", () => {
    const words = { total: 10, translated: 10, approved: 10 };
    expect(
      deriveLanguageStatus(row("fr", words, { total: 4, translated: 4, approved: 3 })).kind,
    ).toBe("needs-review");
    expect(
      deriveLanguageStatus(row("fr", words, { total: 4, translated: 3, approved: 3 })),
    ).toEqual({ kind: "words-left", words: 0, strings: 1 });
  });

  it("puts a failed job first, even when another job is queued", () => {
    const failed = job({ id: "a", status: "failed", updatedAt: "2026-01-01T00:00:00Z" });
    const queued = job({ id: "b", status: "queued", updatedAt: "2026-01-02T00:00:00Z" });
    const words = row("de", { total: 10, translated: 0, approved: 0 });
    expect(deriveLanguageStatus(words, [failed]).kind).toBe("failed");
    expect(deriveLanguageStatus(words, [queued, failed]).kind).toBe("failed");
    expect(deriveLanguageStatus(words, [queued]).kind).toBe("translating");
  });

  it("leaves out a failure that is settled", () => {
    const settled = job({ id: "a", status: "failed", failureSettled: true });
    expect(openJobsByLocale([settled]).size).toBe(0);
    expect(openJobsByLocale([{ ...settled, failureSettled: false }]).size).toBeGreaterThan(0);
  });

  it("shows a retried job as queued for retry", () => {
    const retried = { ...job({ id: "a", status: "queued" }), retried: true };
    const words = row("de", { total: 10, translated: 0, approved: 0 });
    expect(deriveLanguageStatus(words, [retried])).toEqual({ kind: "retry-queued", job: retried });
  });
});

describe("language rows", () => {
  const rows = buildLanguageRows({
    locales: [
      row("fr-FR", { total: 10, translated: 10, approved: 10 }),
      row("de-DE", { total: 10, translated: 5, approved: 0 }),
      row("es-ES", { total: 10, translated: 0, approved: 0 }),
    ],
    jobs: [],
    getLabel: (locale) => ({ "fr-FR": "French", "de-DE": "German", "es-ES": "Spanish" })[locale]!,
  });

  it("counts each status filter", () => {
    expect(countLanguagesByFilter(rows)).toMatchObject({
      all: 3,
      approved: 1,
      "needs-review": 1,
      "not-started": 1,
    });
  });

  it("filters by status and search, then sorts", () => {
    expect(
      filterLanguageRows(rows, { query: "", filter: "all", sort: "za" }).map((item) => item.label),
    ).toEqual(["Spanish", "German", "French"]);
    expect(
      filterLanguageRows(rows, { query: "ger", filter: "needs-review", sort: "az" }),
    ).toHaveLength(1);
    expect(filterLanguageRows(rows, { query: "ger", filter: "approved", sort: "az" })).toEqual([]);
  });

  it("sorts by progress, with equal languages in name order", () => {
    const byProgress = [
      { locale: "fr-FR", label: "French", translated: 40, approved: 10 },
      { locale: "es-ES", label: "Spanish", translated: 0, approved: 0 },
      { locale: "nl-NL", label: "Dutch", translated: 40, approved: 20 },
      { locale: "de-DE", label: "German", translated: 0, approved: 0 },
    ].map(({ locale, label, translated, approved }) => ({
      ...rows[0]!,
      row: row(locale, { total: 100, translated, approved }),
      label,
      translatedPercent: translated,
      approvedPercent: approved,
    }));
    const labels = (sort: LanguageSort) =>
      filterLanguageRows(byProgress, { query: "", filter: "all", sort }).map(({ label }) => label);
    expect(labels("least-translated")).toEqual(["German", "Spanish", "French", "Dutch"]);
    expect(labels("most-translated")).toEqual(["Dutch", "French", "German", "Spanish"]);
  });
});

describe("paginate", () => {
  it("clamps the page and reports the visible range", () => {
    const items = Array.from({ length: 32 }, (_, index) => index);
    expect(paginate(items, 1, 6)).toMatchObject({ page: 1, pageCount: 6, first: 1, last: 6 });
    expect(paginate(items, 9, 6)).toMatchObject({ page: 6, first: 31, last: 32 });
    expect(paginate([], 1, 6)).toMatchObject({ page: 1, pageCount: 1, first: 0, last: 0 });
  });
});

describe("wordProgressTotals", () => {
  it("never shows 100% until every word is translated", () => {
    const totals = wordProgressTotals([row("fr", { total: 1000, translated: 999, approved: 500 })]);
    expect(totals).toMatchObject({
      total: 1000,
      approved: 500,
      awaitingReview: 499,
      untranslated: 1,
      translatedPercent: 99,
      approvedPercent: 50,
    });
  });

  it("never shows 100% while a string without words is left", () => {
    const words = { total: 10, translated: 10, approved: 10 };
    expect(
      wordProgressTotals([row("fr", words, { total: 4, translated: 4, approved: 3 })]),
    ).toMatchObject({ translatedPercent: 100, approvedPercent: 99 });
  });
});
