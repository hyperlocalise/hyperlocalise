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
import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import type {
  ContentEditorSegment,
  ContentEditorSegmentIntelligence,
} from "@/components/content-editor/shared/types";

type Row = {
  key: string;
  source: string;
  target?: string;
  locale?: string;
  terms?: [source: string, target: string, forbidden?: true][];
  memory?: [percent: number, source: string, target: string][];
  ai?: string;
};

const ROWS: Row[] = [
  {
    key: "dashboard.reviews.title",
    source: "Reviews awaiting approval",
    target: "Prüfungen, die auf Freigabe warten",
  },
  {
    key: "dashboard.reviews.summary",
    source: "The dashboard shows how many translations are still waiting for approval.",
    target: "Das Dashboard zeigt, wie viele Über",
    terms: [
      ["dashboard", "Dashboard"],
      ["translation", "Übersetzung"],
      ["approval", "Freigabe"],
      ["approval", "Genehmigung", true],
    ],
    memory: [
      [
        88,
        "The dashboard shows how many translations are waiting for review.",
        "Das Dashboard zeigt, wie viele Übersetzungen auf eine Überprüfung warten.",
      ],
      [
        74,
        "This page shows the translations that still need changes.",
        "Diese Seite zeigt die Übersetzungen, die noch überarbeitet werden müssen.",
      ],
    ],
    ai: "Das Dashboard zeigt, wie viele Übersetzungen noch auf ihre Freigabe warten.",
  },
  {
    key: "email.reminder.body",
    source: "Please review {count} translations before {deadline}.",
    terms: [
      ["translation", "Übersetzung"],
      ["review", "überprüfen"],
    ],
    memory: [
      [
        81,
        "Please review the translations by tomorrow.",
        "Bitte überprüfen Sie die Übersetzungen bis morgen.",
      ],
    ],
    ai: "Bitte überprüfen Sie {count} Übersetzungen vor dem {deadline}.",
  },
  {
    key: "settings.notifications.guide",
    source: "Notify me when a style guide changes",
    target: "Benachrichtigen, wenn sich ein Styleguide ändert",
  },
  {
    key: "settings.memory.description",
    source: "The translation memory reuses approved translations in every project.",
    terms: [
      ["translation memory", "Übersetzungsspeicher"],
      ["translation", "Übersetzung"],
      ["project", "Projekt"],
    ],
    memory: [
      [
        79,
        "Approved translations are saved in the translation memory.",
        "Freigegebene Übersetzungen werden im Übersetzungsspeicher gespeichert.",
      ],
    ],
    ai: "Der Übersetzungsspeicher verwendet freigegebene Übersetzungen in jedem Projekt wieder.",
  },
  {
    key: "job.status.importing",
    source: "Importing source strings",
    target: "Quelltexte werden importiert",
  },
  {
    key: "dashboard.open.ja",
    locale: "ja",
    source: "Open the dashboard and approve the translations.",
    terms: [
      ["dashboard", "ダッシュボード"],
      ["translation", "翻訳"],
      ["approve", "承認する"],
    ],
    memory: [
      [
        85,
        "Open the dashboard and check the translations.",
        "ダッシュボードを開いて翻訳を確認してください。",
      ],
    ],
    ai: "ダッシュボードを開いて、翻訳を承認してください。",
  },
  {
    key: "dashboard.ready.ar",
    locale: "ar",
    source: "The dashboard shows the approved translations.",
    terms: [
      ["dashboard", "لوحة المعلومات"],
      ["translation", "الترجمات"],
    ],
    memory: [
      [83, "The dashboard shows the new translations.", "تعرض لوحة المعلومات الترجمات الجديدة."],
    ],
    ai: "تعرض لوحة المعلومات الترجمات المعتمدة.",
  },
];

export const SEGMENTS: ContentEditorSegment[] = ROWS.map((row, index) => ({
  id: `row-${index + 1}`,
  index: index + 1,
  key: row.key,
  sourceText: row.source,
  targetText: row.target ?? "",
  sourceLocale: "en-US",
  targetLocale: row.locale ?? "de",
  status: row.target && index !== 1 ? "reviewed" : "pending",
}));

export const INTELLIGENCE: Record<string, ContentEditorSegmentIntelligence> = Object.fromEntries(
  ROWS.map((row, index) => [
    `row-${index + 1}`,
    {
      glossaryTerms: (row.terms ?? []).map(([source, target, forbidden], term) => ({
        id: `term-${index}-${term}`,
        source,
        target,
        approved: !forbidden,
        forbidden: Boolean(forbidden),
      })),
      translationMemoryMatches: (row.memory ?? []).map(
        ([matchPercent, sourceText, targetText], match) => ({
          id: `match-${index}-${match}`,
          sourceText,
          targetText,
          matchPercent,
        }),
      ),
      aiSuggestion: row.ai,
    },
  ]),
);

export const createDemoState = () =>
  createContentEditorWorkspaceState({
    segments: SEGMENTS,
    selectedSegmentId: "row-2",
    formatChecks: [],
    segmentFormatChecks: {},
    intelligence: INTELLIGENCE["row-2"],
    segmentIntelligence: INTELLIGENCE,
    breadcrumbs: ["Project", "Web app", "Jobs", "Translate to German"],
    fileContext: { targetLocale: "de" },
  });
