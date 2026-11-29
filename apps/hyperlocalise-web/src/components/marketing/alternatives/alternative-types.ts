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

import type { UseCaseMockVisual } from "@/components/marketing/use-case/use-case-story-types";

type M = MessageDescriptor;

export const ALTERNATIVE_SLUGS = [
  "crowdin",
  "lokalise",
  "phrase",
  "smartling",
  "transifex",
] as const;

export type AlternativeSlug = (typeof ALTERNATIVE_SLUGS)[number];

export type AlternativeSupport = "yes" | "partial" | "no";

/** Icons for the "what you gain" cards. Kept as keys so the copy files stay server-safe. */
export type AlternativeGainIcon =
  | "guidelines"
  | "research"
  | "experiments"
  | "creative"
  | "regulation"
  | "workflows"
  | "quality"
  | "developer"
  | "vendors"
  | "agent";

/**
 * Everything on one "{competitor} alternative" page, as message descriptors.
 * The page is for people already shopping: it answers why teams switch, how the
 * move works, what they keep, what they gain, and when staying put is the better call.
 */
export type AlternativeStory = {
  slug: AlternativeSlug;
  hero: {
    headline: M;
    body: M;
  };
  /** What moves across in the hero animation. Values are literal sample sizes. */
  switchAssets: { label: M; value: string }[];
  reasons: {
    title: M;
    items: { title: M; body: M }[];
  };
  shift: {
    title: M;
    before: M[];
    after: M[];
  };
  comparison: {
    rows: {
      label: M;
      competitor: M;
      competitorSupport: AlternativeSupport;
      hyperlocalise: M;
      /** Defaults to "yes". Set it when Hyperlocalise doesn't cover the row. */
      hyperlocaliseSupport?: AlternativeSupport;
    }[];
  };
  migration: {
    title: M;
    body: M;
    steps: { title: M; body: M; duration: M; visual: UseCaseMockVisual }[];
  };
  keep: {
    title: M;
    items: M[];
  };
  gains: {
    title: M;
    items: { title: M; body: M; icon: AlternativeGainIcon }[];
  };
  pricing: {
    competitor: M;
    competitorMeters: M[];
    hyperlocalise: M;
    /** What the shared worked example costs on the other product, from its own public pages. */
    example: M;
  };
  timeline: {
    title: M;
    body: M;
    events: { time: M; title: M; body: M }[];
  };
  /** Two or three sentences: who the other product suits, and when Hyperlocalise fits better. */
  shortAnswer: M;
  stayIf: M[];
  faqs: { question: M; answer: M }[];
  cta: {
    headline: M;
    body: M;
  };
  cardSummary: M;
  metadata: {
    title: M;
    description: M;
  };
};
