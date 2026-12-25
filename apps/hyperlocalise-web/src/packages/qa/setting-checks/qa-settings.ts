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
import type { QaCheckPolicy } from "./qa-policy";
import type { QaScoringPolicy } from "./qa-scoring";

export type QaCadence = "off" | "daily";

export type ProjectQaSettings = {
  cadence: QaCadence;
  checks: QaCheckPolicy;
  scoring: QaScoringPolicy;
  lastRunAt: string | null;
  canRun: boolean;
  canManageSchedule: boolean;
  /** The project's target locales: the languages a check can set its own level for. */
  targetLocales?: string[];
};

export type ProjectQaSettingsUpdate = {
  cadence?: QaCadence;
  checks?: QaCheckPolicy;
  scoring?: QaScoringPolicy;
};
