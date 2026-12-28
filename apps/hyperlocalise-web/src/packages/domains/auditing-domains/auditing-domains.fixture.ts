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
import type { AuditRunDetail, DomainAuditRun } from "./domain-audit-run";

export const storyFinishedRun: DomainAuditRun = {
  id: "run-2",
  status: "succeeded",
  createdAt: "2026-09-10T08:00:00.000Z",
  pageLimit: 100,
  pagesDiscovered: 86,
  pagesRendered: 86,
  score: 78,
  dimensionScores: { technical: 91, linguistic: 74, contextual: 70, visual: 82 },
  diff: { new: 3, unchanged: 12, fixed: 5 },
  previousRunId: "run-1",
  errorMessage: null,
};

export const storyFirstRun: DomainAuditRun = {
  ...storyFinishedRun,
  id: "run-1",
  createdAt: "2026-08-10T08:00:00.000Z",
  score: 71,
  diff: null,
  previousRunId: null,
};

export const storyRunningRun: DomainAuditRun = {
  ...storyFinishedRun,
  id: "run-3",
  status: "crawling",
  createdAt: "2026-09-12T08:00:00.000Z",
  pagesRendered: 34,
  score: null,
  dimensionScores: null,
  diff: null,
};

export const storyAuditDetail: AuditRunDetail = {
  checks: {
    failed: [{ id: "hreflang", title: "Pages link to their other languages", score: 42 }],
    watch: [{ id: "dates", title: "Dates follow the locale", score: 81 }],
    aiAssessed: [{ id: "tone", title: "The tone fits the market", score: 77 }],
    passed: [{ id: "lang", title: "Pages say which language they are in", score: 100 }],
    notApplicable: [{ id: "rtl", title: "Right-to-left layout", score: null }],
  },
  checkReach: {
    hreflang: { affectedPages: 14, affectedTemplates: 2 },
    dates: { affectedPages: 3, affectedTemplates: 1 },
  },
  templateKeys: ["/blog/:slug", "/pricing"],
  locales: ["fr-FR", "ja-JP"],
  findings: [
    {
      id: "finding-1",
      severity: "critical",
      title: "French page has no link to the Japanese one",
      summary: "Search engines may show the wrong language.",
      url: "https://acme.com/fr/pricing",
      templateKey: "/pricing",
      locale: "fr-FR",
      location: "head",
      evidence: '<link rel="alternate" hreflang="en">',
      advice: "Add a link for each language of the page.",
      diffState: "new",
    },
    {
      id: "finding-2",
      severity: "medium",
      title: "The date is written the American way",
      summary: "Readers in France expect the day first.",
      url: "https://acme.com/fr/blog/launch",
      templateKey: "/blog/:slug",
      locale: "fr-FR",
      location: null,
      evidence: "09/04/2026",
      advice: null,
      diffState: "unchanged",
    },
  ],
  findingsTotal: 120,
};
