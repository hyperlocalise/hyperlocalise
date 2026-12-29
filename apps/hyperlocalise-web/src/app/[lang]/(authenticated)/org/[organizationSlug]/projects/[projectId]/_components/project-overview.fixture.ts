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
import { projectFilesSample } from "@/packages/files/browsing-files/project-files-samples.fixture";
import { toProgressPercent } from "@/lib/projects/locale-progress/project-locale-progress";
import type { ApiJob } from "../../../jobs/_components/job-row";
import type { ProjectListRow } from "@/packages/projects/tracking-projects/project-list";
import type { ProjectLocaleProgressRow } from "@/api/routes/project/project.schema";
import type { ProjectSourceChanges } from "@/lib/go-svc/go-svc-project-api";

export const projectOverviewFixture: ProjectListRow = {
  id: "project_website",
  name: "Website localization",
  key: "website",
  identifier: "WEB",
  description: "Marketing site and product copy",
  descriptionValue: "Marketing site and product copy",
  translationContext: "Friendly, concise marketing tone",
  translationContextValue: "Friendly, concise marketing tone",
  created: "Jan 12, 2026, 9:30 AM",
  updated: "Mar 18, 2026, 2:15 PM",
  source: "native",
  externalProviderKind: null,
  externalProjectId: null,
  sourceLocale: "en-US",
  targetLocales: ["fr-FR", "de-DE", "es-ES"],
  externalProjectUrl: null,
  isActive: true,
  logoUrl: null,
  lastActivityAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
  lastSyncedAt: "Mar 18, 2026, 1:00 PM",
  lastSyncErrorAt: null,
  lastSyncErrorMessage: null,
  openJobCount: 2,
};

export const projectOverviewTmsFixture: ProjectListRow = {
  ...projectOverviewFixture,
  source: "external_tms",
  externalProviderKind: "crowdin",
  externalProjectId: "42",
  externalProjectUrl: "https://crowdin.com/project/website",
  lastSyncedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
};

export const projectOverviewCaughtUpFixture: ProjectListRow = {
  ...projectOverviewFixture,
  openJobCount: 0,
};

export const projectOverviewMissingGuidanceFixture: ProjectListRow = {
  ...projectOverviewFixture,
  translationContext: "No translation context",
  translationContextValue: "",
  openJobCount: 0,
};

export const projectOverviewLocaleProgressFixture: ProjectLocaleProgressRow[] = [
  {
    locale: "fr-FR",
    translationProgress: 68,
    approvalProgress: 24,
    words: { total: 120, translated: 82, approved: 29 },
    phrases: { total: 40, translated: 27, approved: 10 },
    lastActivityAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
  },
  {
    locale: "de-DE",
    translationProgress: 12,
    approvalProgress: 0,
    words: { total: 120, translated: 14, approved: 0 },
    phrases: { total: 40, translated: 5, approved: 0 },
    lastActivityAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
  },
  {
    locale: "es-ES",
    translationProgress: 0,
    approvalProgress: 0,
    words: { total: 120, translated: 0, approved: 0 },
    phrases: { total: 40, translated: 0, approved: 0 },
    lastActivityAt: null,
  },
];

/** The files of the French row above: together they have its strings. */
export const projectOverviewFrenchFilesFixture = projectFilesSample([
  ["marketing/home.json", 8, 8, 8],
  ["marketing/pricing.json", 12, 7, 2],
  ["marketing/partners.docx", 12, 12, 0],
  ["app/mobile/en.xcstrings", 8, 0, 0],
]).fileProgress;

export const projectOverviewJobsFixture: ApiJob[] = [
  {
    id: "job_failed_home",
    projectId: "project_website",
    createdByUserId: "user_1",
    kind: "translation",
    type: "file",
    status: "failed",
    createdAt: new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
    completedAt: null,
    workflowRunId: null,
    lastError: "Translation provider timeout",
    inputPayload: { sourceFileId: "marketing/home.json", metadata: { title: "Home page" } },
    outcomeKind: null,
    outcomePayload: null,
    reviewCriteria: null,
    reviewTargetLocale: null,
    syncConnectorKind: null,
    syncDirection: null,
    assetType: null,
    assetOperation: null,
    externalProviderKind: null,
    externalTaskId: null,
    externalStatus: null,
    externalTitle: null,
    externalDueDate: null,
    externalTargetLocales: ["de-DE", "es-ES"],
    externalAssignedUsers: ["Mina"],
    externalSyncState: null,
  },
  {
    id: "job_translate_pricing",
    projectId: "project_website",
    createdByUserId: "user_1",
    kind: "translation",
    type: "file",
    status: "running",
    createdAt: new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 20 * 60 * 1000).toISOString(),
    completedAt: null,
    workflowRunId: null,
    lastError: null,
    inputPayload: {
      sourceFileId: "marketing/pricing.json",
      metadata: { title: "Pricing page update" },
    },
    outcomeKind: null,
    outcomePayload: null,
    reviewCriteria: null,
    reviewTargetLocale: null,
    syncConnectorKind: null,
    syncDirection: null,
    assetType: null,
    assetOperation: null,
    externalProviderKind: null,
    externalTaskId: null,
    externalStatus: null,
    externalTitle: null,
    externalDueDate: null,
    externalTargetLocales: ["ja-JP"],
    externalAssignedUsers: null,
    externalSyncState: null,
  },
  {
    id: "job_review_strings",
    projectId: "project_website",
    createdByUserId: "user_1",
    kind: "review",
    type: null,
    status: "waiting_for_review",
    createdAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString(),
    completedAt: null,
    workflowRunId: null,
    lastError: null,
    inputPayload: { metadata: { title: "Checkout flow strings" } },
    outcomeKind: null,
    outcomePayload: null,
    reviewCriteria: "Terminology consistency",
    reviewTargetLocale: "fr-FR",
    syncConnectorKind: null,
    syncDirection: null,
    assetType: null,
    assetOperation: null,
    externalProviderKind: null,
    externalTaskId: null,
    externalStatus: null,
    externalTitle: null,
    externalDueDate: null,
    externalTargetLocales: null,
    externalAssignedUsers: ["Otto"],
    externalSyncState: null,
  },
];

