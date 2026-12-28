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
import type { ProjectFileRecord } from "@/api/routes/project/project.schema";

import type { BranchFilterOption } from "@/packages/projects/managing-branches/branch-filter";

const projectFilesStoryNow = Date.UTC(2026, 5, 6, 12, 0, 0);

function iso(offsetMs: number) {
  return new Date(projectFilesStoryNow + offsetMs).toISOString();
}

export function createProjectFileRecord(
  overrides: Partial<ProjectFileRecord> = {},
): ProjectFileRecord {
  return {
    origin: "repository",
    sourcePath: "marketing/home.json",
    sourceHash: "sha256:home-source",
    commitSha: "8f52a31",
    workflowRunId: "workflow_001",
    uploadedAt: iso(-3_600_000),
    storedFileId: "file_home_json",
    metadata: {},
    filename: "home.json",
    byteSize: 4_096,
    provider: null,
    latestJob: {
      id: "job_translate_homepage",
      status: "running",
      createdAt: iso(-2_400_000),
      type: "file",
    },
    ...overrides,
  };
}

export const providerProjectFilesFixture: ProjectFileRecord[] = [
  createProjectFileRecord({
    origin: "provider",
    sourcePath: "crowdin/home.json",
    sourceHash: null,
    commitSha: null,
    workflowRunId: null,
    storedFileId: null,
    filename: "home.json",
    byteSize: null,
    latestJob: null,
    provider: {
      kind: "crowdin",
      resourceType: "file",
      externalProjectId: "project_website",
      externalResourceId: "file_home_json",
      externalUrl: "https://crowdin.example/project/files/home.json",
      syncState: "synced",
      sourceLocale: "en",
      targetLocales: ["fr-FR", "de-DE"],
      localeReadiness: {},
      revision: "18",
      format: "json",
      lastSyncedAt: iso(-600_000),
    },
  }),
  createProjectFileRecord({
    origin: "provider",
    sourcePath: "crowdin/pricing.json",
    sourceHash: null,
    commitSha: null,
    workflowRunId: null,
    storedFileId: null,
    filename: "pricing.json",
    byteSize: null,
    latestJob: null,
    provider: {
      kind: "crowdin",
      resourceType: "file",
      externalProjectId: "project_website",
      externalResourceId: "file_pricing_json",
      externalUrl: "https://crowdin.example/project/files/pricing.json",
      syncState: "synced",
      sourceLocale: "en",
      targetLocales: ["fr-FR", "de-DE"],
      localeReadiness: {},
      revision: "7",
      format: "json",
      lastSyncedAt: iso(-600_000),
    },
  }),
];

export const nativeProjectBranchesFixture: BranchFilterOption[] = [
  { name: "main", title: null },
  { name: "feature-checkout", title: "Feature checkout" },
];
