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
import type { KeywordCatalog, KeywordIdea, SerpResult } from "./keyword-idea";
import type { KeywordRank } from "./keyword-ranks";

const months = (volumes: number[]) =>
  volumes.map((volume, index) => ({ month: `2026-0${index + 3}`, volume }));

const result = (position: number, host: string, isOwn = false): SerpResult => ({
  position,
  title: `Traduction automatique | ${host}`,
  url: `https://${host}/fr`,
  snippet: "Traduisez vos produits dans toutes les langues de vos clients.",
  isOwn,
});

const keywords: KeywordIdea[] = [
  {
    id: "automatic",
    keyword: "traduction automatique",
    volume: 8100,
    kd: 62,
    cpc: 1.8,
    competition: 0.41,
    intent: "informational",
    monthlySearches: months([7400, 7900, 8600, 8100, 8300, 9100, 8800]),
  },
  {
    id: "software",
    keyword: "logiciel de traduction",
    volume: 5400,
    kd: 48,
    cpc: 3.2,
    competition: 0.67,
    intent: "commercial",
  },
  {
    id: "api",
    keyword: "api de traduction pour les équipes de localisation",
    volume: 720,
    kd: 22,
    cpc: 4.6,
    competition: 0.3,
    intent: "transactional",
  },
];

export const storyKeywordCatalog: KeywordCatalog = {
  domain: { domainKey: "hyperlocalise.com" },
  market: { id: "france-fr" },
  keywords,
  serpByKeywordId: {
    automatic: [result(1, "example.com"), result(3, "hyperlocalise.com", true)],
  },
  cpcCurrency: "EUR",
};

export const storyRanks: KeywordRank[] = [
  {
    id: "rank-automatic",
    keyword: "traduction automatique",
    position: 3,
    previousPosition: 7,
    url: "/fr/traduction-automatique",
    volume: 8100,
    device: "desktop",
  },
  {
    id: "rank-software",
    keyword: "logiciel de traduction",
    position: 12,
    previousPosition: 8,
    url: "/fr/logiciel",
    volume: 5400,
    device: "mobile",
  },
  {
    id: "rank-new",
    keyword: "api de traduction",
    position: null,
    previousPosition: null,
    url: "",
    volume: 0,
  },
];