export const projectOverviewBranchesFixture = [
  { name: "main", title: null },
  { name: "release/holiday", title: "Holiday release" },
];

export const projectOverviewSetupFixture: ProjectListRow = {
  ...projectOverviewFixture,
  targetLocales: [],
  openJobCount: 0,
};

export const projectOverviewApprovedLocaleProgressFixture: ProjectLocaleProgressRow[] =
  projectOverviewLocaleProgressFixture.map((row) => ({
    ...row,
    translationProgress: 100,
    approvalProgress: 100,
    words: { total: row.words.total, translated: row.words.total, approved: row.words.total },
    phrases: {
      total: row.phrases.total,
      translated: row.phrases.total,
      approved: row.phrases.total,
    },
  }));

const MANY_LOCALES = [
  "ar-SA",
  "bg-BG",
  "cs-CZ",
  "da-DK",
  "de-DE",
  "el-GR",
  "es-ES",
  "es-MX",
  "et-EE",
  "fi-FI",
  "fr-CA",
  "fr-FR",
  "he-IL",
  "hi-IN",
  "hr-HR",
  "hu-HU",
  "id-ID",
  "it-IT",
  "ja-JP",
  "ko-KR",
  "lt-LT",
  "lv-LV",
  "nb-NO",
  "nl-NL",
  "pl-PL",
  "pt-BR",
  "pt-PT",
  "ro-RO",
  "ru-RU",
  "sk-SK",
  "sv-SE",
  "tr-TR",
];

export const projectOverviewManyLocaleProgressFixture: ProjectLocaleProgressRow[] =
  MANY_LOCALES.map((locale, index) => {
    const translated = (index * 37) % 121;
    const approved = Math.min(translated, (index * 23) % 121);
    return {
      locale,
      translationProgress: toProgressPercent(translated, 120),
      approvalProgress: toProgressPercent(approved, 120),
      words: { total: 120, translated, approved },
      phrases: {
        total: 40,
        translated: Math.round(translated / 3),
        approved: Math.round(approved / 3),
      },
      lastActivityAt: null,
    };
  });

export const projectOverviewAgentJobsFixture: ApiJob[] = [
  {
    ...projectOverviewJobsFixture[0]!,
    id: "job_agent_homepage",
    status: "running",
    assigneeType: "agent",
    lastError: null,
    sourceFilename: "homepage.json",
    externalTargetLocales: ["de-DE", "es-ES"],
    updatedAt: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
  },
];

export const projectOverviewSourceChangesFixture: ProjectSourceChanges = {
  firstImport: false,
  strings: 5,
  newStrings: 2,
  changedStrings: 3,
  words: 24,
  files: [
    {
      sourcePath: "locales/en/cart.json",
      newStrings: 1,
      changedStrings: 1,
      words: 9,
      versionIds: ["7f0f3c54-6f53-4c0e-9a53-0a4a3a3c1a01"],
      untranslatedLocales: ["de-DE"],
    },
    {
      sourcePath: "locales/en/checkout.json",
      newStrings: 1,
      changedStrings: 2,
      words: 15,
      versionIds: ["7f0f3c54-6f53-4c0e-9a53-0a4a3a3c1a02"],
      untranslatedLocales: ["de-DE", "es-ES"],
    },
  ],
  locales: [
    { locale: "fr-FR", untranslatedStrings: 0, untranslatedWords: 0, outdatedStrings: 3 },
    { locale: "de-DE", untranslatedStrings: 5, untranslatedWords: 24, outdatedStrings: 0 },
    { locale: "es-ES", untranslatedStrings: 2, untranslatedWords: 11, outdatedStrings: 1 },
  ],
};
