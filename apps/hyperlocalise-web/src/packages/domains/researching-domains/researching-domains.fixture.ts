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
import type { AiEngine, BrandCompetitor, DomainRankings, PromptAnswer } from "./domain-research";

const history = (values: number[]) =>
  values.map((value, index) => ({ date: `2026-09-${String(index + 4).padStart(2, "0")}`, value }));

export const storyMetricHistory = {
  traffic: history([76000, 78200, 77500, 80100, 81700, 82500, 84000]),
  keywords: history([13100, 12900, 13000, 12650, 12500, 12580, 12400]),
  tracked: history([48, 48, 48, 48, 48, 48, 48]),
  aiMentions: history([28, 31, 30, 32, 34, 33, 36]),
};

export const storyRankings: DomainRankings = {
  topKeywords: [
    { keyword: "traduction automatique", position: 3, volume: 8100, etv: 1420.4 },
    { keyword: "logiciel de traduction", position: 8, volume: 5400, etv: 610.2 },
    {
      keyword: "meilleur logiciel de gestion de traduction pour les équipes de localisation",
      volume: 720,
      etv: 0,
    },
  ],
  topPages: [
    { page: "https://hyperlocalise.com/fr", keywordCount: 1840, etv: 32100 },
    { page: "https://hyperlocalise.com/fr/product", keywordCount: 912, etv: 12480 },
    {
      page: "https://hyperlocalise.com/fr/blog/comment-choisir-un-logiciel-de-gestion-de-traduction",
      keywordCount: 64,
      etv: 310,
    },
  ],
};

export const storyEngineMentions: Record<AiEngine, number> = {
  chatgpt: 42,
  claude: 36,
  gemini: 18,
  perplexity: 51,
};

export const storyCompetitors: BrandCompetitor[] = [
  { id: "lingua", name: "Lingua Cloud", mentions: 64, sentiment: "positive" },
  { id: "wordbridge", name: "Wordbridge", mentions: 31, sentiment: "mixed" },
  { id: "transly", name: "Transly", mentions: 12, sentiment: "negative" },
];

export const storyAnswers: PromptAnswer[] = [
  {
    engine: "chatgpt",
    mentioned: true,
    excerpt: "Teams that ship in many languages often pick Hyperlocalise or Lingua Cloud.",
  },
  {
    engine: "claude",
    mentioned: true,
    excerpt: "Hyperlocalise keeps translations close to the code, which suits product teams.",
  },
  { engine: "gemini", mentioned: false, excerpt: "Popular choices are Lingua Cloud and Transly." },
];
