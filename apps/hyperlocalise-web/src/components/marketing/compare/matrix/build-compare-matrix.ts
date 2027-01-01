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
import type { MessageDescriptor } from "@formatjs/intl";

import type { ComparePage } from "@/components/marketing/compare/compare-page-content";
import { getIntlShape } from "@/lib/app-i18n/intl";

import {
  matrixExtraCopy,
  matrixFeatureCopy,
  matrixGroupCopy,
  matrixNoteCopy,
  matrixVoiceRoleCopy,
} from "./compare-matrix.copy";
import {
  MATRIX_DOCS_URL,
  matrixAskWords,
  matrixExtras,
  matrixFeatures,
  matrixPlatforms,
  matrixVoices,
  type MatrixDemoId,
  type MatrixFeatureId,
  type MatrixGroupId,
  type MatrixPlatformId,
  type MatrixSupport,
  type PlatformCell,
} from "./compare-matrix-data";
import {
  journeyAskWords,
  journeyFeatures,
  journeyVoices,
  type JourneyFeatureId,
} from "./compare-matrix-journeys";
import { journeyFeatureCopy } from "./compare-matrix-journeys.copy";

export type MatrixVoice = {
  quote: string;
  role: string;
  platformName: string;
  /** Month and year, already written for the reader. */
  date: string | null;
  url: string;
};

export type MatrixCell = {
  support: MatrixSupport;
  note?: string;
  sourceUrl?: string;
  voices: MatrixVoice[];
};

export type MatrixRow = {
  id: string;
  name: string;
  description: string;
  us: "yes" | "partial" | "no";
  docsUrl?: string;
  demo?: MatrixDemoId;
  cells: Record<string, MatrixCell>;
  /** What a visitor's question is matched against. Never shown. */
  askText: string;
};

export type MatrixGroup = {
  id: string;
  name: string;
  lead?: string;
  voice?: MatrixVoice;
  rows: MatrixRow[];
};

export type MatrixExtra = {
  id: string;
  name: string;
  description: string;
  docsUrl: string;
  askText: string;
};

export type CompareMatrixData = {
  columns: { id: string; name: string }[];
  groups: MatrixGroup[];
  /** Answers to questions about things that have no row, because they aren't compared yet. */
  extras: MatrixExtra[];
  /** Rows marked "not found" mean that we looked in the docs; a category table has none. */
  hasSources: boolean;
};

type FeatureId = MatrixFeatureId | JourneyFeatureId;
type Feature = {
  id: FeatureId;
  group: MatrixGroupId;
  us?: "partial" | "no";
  demo?: MatrixDemoId;
  docsPath?: string;
  cells: Partial<Record<MatrixPlatformId, PlatformCell>>;
};

const featureCopy = { ...matrixFeatureCopy, ...journeyFeatureCopy };
const askWords = { ...matrixAskWords, ...journeyAskWords };
const voices = [...matrixVoices, ...journeyVoices];

const GROUP_ORDER: readonly MatrixGroupId[] = [
  "context",
  "editor",
  "filters",
  "quality",
  "agents",
  "grow",
  "creative",
  "cost",
  "people",
  "files",
  "jobs",
  "translate",
  "knowledge",
  "connect",
  "deliver",
];

/** The voice beside each group's name. */
const GROUP_VOICE: Partial<
  Record<MatrixGroupId, { feature: FeatureId; platform: MatrixPlatformId }>
> = {
  context: { feature: "agentq", platform: "crowdin" },
  editor: { feature: "live", platform: "memoq" },
  filters: { feature: "or", platform: "phrase" },
  quality: { feature: "ignore", platform: "smartling" },
  people: { feature: "notify", platform: "phrase" },
  files: { feature: "pdf", platform: "memoq" },
  jobs: { feature: "managernote", platform: "phrase" },
  knowledge: { feature: "termpropose", platform: "phrase" },
  connect: { feature: "webflow", platform: "crowdin" },
};

function firstOf<Item extends { id: string }>(items: readonly Item[], id: string | undefined) {
  return [...items].sort((a, b) => Number(b.id === id) - Number(a.id === id));
}

