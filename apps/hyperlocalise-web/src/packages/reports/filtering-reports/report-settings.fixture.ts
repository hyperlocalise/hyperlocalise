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
import { resolvePeriod } from "@/packages/reports/measuring-work/report-period";

import type { ReportSettings, ReportTask } from "./report-settings";

export const reportsToday = "2026-10-21";

export const reportsPeriod = resolvePeriod({ today: reportsToday, startedDay: "2026-03-03" });

function defaultReportsSettings(): ReportSettings {
  return {
    projects: [
      { id: "project_web", name: "Web app", sourceLocale: "en", targetLocales: ["de-DE", "ja-JP"] },
      { id: "project_help", name: "Help centre", sourceLocale: "en", targetLocales: ["fr-FR"] },
    ],
    startedAt: "2026-03-03T09:00:00.000Z",
    startedDay: "2026-03-03",
    today: reportsToday,
    canLogTime: true,
    summary: { pendingDays: 0 },
    rateCardNames: ["Standard 2026", "Agency B"],
    financial: true,
    canManage: true,
  };
}

export function createReportsSettings(overrides: Partial<ReportSettings> = {}): ReportSettings {
  // Settings differ by role; a test sets the fields of the role it needs.
  return { ...defaultReportsSettings(), ...overrides } as ReportSettings;
}

/** The workspace's members, as the Person filter lists them. */
export const reportsMembers = [
  {
    userId: "0f4c1b7a-6c1e-4a52-8d3a-7b9e5f2c4d01",
    displayName: "Mina Park",
    avatarUrl: null,
    status: "active",
  },
  {
    userId: "5b0d8a3e-2f64-4f0b-9a43-1c7e2d9f6b02",
    displayName: "Tom Weber",
    avatarUrl: null,
    status: "active",
  },
];

export const reportsTasks: ReportTask[] = [
  {
    id: "job_release",
    title: "Release 4.2 strings",
    projectId: "project_web",
    status: "running",
    createdAt: "2026-10-14T09:00:00.000Z",
  },
  {
    id: "job_billing",
    title: "Help centre: billing articles",
    projectId: "project_help",
    status: "queued",
    createdAt: "2026-10-09T09:00:00.000Z",
  },
];
