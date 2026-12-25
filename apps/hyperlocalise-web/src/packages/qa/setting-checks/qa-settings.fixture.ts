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
import { DEFAULT_QA_POLICY } from "./qa-policy";

export function createQaProjectSettings(
  overrides: Partial<{
    cadence: "off" | "daily";
    checks: typeof DEFAULT_QA_POLICY;
    lastRunAt: string | null;
    canRun: boolean;
    canManageSchedule: boolean;
    targetLocales: string[];
  }> = {},
) {
  return {
    cadence: "daily" as const,
    checks: structuredClone(DEFAULT_QA_POLICY),
    lastRunAt: "2026-10-01T08:04:00.000Z",
    canRun: true,
    canManageSchedule: true,
    targetLocales: ["de-DE", "fr-FR", "ja-JP"],
    ...overrides,
  };
}

export const qaProjectSettings = createQaProjectSettings();