/** Every feature against the six platforms. `firstId` puts the product a page is about first. */
export function buildPlatformMatrix(locale: string, firstId?: string): CompareMatrixData {
  const intl = getIntlShape(locale);
  const text = (message: MessageDescriptor) => intl.formatMessage(message);
  const platformName = (id: MatrixPlatformId) =>
    matrixPlatforms.find((platform) => platform.id === id)?.name ?? id;
  const voice = (entry: (typeof voices)[number]): MatrixVoice => ({
    quote: entry.quote,
    role: text(matrixVoiceRoleCopy[entry.role]),
    platformName: platformName(entry.platform),
    date:
      "month" in entry
        ? intl.formatDate(`${entry.month}-15`, { month: "short", year: "numeric", timeZone: "UTC" })
        : null,
    url: entry.url,
  });
  const voicesFor = (feature: string, platform: string) =>
    voices.filter((entry) => entry.feature === feature && entry.platform === platform).map(voice);

  const features: readonly Feature[] = [...matrixFeatures, ...journeyFeatures];
  const featureRows = features.map((feature) => {
    const copy = featureCopy[feature.id];
    const name = text(copy.name);
    return {
      group: feature.group,
      row: {
        id: feature.id,
        name,
        description: text(copy.description),
        us: feature.us ?? "yes",
        docsUrl: feature.docsPath ? `${MATRIX_DOCS_URL}${feature.docsPath}` : undefined,
        demo: feature.demo,
        cells: Object.fromEntries(
          matrixPlatforms.map(({ id }) => {
            const cell = feature.cells[id];
            return [
              id,
              {
                support: cell?.support ?? "unknown",
                note: cell?.note ? text(matrixNoteCopy[cell.note]) : undefined,
                sourceUrl: cell?.sourceUrl,
                voices: voicesFor(feature.id, id),
              } satisfies MatrixCell,
            ];
          }),
        ),
        askText: `${name} ${askWords[feature.id]}`,
      } satisfies MatrixRow,
    };
  });

  const groups: MatrixGroup[] = GROUP_ORDER.map((id) => {
    const { name, lead } = matrixGroupCopy[id];
    const chosen = GROUP_VOICE[id];
    const entry = voices.find(
      (candidate) =>
        candidate.feature === chosen?.feature && candidate.platform === chosen.platform,
    );
    return {
      id,
      name: text(name),
      lead: lead ? text(lead) : undefined,
      voice: entry ? voice(entry) : undefined,
      rows: featureRows.filter((feature) => feature.group === id).map((feature) => feature.row),
    };
  });

  return {
    columns: firstOf(matrixPlatforms, firstId).map(({ id, name }) => ({ id, name })),
    groups,
    extras: matrixExtras.map(({ id, docsPath }) => {
      const name = text(matrixExtraCopy[id].name);
      return {
        id,
        name,
        description: text(matrixExtraCopy[id].description),
        docsUrl: `${MATRIX_DOCS_URL}${docsPath}`,
        askText: `${name} ${matrixAskWords[id]}`,
      };
    }),
    hasSources: true,
  };
}

/**
 * The matrix for products that aren't in the six, such as dubbing tools: every product of the same
 * kind on that kind's own rows, with the page's product first.
 */
export function buildCategoryMatrix(
  pages: readonly ComparePage[],
  slug: string,
): CompareMatrixData {
  const current = pages.find((page) => page.slug === slug);
  const peers = pages.filter((page) => page.category === current?.category);

  return {
    columns: firstOf(
      peers.map((page) => ({ id: page.slug as string, name: page.competitorName })),
      slug,
    ),
    groups: (current?.pillars ?? []).map((pillar) => ({
      id: pillar.key,
      name: pillar.title,
      lead: pillar.summary,
      rows: pillar.rows.map((row) => ({
        id: row.key,
        name: row.label,
        description: row.hyperlocalise,
        us: "yes" as const,
        cells: Object.fromEntries(
          peers.map((page) => {
            const cell = page.pillars
              .flatMap((candidate) => candidate.rows)
              .find((candidate) => candidate.key === row.key);
            return [
              page.slug,
              {
                support: cell?.competitorSupport ?? "unknown",
                note: cell?.competitor,
                voices: [],
              } satisfies MatrixCell,
            ];
          }),
        ),
        askText: `${row.label} ${row.hyperlocalise}`,
      })),
    })),
    extras: [],
    hasSources: false,
  };
}

/** The full matrix of a comparison page. */
export function buildCompareMatrix(
  locale: string,
  pages: readonly ComparePage[],
  slug: string,
): CompareMatrixData {
  return matrixPlatforms.some((platform) => platform.id === slug)
    ? buildPlatformMatrix(locale, slug)
    : buildCategoryMatrix(pages, slug);
}
