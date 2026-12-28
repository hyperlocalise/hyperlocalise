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
import { jobCostHandler } from "@/components/model-picker/job-cost.fixture";
import { http, HttpResponse } from "msw";

import { createProjectFileRecord } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files.fixture";
import {
  initialPreferences,
  managedMachineTranslationEngines,
} from "@/lib/providers/shared/model-preferences";

export const createJobDialogOrganizationSlug = "acme";
export const createJobDialogNativeProjectId = "project_website";
export const createJobDialogCrowdinProjectId = "ext:crowdin:902807";

export const createJobDialogNativeFiles = [
  createProjectFileRecord(),
  createProjectFileRecord({
    sourcePath: "marketing/pricing.json",
    storedFileId: "file_pricing_json",
    filename: "pricing.json",
  }),
  createProjectFileRecord({
    sourcePath: "marketing/campaigns/spring.json",
    storedFileId: "file_spring_json",
    filename: "spring.json",
  }),
  createProjectFileRecord({
    sourcePath: "legal/terms.json",
    storedFileId: "file_terms_json",
    filename: "terms.json",
  }),
];

export const createJobDialogNativeMembers = [
  {
    userId: "id_mina",
    workosUserId: "user_mina",
    displayName: "Mina Chen",
    email: "mina@example.com",
    status: "active",
  },
  {
    userId: "id_otto",
    workosUserId: "user_otto",
    displayName: "Otto Berg",
    email: "otto@example.com",
    status: "active",
  },
];

export const createJobDialogProviderFiles = [
  {
    sourcePath: "locales/home.json",
    filename: "home.json",
    provider: { externalResourceId: "crowdin_file_home", resourceType: "file" },
  },
  {
    sourcePath: "locales/pricing.json",
    filename: "pricing.json",
    provider: { externalResourceId: "crowdin_file_pricing", resourceType: "file" },
  },
  {
    sourcePath: "locales/emails/welcome.json",
    filename: "welcome.json",
    provider: { externalResourceId: "crowdin_file_welcome", resourceType: "file" },
  },
  {
    sourcePath: "legal/terms.json",
    filename: "terms.json",
    provider: { externalResourceId: "crowdin_file_terms", resourceType: "file" },
  },
];

export const createJobDialogProviderMembers = [
  {
    externalUserId: "crowdin_mina",
    username: "mina",
    displayName: "Mina Chen",
    role: "translator",
  },
  {
    externalUserId: "crowdin_otto",
    username: "otto",
    displayName: "Otto Berg",
    role: "proofreader",
  },
];

const fileStrings: [sourcePath: string, total: number][] = [
  ["marketing/home.json", 640],
  ["marketing/pricing.json", 415],
  ["marketing/campaigns/spring.json", 96],
  ["legal/terms.json", 2140],
];

export const createJobDialogMswHandlers = [
  jobCostHandler(),
  http.get("*/v1/orgs/:organizationSlug/projects/:projectId/file-progress", () =>
    HttpResponse.json({
      files: fileStrings.map(([sourcePath, total]) => ({
        sourcePath,
        translationProgress: 0,
        approvalProgress: 0,
        phrases: { total, translated: 0, approved: 0 },
      })),
    }),
  ),
  http.get("*/v1/orgs/:organizationSlug/teams", () => HttpResponse.json({ teams: [] })),
  http.get("*/v1/orgs/:organizationSlug/job-templates", () =>
    HttpResponse.json({ jobTemplates: [] }),
  ),
  http.get("/api/orgs/:organizationSlug/provider-credential/models", () =>
    HttpResponse.json({
      models: {
        canManage: false,
        connections: [],
        engineConnections: [],
        preferences: initialPreferences(),
        machineTranslationEngines: managedMachineTranslationEngines,
      },
    }),
  ),
  http.get("*/v1/orgs/:organizationSlug/projects/:projectId/files", ({ params }) =>
    HttpResponse.json({
      files:
        params.projectId === createJobDialogCrowdinProjectId
          ? createJobDialogProviderFiles
          : createJobDialogNativeFiles,
    }),
  ),
  http.get("*/v1/orgs/:organizationSlug/members", () =>
    HttpResponse.json({ members: createJobDialogNativeMembers }),
  ),
  http.post("/api/orgs/:organizationSlug/projects/:projectId/jobs", () =>
    HttpResponse.json({ job: { id: "job_native_1" } }, { status: 201 }),
  ),
  http.get("*/v1/orgs/:organizationSlug/projects/:projectId/members", () =>
    HttpResponse.json({ members: createJobDialogProviderMembers }),
  ),
  http.post("*/v1/orgs/:organizationSlug/projects/:projectId/jobs", () =>
    HttpResponse.json(
      { jobs: [{ id: "job_crowdin_fr" }, { id: "job_crowdin_de" }] },
      { status: 201 },
    ),
  ),
];
