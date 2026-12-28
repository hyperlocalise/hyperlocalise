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
/** What a person may see and do in Reports, and the dates Reports can cover. */
export type ReportSettings = {
  rateCardNames: string[];
  /** Whether the person sees money: admins and localization managers do. */
  financial: boolean;
  canManage: boolean;
  canLogTime: boolean;
  projects: ReportProject[];
  /** When Reports began recording, and the UTC day it was; null when it has recorded nothing yet. */
  startedAt: string | null;
  startedDay: string | null;
  /** The UTC day it is, as `YYYY-MM-DD`. */
  today: string;
  /** How far behind the figures are. */
  summary: { pendingDays: number };
};

export type ReportProject = {
  id: string;
  name: string;
  sourceLocale: string | null;
  targetLocales: string[];
};

export type ReportTask = {
  id: string;
  title: string;
  projectId: string | null;
  status: string;
  createdAt: string;
};
