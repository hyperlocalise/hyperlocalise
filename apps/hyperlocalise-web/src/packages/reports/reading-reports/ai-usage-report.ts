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
import type { AiUsageDimension } from "@/packages/reports/measuring-work/ai-usage-origins";
import type { ReportPeriod } from "@/packages/reports/measuring-work/report-period";

/** What AI usage shows: calls, tokens and credit, in groups and over time. */
export type AiUsageReport = {
  period: ReportPeriod;
  groupBy: AiUsageDimension;
  thenBy: AiUsageDimension | null;
  totals: AiUsageTotals;
  previous: AiUsageTotals;
  rows: (AiUsageGroup & { children: AiUsageGroup[] })[];
  totalGroups: number;
  page: number;
  pageSize: number;
  series: {
    groups: { key: string | null; label: string | null; other: boolean }[];
    points: {
      start: string;
      calls: number[];
      tokens: number[];
      characters: number[];
      chargeUsd: number[];
    }[];
  };
  automationName: string | null;
  /** The member, and the Iris thread, the usage is narrowed to, by name. */
  memberName: string | null;
  threadTitle: string | null;
};

export type AiUsageGroup = AiUsageTotals & {
  key: string | null;
  label: string | null;
  other?: boolean;
};

export type AiUsageTotals = {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cacheAndReasoningTokens: number;
  /** Source characters translated by Lara, once per target language. */
  characters: number;
  images: number;
  videos: number;
  chargeUsd: string;
  unrecordedCharges: number;
  ownKeyCalls: number;
};
