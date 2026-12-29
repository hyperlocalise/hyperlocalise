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
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { testClient } from "hono/testing";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { and, eq } from "drizzle-orm";

import { app } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { serverAnalytics } from "@/lib/analytics/server";
import { db, schema } from "@/lib/database/client";
import { createMemoryFileStorageAdapter } from "@/lib/file-storage/memory";
import { ensureRepositorySourceFile } from "@/lib/file-storage/records";
import { ensureImageVariantsForSourceFile } from "@/lib/projects/files/image-variant-service";
import { upsertProjectTranslationKeysFromEntries } from "@/lib/projects/translations/project-translation-service";
import { err, ok } from "@/lib/primitives/result/results";
import { TmsProviderLiveError } from "@/lib/providers/jobs/tms-provider-live";
import { DEFAULT_WORKSPACE_TEAM_NAME } from "@/lib/teams/default-workspace-team";

import { createProjectTestFixture } from "./project.fixture";
import { createTeamTestFixture } from "@/lib/teams/team.fixture";
import type { TeamResponse } from "@/lib/teams/team.schema";
import type {
  ProjectFileContentEditorConcordanceResponse,
  ProjectFileContentEditorCommentResponse,
  ProjectFileContentEditorQueueResponse,
  ProjectFileContentEditorRecommendationResponse,
  ProjectFileContentEditorSegmentCommentsResponse,
  ProjectFileContentEditorSegmentTargetResponse,
  ProjectFileContentEditorTranslationResponse,
} from "./project.schema";

const {
  enqueueActivityLogEventMock,
  enqueueActivityLogEventsMock,
  getTmsProviderConnectionMock,
  getTmsProviderLiveCatFileMock,
  getTmsProviderLiveContentEditorAllFilesMock,
  saveTmsProviderLiveCatTranslationMock,
  setTmsProviderLiveCatStringsHiddenMock,
  saveTmsProviderLiveCatCommentMock,
  resolveTmsProviderLiveCatCommentMock,
  loadContentEditorSegmentConcordanceMock,
  loadContentEditorSegmentVisualContextMock,
  generateContentEditorAiRecommendationMock,
  ensureOrganizationProjectRecordMock,
  createStoredFileMock,
  deleteStoredFileMock,
  isReleaseContentEditorAllFilesEnabledMock,
  enqueueStringSegmentApprovedActivityMock,
  enqueueStringSegmentCommentedActivityMock,
  enqueueStringSegmentHiddenActivityMock,
  enqueueStringSegmentLockedActivityMock,
  enqueueStringSegmentStatusChangedActivityMock,
} = vi.hoisted(() => ({
  enqueueActivityLogEventMock: vi.fn().mockResolvedValue({
    ok: true,
    value: { createdAt: new Date(), id: "activity-event-1" },
  }),
  enqueueActivityLogEventsMock: vi.fn().mockResolvedValue([]),
  getTmsProviderConnectionMock: vi.fn(),
  getTmsProviderLiveCatFileMock: vi.fn(),
  getTmsProviderLiveContentEditorAllFilesMock: vi.fn(),
  saveTmsProviderLiveCatTranslationMock: vi.fn(),
  setTmsProviderLiveCatStringsHiddenMock: vi.fn(),
  saveTmsProviderLiveCatCommentMock: vi.fn(),
  resolveTmsProviderLiveCatCommentMock: vi.fn(),
  loadContentEditorSegmentConcordanceMock: vi.fn(),
  loadContentEditorSegmentVisualContextMock: vi.fn(),
  generateContentEditorAiRecommendationMock: vi.fn(),
  ensureOrganizationProjectRecordMock: vi.fn(),
  createStoredFileMock: vi.fn(),
  deleteStoredFileMock: vi.fn(),
  isReleaseContentEditorAllFilesEnabledMock: vi.fn(async () => false),
  enqueueStringSegmentApprovedActivityMock: vi.fn(),
  enqueueStringSegmentCommentedActivityMock: vi.fn(),
  enqueueStringSegmentHiddenActivityMock: vi.fn(),
  enqueueStringSegmentLockedActivityMock: vi.fn(),
  enqueueStringSegmentStatusChangedActivityMock: vi.fn(),
}));

vi.mock("@/lib/activity-log/activity-log-writer", () => ({
  enqueueActivityLogEvent: enqueueActivityLogEventMock,
  enqueueActivityLogEvents: enqueueActivityLogEventsMock,
}));

vi.mock("@/lib/activity-log/file-segment-events", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/activity-log/file-segment-events")>();
  return {
    ...actual,
    enqueueStringSegmentApprovedActivity: enqueueStringSegmentApprovedActivityMock,
    enqueueStringSegmentCommentedActivity: enqueueStringSegmentCommentedActivityMock,
    enqueueStringSegmentHiddenActivity: enqueueStringSegmentHiddenActivityMock,
    enqueueStringSegmentLockedActivity: enqueueStringSegmentLockedActivityMock,
    enqueueStringSegmentStatusChangedActivity: enqueueStringSegmentStatusChangedActivityMock,
  };
});

vi.mock("@/lib/flags/release-flags", () => ({
  isReleaseContentEditorAllFilesEnabled: isReleaseContentEditorAllFilesEnabledMock,
  RELEASE_CAT_ALL_FILES_FLAG: "release-content-editor-all-files",
}));

vi.mock("@/lib/translation/content-editor-core", () => ({
  loadContentEditorSegmentConcordance: (...args: unknown[]) =>
    loadContentEditorSegmentConcordanceMock(...args),
  loadContentEditorSegmentVisualContext: (...args: unknown[]) =>
    loadContentEditorSegmentVisualContextMock(...args),
  generateContentEditorAiRecommendation: (...args: unknown[]) =>
    generateContentEditorAiRecommendationMock(...args),
}));

vi.mock("@/lib/projects/organization/organization-project-service", () => ({
  ensureOrganizationProjectRecord: (...args: unknown[]) =>
    ensureOrganizationProjectRecordMock(...args),
}));

vi.mock("@/lib/file-storage/records", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/file-storage/records")>();
  return {
    ...actual,
    createStoredFile: (...args: unknown[]) => createStoredFileMock(...args),
    deleteStoredFile: (...args: unknown[]) => deleteStoredFileMock(...args),
  };
});

vi.mock("@/lib/providers/jobs/tms-provider-live", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/providers/jobs/tms-provider-live")>();
  return {
    ...actual,
    getTmsProviderConnection: (...args: unknown[]) => getTmsProviderConnectionMock(...args),
  };
});

vi.mock("@/lib/providers/jobs/tms-provider-live-strings", () => ({
  getTmsProviderLiveCatFile: (...args: unknown[]) => getTmsProviderLiveCatFileMock(...args),
  getTmsProviderLiveContentEditorAllFiles: (...args: unknown[]) =>
    getTmsProviderLiveContentEditorAllFilesMock(...args),
  getTmsProviderLiveCatSegmentTarget: vi.fn(),
  getTmsProviderLiveCatSegmentComments: vi.fn(),
  saveTmsProviderLiveCatTranslation: (...args: unknown[]) =>
    saveTmsProviderLiveCatTranslationMock(...args),
  setTmsProviderLiveCatStringsHidden: (...args: unknown[]) =>
    setTmsProviderLiveCatStringsHiddenMock(...args),
  saveTmsProviderLiveCatComment: (...args: unknown[]) => saveTmsProviderLiveCatCommentMock(...args),
  resolveTmsProviderLiveCatComment: (...args: unknown[]) =>
    resolveTmsProviderLiveCatCommentMock(...args),
}));

const { resolveApiAuthContextFromSessionMock } = vi.hoisted(() => ({
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});

const client = testClient<AppType>(app);
const projectFixture = createProjectTestFixture();
const teamFixture = createTeamTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.clearAllMocks();
  isReleaseContentEditorAllFilesEnabledMock.mockResolvedValue(false);
  await projectFixture.cleanup();
});

describe("project file CAT routes", () => {
  it("rejects All Files CAT when the release flag is off", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "crowdin",
      displayName: "Crowdin",
      validationStatus: "valid",
      validationMessage: null,
    });
    isReleaseContentEditorAllFilesEnabledMock.mockResolvedValue(false);

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        query: {
          sourcePath: "*",
          targetLocale: "fr",
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: "feature_unavailable" });
    expect(getTmsProviderLiveContentEditorAllFilesMock).not.toHaveBeenCalled();
  });

  it("loads Crowdin All Files CAT when the release flag is on", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "crowdin",
      displayName: "Crowdin",
      validationStatus: "valid",
      validationMessage: null,
    });
    isReleaseContentEditorAllFilesEnabledMock.mockResolvedValue(true);
    getTmsProviderLiveContentEditorAllFilesMock.mockResolvedValue(
      ok({
        sourcePath: "*",
        filename: "All Files",
        provider: {
          kind: "crowdin",
          resourceType: "file",
          externalProjectId: "42",
          externalResourceId: "101",
          externalUrl: null,
          syncState: "synced",
          sourceLocale: "en",
          targetLocales: ["fr"],
          localeReadiness: {},
          revision: "1",
          format: "json",
          lastSyncedAt: null,
        },
        targetLocale: "fr",
        canEditTranslations: true,
        truncated: false,
        pagination: {
          offset: 0,
          limit: 50,
          returnedCount: 1,
          totalCount: 1,
          hasMore: false,
        },
        segments: [
          {
            externalStringId: "1001",
            key: "hello",
            sourceText: "Hello",
            context: null,
            type: "text",
            sourcePath: "crowdin/home.json",
            externalResourceId: "101",
            resourceType: "file",
          },
        ],
      }),
    );

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        query: {
          sourcePath: "*",
          targetLocale: "fr",
          limit: 50,
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      contentEditorQueue: {
        sourcePath: "*",
        canContributeTeamGlossary: false,
        segments: [{ externalStringId: "1001", sourcePath: "crowdin/home.json" }],
      },
    });
    expect(getTmsProviderLiveContentEditorAllFilesMock).toHaveBeenCalledWith(
      expect.any(String),
      "42",
      "fr",
      expect.objectContaining({
        pagination: expect.objectContaining({ paginated: true, limit: 50 }),
      }),
    );
    expect(isReleaseContentEditorAllFilesEnabledMock).toHaveBeenCalledWith("crowdin");
  });

  it("rejects All Files CAT when decide disables the provider", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "phrase",
      displayName: "Phrase",
      validationStatus: "valid",
      validationMessage: null,
    });
    isReleaseContentEditorAllFilesEnabledMock.mockResolvedValue(false);

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:phrase:42",
        },
        query: {
          sourcePath: "*",
          targetLocale: "fr",
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: "feature_unavailable" });
    expect(isReleaseContentEditorAllFilesEnabledMock).toHaveBeenCalledWith("phrase");
    expect(getTmsProviderLiveContentEditorAllFilesMock).not.toHaveBeenCalled();
  });

  it("rejects All Files CAT at the TMS layer when Flags Explorer overrides the flag on for an unsupported provider", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "phrase",
      displayName: "Phrase",
      validationStatus: "valid",
      validationMessage: null,
    });
    isReleaseContentEditorAllFilesEnabledMock.mockResolvedValue(true);
    getTmsProviderLiveContentEditorAllFilesMock.mockResolvedValue(
      err(
        new TmsProviderLiveError(
          "provider_cat_all_files_unsupported",
          "All Files CAT is not available for this provider yet.",
        ),
      ),
    );

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:phrase:42",
        },
        query: {
          sourcePath: "*",
          targetLocale: "fr",
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(501);
    expect(await response.json()).toMatchObject({
      error: "provider_cat_all_files_unsupported",
    });
    expect(isReleaseContentEditorAllFilesEnabledMock).toHaveBeenCalledWith("phrase");
    expect(getTmsProviderLiveContentEditorAllFilesMock).toHaveBeenCalled();
  });

  it("returns a select-a-file message when Crowdin All Files CROQL is too large", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "crowdin",
      displayName: "Crowdin",
      validationStatus: "valid",
      validationMessage: null,
    });
    isReleaseContentEditorAllFilesEnabledMock.mockResolvedValue(true);
    getTmsProviderLiveContentEditorAllFilesMock.mockResolvedValue(
      err(
        new TmsProviderLiveError(
          "crowdin_cat_all_files_query_too_large",
          "This Crowdin project has too many files to open All Files at once. Select a single file to view strings instead.",
        ),
      ),
    );

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        query: {
          sourcePath: "*",
          targetLocale: "fr",
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: "crowdin_cat_all_files_query_too_large",
      message:
        "This Crowdin project has too many files to open All Files at once. Select a single file to view strings instead.",
    });
  });

  it("returns Crowdin AI recommendations for an encoded provider project", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "crowdin",
      displayName: "Crowdin",
      validationStatus: "valid",
      validationMessage: null,
    });
    ensureOrganizationProjectRecordMock.mockResolvedValue(ok("ext:crowdin:42"));
    generateContentEditorAiRecommendationMock.mockResolvedValue(
      ok({
        aiSuggestion: "Bonjour",
        aiReasoning: "Natural French greeting.",
      }),
    );
    const trackSpy = vi.spyOn(serverAnalytics, "track").mockImplementation(() => {});

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.recommendation.$post(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        json: {
          sourcePath: "crowdin/home.json",
          sourceLocale: "en",
          targetLocale: "fr",
          displayLocale: "de-DE",
          key: "hello",
          sourceText: "Hello",
          targetText: "Bonjour",
          acceptsMachineTranslation: true,
          glossaryTerms: [],
          translationMemoryMatches: [],
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as ProjectFileContentEditorRecommendationResponse;
    expect(body.recommendation).toMatchObject({
      aiSuggestion: "Bonjour",
      aiReasoning: "Natural French greeting.",
    });
    expect(trackSpy).toHaveBeenCalledWith(
      PRODUCT_USAGE_ANALYTICS_EVENTS.contentEditorAiRecommendationRequested,
      { source: "external_tms" },
    );
    trackSpy.mockRestore();
    expect(ensureOrganizationProjectRecordMock).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: "ext:crowdin:42",
      }),
    );
    expect(generateContentEditorAiRecommendationMock).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: "ext:crowdin:42",
        sourcePath: "crowdin/home.json",
        key: "hello",
        sourceText: "Hello",
        displayLocale: "de-DE",
        acceptsMachineTranslation: true,
        actorUserId: expect.any(String),
      }),
      { deferBilling: undefined },
    );
  });

  it("returns Crowdin concordance matches for a CAT segment", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "crowdin",
      displayName: "Crowdin",
      validationStatus: "valid",
      validationMessage: null,
    });
    loadContentEditorSegmentConcordanceMock.mockResolvedValue({
      glossaryTerms: [
        {
          id: "glossary-1",
          source: "workspace",
          target: "espace de travail",
          approved: true,
          forbidden: false,
        },
      ],
      translationMemoryMatches: [
        {
          id: "tm-1",
          sourceText: "Hello",
          targetText: "Bonjour",
          matchPercent: 100,
          contextLabel: "Website TM",
        },
      ],
    });

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.concordance.$post(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        json: {
          sourceLocale: "en",
          targetLocale: "fr",
          sourceText: "Hello workspace",
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as ProjectFileContentEditorConcordanceResponse;
    expect(body.concordance.glossaryTerms).toHaveLength(1);
    expect(body.concordance.translationMemoryMatches).toHaveLength(1);
    expect(loadContentEditorSegmentConcordanceMock).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: "ext:crowdin:42",
        providerKind: "crowdin",
        actorUserId: expect.any(String),
        sourceLocale: "en",
        targetLocale: "fr",
        sourceText: "Hello workspace",
      }),
    );
  });

  it("loads provider visual context for TMS segments", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "crowdin",
      displayName: "Crowdin",
      validationStatus: "valid",
      validationMessage: null,
    });
    loadContentEditorSegmentVisualContextMock.mockResolvedValue({
      screenshots: [
        {
          id: "12",
          name: "Checkout",
          imageUrl: "https://example.com/screen.jpg",
          width: 200,
          height: 400,
          markers: [{ left: 10, top: 10, width: 25, height: 5 }],
        },
      ],
    });

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat["visual-context"].$post(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        json: {
          sourcePath: "home.json",
          externalStringId: "99",
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      visualContext: {
        screenshots: [
          expect.objectContaining({
            id: "12",
            imageUrl: "https://example.com/screen.jpg",
          }),
        ],
      },
    });
    expect(loadContentEditorSegmentVisualContextMock).toHaveBeenCalledWith(
      expect.objectContaining({
        providerKind: "crowdin",
        externalProjectId: "42",
        externalStringId: "99",
        sourcePath: "home.json",
      }),
    );
  });

  it("rejects visual context for native projects", async () => {
    const { identity, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat["visual-context"].$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath: "home.json",
          externalStringId: "segment-1",
        },
      },
      { headers },
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "visual_context_unavailable" });
  });

  it("returns native CAT comment counts on list and comments on segment detail", async () => {
    const { identity, project, organization } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const sourcePath = "locales/en.json";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
    });

    const { imported } = await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [{ key: "greeting", text: "Hello", context: null }],
    });
    expect(imported).toBe(1);

    const [translationKey] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);
    expect(translationKey).toBeDefined();

    const trackSpy = vi.spyOn(serverAnalytics, "track").mockImplementation(() => {});
    const postResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.comments.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          externalStringId: translationKey!.id,
          text: "Please clarify tone.",
        },
      },
      { headers },
    );

    expect(postResponse.status).toBe(200);
    expect(saveTmsProviderLiveCatCommentMock).not.toHaveBeenCalled();
    expect(trackSpy).toHaveBeenCalledWith(
      PRODUCT_USAGE_ANALYTICS_EVENTS.contentEditorCommentCreated,
      {
        source: "native",
        feature: "comment",
      },
    );
    trackSpy.mockRestore();

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: { sourcePath, targetLocale: "fr-FR" },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as ProjectFileContentEditorQueueResponse;
    expect(body.contentEditorQueue.segments[0]).not.toHaveProperty("comments");

    const targetResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.segments[":externalStringId"].target.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
          externalStringId: translationKey!.id,
        },
        query: { sourcePath, targetLocale: "fr-FR" },
      },
      { headers },
    );

    expect(targetResponse.status).toBe(200);
    const targetBody =
      (await targetResponse.json()) as ProjectFileContentEditorSegmentTargetResponse;
    expect(targetBody.target).toBeNull();

    const commentsResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.segments[":externalStringId"].comments.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
          externalStringId: translationKey!.id,
        },
        query: { sourcePath, targetLocale: "fr-FR" },
      },
      { headers },
    );

    expect(commentsResponse.status).toBe(200);
    const commentsBody =
      (await commentsResponse.json()) as ProjectFileContentEditorSegmentCommentsResponse;
    expect(commentsBody.comments).toMatchObject([
      {
        type: "comment",
        text: "Please clarify tone.",
        author: expect.any(String),
      },
    ]);
    expect(commentsBody.comments[0]?.externalCommentId).toBeTruthy();
  });

  it.each(["translator", "developer", "reviewer"] as const)(
    "holds a %s's native save to the editor's approval rule",
    async (role) => {
      const { identity, project, organization } = await projectFixture.createStoredProjectFixture();
      const member = projectFixture.createWorkosIdentityForOrganization(
        identity.organization,
        role,
      );
      const headers = await projectFixture.authHeadersFor(member);
      const userId = globalThis.__testApiAuthContext!.user.localUserId;
      await db
        .insert(schema.teamMemberships)
        .values({ teamId: project.teamId!, userId, role: "member" })
        .onConflictDoNothing();
      const sourcePath = "locales/en.json";
      const sourceFile = await ensureRepositorySourceFile({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath,
      });
      await upsertProjectTranslationKeysFromEntries({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: sourceFile.id,
        entries: [{ key: "greeting", text: "Hello", context: null }],
      });
      const [key] = await db
        .select({ id: schema.projectTranslationKeys.id })
        .from(schema.projectTranslationKeys)
        .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id));
      await db.insert(schema.projectTranslations).values({
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: key!.id,
        targetLocale: "fr-FR",
        text: "Bonjour",
        status: "approved",
        provenance: "manual",
      });
      const save = async (text: string, approve: boolean) => {
        const response = await client.api.orgs[":organizationSlug"].projects[
          ":projectId"
        ].files.detail.cat.translations.$post(
          {
            param: {
              organizationSlug: identity.organization.slug ?? "missing-slug",
              projectId: project.id,
            },
            json: {
              sourcePath,
              targetLocale: "fr-FR",
              externalStringId: key!.id,
              text,
              approve,
            },
          },
          { headers },
        );
        const body = (await response.json()) as { error?: string };
        return [response.status, body.error];
      };
      const stored = async () => {
        const [row] = await db
          .select({
            text: schema.projectTranslations.text,
            status: schema.projectTranslations.status,
          })
          .from(schema.projectTranslations)
          .where(eq(schema.projectTranslations.translationKeyId, key!.id));
        return row;
      };

      if (role === "reviewer") {
        expect(await save("Salut", false)).toEqual([200, undefined]);
        expect(await stored()).toEqual({ text: "Salut", status: "draft" });
        expect(await save("Salut", true)).toEqual([200, undefined]);
        expect(await stored()).toEqual({ text: "Salut", status: "approved" });
        return;
      }
      expect(await save("Salut", true)).toEqual([403, "forbidden"]);
      // A translator also needs an open job on the string.
      expect(await save("Salut", false)).toEqual(
        role === "translator" ? [403, "outside_assigned_task"] : [409, "cat_translation_approved"],
      );
      expect(await stored()).toEqual({ text: "Bonjour", status: "approved" });
    },
  );

  it.each(["translator", "developer"] as const)(
    "holds a %s's image upload for a string to the editor's job rule",
    async (role) => {
      const { identity, project, organization } = await projectFixture.createStoredProjectFixture();
      const member = projectFixture.createWorkosIdentityForOrganization(
        identity.organization,
        role,
      );
      const headers = await projectFixture.authHeadersFor(member);
      const userId = globalThis.__testApiAuthContext!.user.localUserId;
      await db
        .insert(schema.teamMemberships)
        .values({ teamId: project.teamId!, userId, role: "member" })
        .onConflictDoNothing();
      const sourcePath = "locales/en.json";
      const sourceFile = await ensureRepositorySourceFile({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath,
      });
      await upsertProjectTranslationKeysFromEntries({
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: sourceFile.id,
        entries: [{ key: "hero", text: "https://cdn.example/hero.png", context: null }],
      });
      const [key] = await db
        .select({ id: schema.projectTranslationKeys.id })
        .from(schema.projectTranslationKeys)
        .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id));
      const form = new FormData();
      form.set("sourcePath", sourcePath);
      form.set("targetLocale", "fr-FR");
      form.set("externalStringId", key!.id);
      form.set(
        "file",
        new File([Uint8Array.from([137, 80, 78, 71])], "a.png", { type: "image/png" }),
      );
      const response = await app.request(
        `/api/orgs/${encodeURIComponent(identity.organization.slug ?? "missing-slug")}/projects/${encodeURIComponent(project.id)}/files/detail/cat/images/upload`,
        { method: "POST", headers, body: form },
      );
      const { error } = (await response.json()) as { error?: string };
      if (role === "translator") {
        expect([response.status, error]).toEqual([403, "outside_assigned_task"]);
      } else {
        expect(error).not.toBe("outside_assigned_task");
        expect(response.status).not.toBe(403);
      }
    },
  );

  it.each(["developer", "reviewer"] as const)(
    "holds a %s's change of an approved image to the editor's approval rule",
    async (role) => {
      const { identity, project, organization } = await projectFixture.createStoredProjectFixture();
      const member = projectFixture.createWorkosIdentityForOrganization(
        identity.organization,
        role,
      );
      const headers = await projectFixture.authHeadersFor(member);
      const userId = globalThis.__testApiAuthContext!.user.localUserId;
      await db
        .insert(schema.teamMemberships)
        .values({ teamId: project.teamId!, userId, role: "member" })
        .onConflictDoNothing();
      const sourcePath = "assets/hero.png";
      const sourceFile = await ensureRepositorySourceFile({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath,
      });
      await ensureImageVariantsForSourceFile({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath,
        repositorySourceFileId: sourceFile.id,
        targetLocales: ["fr-FR"],
      });
      const ofProject = eq(schema.projectImageVariants.projectId, project.id);
      await db.update(schema.projectImageVariants).set({ status: "approved" }).where(ofProject);
      const images = `/api/orgs/${encodeURIComponent(identity.organization.slug ?? "missing-slug")}/projects/${encodeURIComponent(project.id)}/files/detail/cat/images`;
      const setStatus = async (status: string) => {
        const response = await app.request(`${images}/status`, {
          method: "PATCH",
          headers: { ...headers, "content-type": "application/json" },
          body: JSON.stringify({ sourcePath, targetLocale: "fr-FR", status }),
        });
        return [response.status, ((await response.json()) as { error?: string }).error];
      };
      const stored = async () => {
        const [row] = await db
          .select({ status: schema.projectImageVariants.status })
          .from(schema.projectImageVariants)
          .where(ofProject);
        return row?.status;
      };

      if (role === "reviewer") {
        expect(await setStatus("needs_review")).toEqual([200, undefined]);
        expect(await setStatus("approved")).toEqual([200, undefined]);
        return;
      }
      expect(await setStatus("needs_review")).toEqual([409, "cat_translation_approved"]);
      expect(await setStatus("rejected")).toEqual([403, "forbidden"]);
      const form = new FormData();
      form.set("sourcePath", sourcePath);
      form.set("targetLocale", "fr-FR");
      form.set("force", "true");
      form.set(
        "file",
        new File([Uint8Array.from([137, 80, 78, 71])], "a.png", { type: "image/png" }),
      );
      const upload = await app.request(`${images}/upload`, { method: "POST", headers, body: form });
      expect(upload.status).toBe(400);
      expect(await upload.json()).toMatchObject({ error: "approved_locked" });
      expect(await stored()).toBe("approved");
    },
  );

  it("emits product usage analytics for native CAT draft, approve, and status updates", async () => {
    const { identity, project, organization } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const sourcePath = "locales/en.json";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
    });

    const { imported } = await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [{ key: "greeting", text: "Hello", context: null }],
    });
    expect(imported).toBe(1);

    const [translationKey] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);
    expect(translationKey).toBeDefined();

    const trackSpy = vi.spyOn(serverAnalytics, "track").mockImplementation(() => {});
    const draftResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.translations.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          externalStringId: translationKey!.id,
          text: "Bonjour",
          approve: false,
        },
      },
      { headers },
    );
    expect(draftResponse.status).toBe(200);
    expect(trackSpy).toHaveBeenCalledWith(
      PRODUCT_USAGE_ANALYTICS_EVENTS.contentEditorSegmentDraftSaved,
      {
        source: "native",
        status: "draft",
      },
    );

    const approveResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.translations.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          externalStringId: translationKey!.id,
          text: "Bonjour",
          approve: true,
        },
      },
      { headers },
    );
    expect(approveResponse.status).toBe(200);
    expect(trackSpy).toHaveBeenCalledWith(
      PRODUCT_USAGE_ANALYTICS_EVENTS.contentEditorSegmentApproved,
      {
        source: "native",
        status: "approved",
      },
    );
    expect(enqueueStringSegmentApprovedActivityMock).toHaveBeenCalledTimes(1);
    expect(enqueueStringSegmentApprovedActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: project.id,
        segmentId: translationKey!.id,
        sourcePath,
        targetLocale: "fr-FR",
      }),
    );

    trackSpy.mockRestore();
  });

  it("loads native segment targets with All Files sourcePath=*", async () => {
    isReleaseContentEditorAllFilesEnabledMock.mockResolvedValue(true);
    const { identity, project, organization } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const sourcePath = "locales/en.json";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
    });

    const { imported } = await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [{ key: "greeting", text: "Hello", context: null }],
    });
    expect(imported).toBe(1);

    const [translationKey] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);
    expect(translationKey).toBeDefined();

    await db.insert(schema.projectTranslations).values({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: translationKey!.id,
      targetLocale: "fr-FR",
      text: "Bonjour",
      status: "needs_review",
      provenance: "manual",
    });

    const missingFileResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.segments[":externalStringId"].target.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
          externalStringId: translationKey!.id,
        },
        query: { sourcePath: "missing/file.json", targetLocale: "fr-FR" },
      },
      { headers },
    );
    expect(missingFileResponse.status).toBe(404);

    const allFilesTargetResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.segments[":externalStringId"].target.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
          externalStringId: translationKey!.id,
        },
        query: { sourcePath: "*", targetLocale: "fr-FR" },
      },
      { headers },
    );

    expect(allFilesTargetResponse.status).toBe(200);
    const allFilesTargetBody =
      (await allFilesTargetResponse.json()) as ProjectFileContentEditorSegmentTargetResponse;
    expect(allFilesTargetBody.target).toMatchObject({
      text: "Bonjour",
      isApproved: false,
      status: "needs_review",
    });

    const allFilesCommentsResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.segments[":externalStringId"].comments.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
          externalStringId: translationKey!.id,
        },
        query: { sourcePath: "*", targetLocale: "fr-FR" },
      },
      { headers },
    );

    expect(allFilesCommentsResponse.status).toBe(200);
    expect(await allFilesCommentsResponse.json()).toMatchObject({ comments: [] });
  });

  it("toggles treat-as-image metadata on a native CAT segment", async () => {
    const { identity, project, organization } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const sourcePath = "locales/en.json";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        {
          key: "banner.url",
          text: "https://cdn.example.com/banner.png",
          context: null,
        },
      ],
    });

    const [translationKey] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);
    expect(translationKey).toBeDefined();

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.segments[":externalStringId"]["treat-as-image"].$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
          externalStringId: translationKey!.id,
        },
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          externalStringId: translationKey!.id,
          treatAsImage: true,
        },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      segment: {
        externalStringId: string;
        contentKind: string;
        looksLikeImageUrl: boolean;
      };
    };
    expect(body.segment).toMatchObject({
      externalStringId: translationKey!.id,
      contentKind: "image_url",
      looksLikeImageUrl: true,
    });

    const contentEditorResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: { sourcePath, targetLocale: "fr-FR" },
      },
      { headers },
    );
    expect(contentEditorResponse.status).toBe(200);
    const contentEditorBody =
      (await contentEditorResponse.json()) as ProjectFileContentEditorQueueResponse;
    expect(contentEditorBody.contentEditorQueue.segments[0]).toMatchObject({
      contentKind: "image_url",
      looksLikeImageUrl: true,
    });
  });

  it("toggles treat-as-video metadata on a native CAT segment", async () => {
    const { identity, project, organization } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const sourcePath = "locales/en.json";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        {
          key: "banner.video",
          text: "https://cdn.example.com/banner.mp4",
          context: null,
        },
      ],
    });

    const [translationKey] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);
    expect(translationKey).toBeDefined();

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.segments[":externalStringId"]["treat-as-video"].$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
          externalStringId: translationKey!.id,
        },
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          externalStringId: translationKey!.id,
          treatAsVideo: true,
        },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      segment: {
        externalStringId: string;
        contentKind: string;
        looksLikeVideoUrl: boolean;
      };
    };
    expect(body.segment).toMatchObject({
      externalStringId: translationKey!.id,
      contentKind: "video_url",
      looksLikeVideoUrl: true,
    });

    const contentEditorResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: { sourcePath, targetLocale: "fr-FR" },
      },
      { headers },
    );
    expect(contentEditorResponse.status).toBe(200);
    const contentEditorBody =
      (await contentEditorResponse.json()) as ProjectFileContentEditorQueueResponse;
    expect(contentEditorBody.contentEditorQueue.segments[0]).toMatchObject({
      contentKind: "video_url",
      looksLikeVideoUrl: true,
    });
  });

  it("rejects treat-as-video for provider CAT", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "crowdin",
      displayName: "Crowdin",
      validationStatus: "valid",
      validationMessage: null,
    });

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.segments[":externalStringId"]["treat-as-video"].$post(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
          externalStringId: "string_1",
        },
        json: {
          sourcePath: "crowdin/home.json",
          targetLocale: "fr",
          externalStringId: "string_1",
          treatAsVideo: true,
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "provider_cat_unsupported" });
  });

  it("toggles treat-as-image for external TMS segments and enriches the CAT queue", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "crowdin",
      displayName: "Crowdin",
      validationStatus: "valid",
      validationMessage: null,
    });
    getTmsProviderLiveCatFileMock.mockResolvedValue(
      ok({
        sourcePath: "crowdin/home.json",
        filename: "home.json",
        provider: {
          kind: "crowdin",
          resourceType: "file",
          externalProjectId: "42",
          externalResourceId: "101",
          externalUrl: null,
          syncState: "synced",
          sourceLocale: "en",
          targetLocales: ["fr"],
          localeReadiness: {},
          revision: "1",
          format: "json",
          lastSyncedAt: null,
        },
        targetLocale: "fr",
        canEditTranslations: true,
        truncated: false,
        pagination: {
          offset: 0,
          limit: 50,
          returnedCount: 1,
          totalCount: 1,
          hasMore: false,
        },
        segments: [
          {
            externalStringId: "1001",
            key: "banner.url",
            sourceText: "https://cdn.example.com/banner.png",
            context: null,
            type: null,
          },
        ],
        targetsByExternalStringId: {},
      }),
    );

    const treatResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.segments[":externalStringId"]["treat-as-image"].$post(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
          externalStringId: "1001",
        },
        json: {
          sourcePath: "crowdin/home.json",
          targetLocale: "fr",
          externalStringId: "1001",
          externalResourceId: "101",
          treatAsImage: true,
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(treatResponse.status).toBe(200);
    expect(await treatResponse.json()).toMatchObject({
      segment: {
        externalStringId: "1001",
        contentKind: "image_url",
        looksLikeImageUrl: true,
      },
    });

    const contentEditorResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        query: { sourcePath: "crowdin/home.json", targetLocale: "fr" },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(contentEditorResponse.status).toBe(200);
    const contentEditorBody =
      (await contentEditorResponse.json()) as ProjectFileContentEditorQueueResponse;
    expect(contentEditorBody.contentEditorQueue.segments[0]).toMatchObject({
      externalStringId: "1001",
      contentKind: "image_url",
      sourceAssetUrl: "https://cdn.example.com/banner.png",
      looksLikeImageUrl: true,
    });
  });

  it("uploads a translated image for external TMS and writes back a public media URL", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "crowdin",
      displayName: "Crowdin",
      validationStatus: "valid",
      validationMessage: null,
    });
    ensureOrganizationProjectRecordMock.mockResolvedValue(ok("ext:crowdin:42"));
    createStoredFileMock.mockResolvedValue({
      id: "file_external-upload",
      organizationId: "org",
      projectId: "ext:crowdin:42",
      contentType: "image/png",
      filename: "banner-fr.png",
      metadata: { publicMedia: true },
    });
    saveTmsProviderLiveCatTranslationMock.mockImplementation(
      async (
        _organizationId: string,
        _externalProjectId: string,
        _sourcePath: string,
        input: { text: string },
      ) =>
        ok({
          text: input.text,
          externalTranslationId: "9001",
          isApproved: false,
        }),
    );

    const formData = new FormData();
    formData.set("sourcePath", "crowdin/home.json");
    formData.set("targetLocale", "fr");
    formData.set("externalStringId", "1001");
    formData.set("externalResourceId", "101");
    formData.set(
      "file",
      new File([Uint8Array.from([137, 80, 78, 71])], "banner-fr.png", { type: "image/png" }),
    );

    const response = await app.request(
      `/api/orgs/${encodeURIComponent(translator.organization.slug ?? "missing-slug")}/projects/${encodeURIComponent("ext:crowdin:42")}/files/detail/cat/images/upload`,
      {
        method: "POST",
        headers: await projectFixture.authHeadersFor(translator),
        body: formData,
      },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      translation: { text: string; contentKind: string; targetAssetUrl: string };
    };
    expect(body.translation.contentKind).toBe("image_url");
    expect(body.translation.targetAssetUrl).toMatch(/\/api\/public\/media\/file_external-upload$/);
    expect(body.translation.text).toBe(body.translation.targetAssetUrl);
    expect(createStoredFileMock).toHaveBeenCalled();
    expect(saveTmsProviderLiveCatTranslationMock).toHaveBeenCalledWith(
      expect.any(String),
      "42",
      "crowdin/home.json",
      expect.objectContaining({
        targetLocale: "fr",
        externalStringId: "1001",
        externalResourceId: "101",
        text: body.translation.targetAssetUrl,
      }),
      expect.objectContaining({ actorUserId: expect.any(String) }),
    );
  });

  it("rejects provider image upload without externalResourceId", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "crowdin",
      displayName: "Crowdin",
      validationStatus: "valid",
      validationMessage: null,
    });

    const formData = new FormData();
    formData.set("sourcePath", "crowdin/home.json");
    formData.set("targetLocale", "fr");
    formData.set("externalStringId", "1001");
    formData.set(
      "file",
      new File([Uint8Array.from([137, 80, 78, 71])], "banner-fr.png", { type: "image/png" }),
    );

    const response = await app.request(
      `/api/orgs/${encodeURIComponent(translator.organization.slug ?? "missing-slug")}/projects/${encodeURIComponent("ext:crowdin:42")}/files/detail/cat/images/upload`,
      {
        method: "POST",
        headers: await projectFixture.authHeadersFor(translator),
        body: formData,
      },
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "external_resource_id_required" });
    expect(createStoredFileMock).not.toHaveBeenCalled();
    expect(saveTmsProviderLiveCatTranslationMock).not.toHaveBeenCalled();
  });

  it("deletes stored public media when provider write-back fails after upload", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "crowdin",
      displayName: "Crowdin",
      validationStatus: "valid",
      validationMessage: null,
    });
    ensureOrganizationProjectRecordMock.mockResolvedValue(ok("ext:crowdin:42"));
    createStoredFileMock.mockResolvedValue({
      id: "file_external-upload-fail",
      organizationId: "org",
      projectId: "ext:crowdin:42",
      contentType: "image/png",
      filename: "banner-fr.png",
      metadata: { publicMedia: true },
    });
    deleteStoredFileMock.mockResolvedValue(undefined);
    saveTmsProviderLiveCatTranslationMock.mockResolvedValue(
      err(new TmsProviderLiveError("provider_unauthorized", "Token expired")),
    );

    const formData = new FormData();
    formData.set("sourcePath", "crowdin/home.json");
    formData.set("targetLocale", "fr");
    formData.set("externalStringId", "1001");
    formData.set("externalResourceId", "101");
    formData.set(
      "file",
      new File([Uint8Array.from([137, 80, 78, 71])], "banner-fr.png", { type: "image/png" }),
    );

    const response = await app.request(
      `/api/orgs/${encodeURIComponent(translator.organization.slug ?? "missing-slug")}/projects/${encodeURIComponent("ext:crowdin:42")}/files/detail/cat/images/upload`,
      {
        method: "POST",
        headers: await projectFixture.authHeadersFor(translator),
        body: formData,
      },
    );

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(deleteStoredFileMock).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId: "ext:crowdin:42",
        fileId: "file_external-upload-fail",
      }),
    );
  });

  it("rejects native CAT issue posts via comments API", async () => {
    const { identity, project, organization } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const sourcePath = "locales/en.json";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [{ key: "greeting", text: "Hello", context: null }],
    });

    const keys = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);
    const translationKeyId = keys[0]!.id;

    const postResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.comments.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          externalStringId: translationKeyId,
          text: "Wrong tone.",
          type: "issue",
          issueType: "translation_mistake",
        },
      },
      { headers },
    );

    expect(postResponse.status).toBe(400);
    expect(await postResponse.json()).toMatchObject({
      error: "native_cat_issue_unsupported",
    });

    const linkedIssues = await db
      .select({ id: schema.issueSheetIssues.id })
      .from(schema.issueSheetIssues)
      .where(eq(schema.issueSheetIssues.projectId, project.id));
    expect(linkedIssues).toEqual([]);

    const resolveResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.comments[":commentId"].resolve.$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
          commentId: randomUUID(),
        },
        json: { sourcePath },
      },
      { headers },
    );

    expect(resolveResponse.status).toBe(400);
    expect(await resolveResponse.json()).toMatchObject({
      error: "native_cat_issue_unsupported",
    });
  });

  it("lists and resolves legacy native CAT issue comments", async () => {
    const { identity, project, organization, user } =
      await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const sourcePath = "locales/en.json";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
    });

    await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [{ key: "greeting", text: "Hello", context: null }],
    });

    const keys = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id))
      .limit(1);
    const translationKeyId = keys[0]!.id;

    const [legacyIssue] = await db
      .insert(schema.projectTranslationComments)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId,
        targetLocale: "fr-FR",
        type: "issue",
        status: "unresolved",
        text: "Wrong tone.",
        issueType: "translation_mistake",
        authorUserId: user.id,
      })
      .returning({ id: schema.projectTranslationComments.id });

    const commentsResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.segments[":externalStringId"].comments.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
          externalStringId: translationKeyId,
        },
        query: { sourcePath, targetLocale: "fr-FR" },
      },
      { headers },
    );

    expect(commentsResponse.status).toBe(200);
    const commentsBody =
      (await commentsResponse.json()) as ProjectFileContentEditorSegmentCommentsResponse;
    expect(commentsBody.comments).toMatchObject([
      { externalCommentId: legacyIssue!.id, type: "issue", status: "unresolved" },
    ]);

    const resolveResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.comments[":commentId"].resolve.$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
          commentId: legacyIssue!.id,
        },
        json: { sourcePath },
      },
      { headers },
    );

    expect(resolveResponse.status).toBe(200);
    expect(await resolveResponse.json()).toMatchObject({
      comment: { externalCommentId: legacyIssue!.id, status: "resolved" },
    });
    expect(resolveTmsProviderLiveCatCommentMock).not.toHaveBeenCalled();
  });

  it("returns CAT queue content from the split queue endpoint", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "crowdin",
      displayName: "Crowdin",
      validationStatus: "valid",
      validationMessage: null,
    });
    getTmsProviderLiveCatFileMock.mockResolvedValue(
      ok({
        sourcePath: "crowdin/home.json",
        filename: "home.json",
        provider: {
          kind: "crowdin",
          resourceType: "file",
          externalProjectId: "42",
          externalResourceId: "101",
          externalUrl: null,
          syncState: "synced",
          sourceLocale: "en",
          targetLocales: ["fr"],
          localeReadiness: {},
          revision: "1",
          format: "json",
          lastSyncedAt: null,
        },
        targetLocale: "fr",
        canEditTranslations: true,
        truncated: false,
        pagination: {
          offset: 25,
          limit: 25,
          returnedCount: 1,
          totalCount: 26,
          hasMore: false,
        },
        segments: [
          {
            externalStringId: "1002",
            key: "goodbye",
            sourceText: "Goodbye",
            context: null,
            type: "text",
          },
        ],
      }),
    );

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        query: {
          sourcePath: "crowdin/home.json",
          targetLocale: "fr",
          offset: 25,
          limit: 25,
          queueFilter: "has_issues",
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as ProjectFileContentEditorQueueResponse & {
      contentEditorFile?: unknown;
    };
    expect(body.contentEditorFile).toBeUndefined();
    expect(body.contentEditorQueue).toMatchObject({
      sourcePath: "crowdin/home.json",
      canContributeTeamGlossary: false,
      pagination: {
        offset: 25,
        limit: 25,
        returnedCount: 1,
        totalCount: 26,
        hasMore: false,
      },
      segments: [
        {
          externalStringId: "1002",
        },
      ],
    });
    expect(getTmsProviderLiveCatFileMock).toHaveBeenCalledWith(
      expect.any(String),
      "42",
      "crowdin/home.json",
      "fr",
      expect.objectContaining({
        canEditTranslations: true,
        pagination: expect.objectContaining({
          paginated: true,
          offset: 25,
          limit: 25,
          queueFilter: "has_issues",
        }),
      }),
    );
  });

  it("saves Crowdin CAT translations for users with write-back permission", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "crowdin",
      displayName: "Crowdin",
      validationStatus: "valid",
      validationMessage: null,
    });
    saveTmsProviderLiveCatTranslationMock.mockResolvedValue(
      ok({
        text: "Bonjour",
        externalTranslationId: "9001",
        isApproved: false,
      }),
    );
    const trackSpy = vi.spyOn(serverAnalytics, "track").mockImplementation(() => {});

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.translations.$post(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        json: {
          sourcePath: "crowdin/home.json",
          targetLocale: "fr",
          externalStringId: "1001",
          externalResourceId: "101",
          text: "Bonjour",
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as ProjectFileContentEditorTranslationResponse;
    expect(body.translation).toMatchObject({ text: "Bonjour", externalTranslationId: "9001" });
    expect(saveTmsProviderLiveCatTranslationMock).toHaveBeenCalledWith(
      expect.any(String),
      "42",
      "crowdin/home.json",
      { targetLocale: "fr", externalStringId: "1001", externalResourceId: "101", text: "Bonjour" },
      expect.objectContaining({ actorUserId: expect.any(String) }),
    );
    expect(trackSpy).toHaveBeenCalledWith(
      PRODUCT_USAGE_ANALYTICS_EVENTS.contentEditorSegmentDraftSaved,
      {
        source: "external_tms",
        status: "draft",
      },
    );
    trackSpy.mockRestore();
  });

  it("answers a conflict when the translation changed in the TMS meanwhile", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "crowdin",
      displayName: "Crowdin",
      validationStatus: "valid",
      validationMessage: null,
    });
    saveTmsProviderLiveCatTranslationMock.mockResolvedValue(
      err(new TmsProviderLiveError("stale_base", "This translation changed in Crowdin")),
    );

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.translations.$post(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        json: {
          sourcePath: "crowdin/home.json",
          targetLocale: "fr",
          externalStringId: "1001",
          text: "Salut",
          baseText: "Bonjour",
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "stale_base" });
    expect(saveTmsProviderLiveCatTranslationMock).toHaveBeenCalledWith(
      expect.any(String),
      "42",
      "crowdin/home.json",
      expect.objectContaining({ text: "Salut", baseText: "Bonjour" }),
      expect.anything(),
    );
  });

  it("denies CAT translation saves without write-back permission", async () => {
    const member = projectFixture.createWorkosIdentityWithRole("member");

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.translations.$post(
      {
        param: {
          organizationSlug: member.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        json: {
          sourcePath: "crowdin/home.json",
          targetLocale: "fr",
          externalStringId: "1001",
          text: "Bonjour",
        },
      },
      { headers: await projectFixture.authHeadersFor(member) },
    );

    expect(response.status).toBe(403);
    expect(saveTmsProviderLiveCatTranslationMock).not.toHaveBeenCalled();
  });

  it("posts Crowdin CAT comments for users with write-back permission", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    saveTmsProviderLiveCatCommentMock.mockResolvedValue(
      ok({
        externalCommentId: "5001",
        type: "comment",
        status: null,
        text: "Please clarify tone.",
        createdAt: "2026-06-19T00:00:00.000Z",
        locale: "fr",
        author: "Reviewer",
      }),
    );
    const trackSpy = vi.spyOn(serverAnalytics, "track").mockImplementation(() => {});

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.comments.$post(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        json: {
          sourcePath: "crowdin/home.json",
          targetLocale: "fr",
          externalStringId: "1001",
          externalResourceId: "101",
          text: "Please clarify tone.",
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as ProjectFileContentEditorCommentResponse;
    expect(body.comment).toMatchObject({
      externalCommentId: "5001",
      text: "Please clarify tone.",
    });
    expect(saveTmsProviderLiveCatCommentMock).toHaveBeenCalledWith(
      expect.any(String),
      "42",
      "crowdin/home.json",
      {
        targetLocale: "fr",
        externalStringId: "1001",
        externalResourceId: "101",
        text: "Please clarify tone.",
        type: undefined,
        issueType: undefined,
      },
      expect.objectContaining({ actorUserId: expect.any(String) }),
    );
    expect(trackSpy).toHaveBeenCalledWith(
      PRODUCT_USAGE_ANALYTICS_EVENTS.contentEditorCommentCreated,
      {
        source: "external_tms",
        feature: "comment",
      },
    );
    trackSpy.mockRestore();
  });

  it("posts Crowdin CAT issues with issue type for users with write-back permission", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    saveTmsProviderLiveCatCommentMock.mockResolvedValue(
      ok({
        externalCommentId: "5002",
        type: "issue",
        status: "unresolved",
        text: "Wrong tone.",
        createdAt: "2026-06-19T00:00:00.000Z",
        locale: "fr",
        author: "Reviewer",
      }),
    );
    const trackSpy = vi.spyOn(serverAnalytics, "track").mockImplementation(() => {});

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.comments.$post(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        json: {
          sourcePath: "crowdin/home.json",
          targetLocale: "fr",
          externalStringId: "1001",
          externalResourceId: "101",
          text: "Wrong tone.",
          type: "issue",
          issueType: "translation_mistake",
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(200);
    expect(saveTmsProviderLiveCatCommentMock).toHaveBeenCalledWith(
      expect.any(String),
      "42",
      "crowdin/home.json",
      {
        targetLocale: "fr",
        externalStringId: "1001",
        externalResourceId: "101",
        text: "Wrong tone.",
        type: "issue",
        issueType: "translation_mistake",
      },
      expect.objectContaining({ actorUserId: expect.any(String) }),
    );
    expect(trackSpy).toHaveBeenCalledWith(
      PRODUCT_USAGE_ANALYTICS_EVENTS.contentEditorCommentCreated,
      {
        source: "external_tms",
        feature: "issue",
      },
    );
    trackSpy.mockRestore();
  });

  it("resolves Crowdin CAT issues for users with write-back permission", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    resolveTmsProviderLiveCatCommentMock.mockResolvedValue(
      ok({
        externalCommentId: "5002",
        type: "issue",
        status: "resolved",
        text: "Wrong tone.",
        createdAt: "2026-06-19T00:00:00.000Z",
        locale: "fr",
        author: "Reviewer",
      }),
    );

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.comments[":commentId"].resolve.$patch(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
          commentId: "5002",
        },
        json: {
          sourcePath: "crowdin/home.json",
          externalResourceId: "101",
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(200);
    expect(resolveTmsProviderLiveCatCommentMock).toHaveBeenCalledWith(
      expect.any(String),
      "42",
      "5002",
      expect.objectContaining({ actorUserId: expect.any(String) }),
    );
  });

  it("denies CAT comment posts without write-back permission", async () => {
    const member = projectFixture.createWorkosIdentityWithRole("member");

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.comments.$post(
      {
        param: {
          organizationSlug: member.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        json: {
          sourcePath: "crowdin/home.json",
          targetLocale: "fr",
          externalStringId: "1001",
          text: "Please clarify tone.",
        },
      },
      { headers: await projectFixture.authHeadersFor(member) },
    );

    expect(response.status).toBe(403);
    expect(saveTmsProviderLiveCatCommentMock).not.toHaveBeenCalled();
  });

  it("hides and unhides native CAT source strings in bulk", async () => {
    const { identity, project, organization } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const sourcePath = "locales/en.json";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
    });

    const { imported } = await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        { key: "greeting", text: "Hello", context: null },
        { key: "farewell", text: "Goodbye", context: null },
      ],
    });
    expect(imported).toBe(2);

    const keys = await db
      .select({
        id: schema.projectTranslationKeys.id,
        key: schema.projectTranslationKeys.key,
      })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id));
    const greeting = keys.find((row) => row.key === "greeting");
    const farewell = keys.find((row) => row.key === "farewell");
    expect(greeting).toBeDefined();
    expect(farewell).toBeDefined();

    const hideResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.strings.hidden.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath,
          externalStringIds: [greeting!.id, farewell!.id],
          isHidden: true,
        },
      },
      { headers },
    );

    expect(hideResponse.status).toBe(200);
    expect(await hideResponse.json()).toEqual({ updatedCount: 2, isHidden: true });

    const hiddenQueue = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: { sourcePath, targetLocale: "fr-FR", queueFilter: "hidden" },
      },
      { headers },
    );

    expect(hiddenQueue.status).toBe(200);
    const hiddenBody = (await hiddenQueue.json()) as ProjectFileContentEditorQueueResponse;
    expect(hiddenBody.contentEditorQueue.canContributeTeamGlossary).toBe(true);
    expect(hiddenBody.contentEditorQueue.segments).toHaveLength(2);
    expect(
      hiddenBody.contentEditorQueue.segments.every((segment) => segment.isHidden === true),
    ).toBe(true);

    const unhideResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.strings.hidden.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath,
          externalStringIds: [greeting!.id],
          isHidden: false,
        },
      },
      { headers },
    );

    expect(unhideResponse.status).toBe(200);
    expect(await unhideResponse.json()).toEqual({ updatedCount: 1, isHidden: false });

    const remainingHidden = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: { sourcePath, targetLocale: "fr-FR", queueFilter: "hidden" },
      },
      { headers },
    );
    const remainingBody = (await remainingHidden.json()) as ProjectFileContentEditorQueueResponse;
    expect(
      remainingBody.contentEditorQueue.segments.map((segment) => segment.externalStringId),
    ).toEqual([farewell!.id]);

    const notHiddenQueue = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: { sourcePath, targetLocale: "fr-FR", queueFilter: "not_hidden" },
      },
      { headers },
    );
    const notHiddenBody = (await notHiddenQueue.json()) as ProjectFileContentEditorQueueResponse;
    expect(
      notHiddenBody.contentEditorQueue.segments.map((segment) => segment.externalStringId),
    ).toEqual([greeting!.id]);
    expect(notHiddenBody.contentEditorQueue.segments.every((segment) => !segment.isHidden)).toBe(
      true,
    );
  });

  it("hides Crowdin CAT strings for users with write-back permission", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "crowdin",
      displayName: "Crowdin",
      validationStatus: "valid",
      validationMessage: null,
    });
    setTmsProviderLiveCatStringsHiddenMock.mockResolvedValue(
      ok({
        updatedCount: 2,
        isHidden: true,
      }),
    );

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.strings.hidden.$post(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        json: {
          sourcePath: "crowdin/home.json",
          externalStringIds: ["1001", "1002"],
          isHidden: true,
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updatedCount: 2, isHidden: true });
    expect(setTmsProviderLiveCatStringsHiddenMock).toHaveBeenCalledWith(
      expect.any(String),
      "42",
      { externalStringIds: ["1001", "1002"], isHidden: true },
      expect.objectContaining({ actorUserId: expect.any(String) }),
    );
  });

  it("denies CAT hidden-string updates without write-back permission", async () => {
    const member = projectFixture.createWorkosIdentityWithRole("member");

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.strings.hidden.$post(
      {
        param: {
          organizationSlug: member.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        json: {
          sourcePath: "crowdin/home.json",
          externalStringIds: ["1001"],
          isHidden: true,
        },
      },
      { headers: await projectFixture.authHeadersFor(member) },
    );

    expect(response.status).toBe(403);
    expect(setTmsProviderLiveCatStringsHiddenMock).not.toHaveBeenCalled();
  });

  it("rejects CAT hidden-string updates for non-Crowdin providers", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "phrase",
      displayName: "Phrase",
      validationStatus: "valid",
      validationMessage: null,
    });

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.strings.hidden.$post(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:phrase:42",
        },
        json: {
          sourcePath: "phrase/home.json",
          externalStringIds: ["1001"],
          isHidden: true,
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "provider_cat_unsupported" });
    expect(setTmsProviderLiveCatStringsHiddenMock).not.toHaveBeenCalled();
  });

  it("locks and unlocks native CAT segments and shows isLocked on the queue", async () => {
    const { identity, project, organization } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const sourcePath = "locales/en.json";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
    });

    const { imported } = await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [
        { key: "greeting", text: "Hello", context: null },
        { key: "farewell", text: "Goodbye", context: null },
      ],
    });
    expect(imported).toBe(2);

    const keys = await db
      .select({
        id: schema.projectTranslationKeys.id,
        key: schema.projectTranslationKeys.key,
      })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, sourceFile.id));
    const greeting = keys.find((row) => row.key === "greeting");
    const farewell = keys.find((row) => row.key === "farewell");
    expect(greeting).toBeDefined();
    expect(farewell).toBeDefined();

    const lockResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.strings.locked.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          externalStringIds: [greeting!.id, farewell!.id],
          isLocked: true,
        },
      },
      { headers },
    );

    expect(lockResponse.status).toBe(200);
    expect(await lockResponse.json()).toEqual({
      contentEditorSegmentLock: { updatedCount: 2, isLocked: true },
    });

    const lockedQueue = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: { sourcePath, targetLocale: "fr-FR" },
      },
      { headers },
    );

    expect(lockedQueue.status).toBe(200);
    const lockedBody = (await lockedQueue.json()) as ProjectFileContentEditorQueueResponse;
    expect(
      lockedBody.contentEditorQueue.segments.every((segment) => segment.isLocked === true),
    ).toBe(true);

    const saveResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.translations.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          externalStringId: greeting!.id,
          text: "Bonjour",
        },
      },
      { headers },
    );
    expect(saveResponse.status).toBe(409);
    expect(await saveResponse.json()).toMatchObject({ error: "translation_locked" });

    const unlockResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.strings.locked.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          externalStringIds: [greeting!.id],
          isLocked: false,
        },
      },
      { headers },
    );
    expect(unlockResponse.status).toBe(200);
    expect(await unlockResponse.json()).toEqual({
      contentEditorSegmentLock: { updatedCount: 1, isLocked: false },
    });

    const remainingQueue = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: { sourcePath, targetLocale: "fr-FR" },
      },
      { headers },
    );
    const remainingBody = (await remainingQueue.json()) as ProjectFileContentEditorQueueResponse;
    const greetingSegment = remainingBody.contentEditorQueue.segments.find(
      (segment) => segment.externalStringId === greeting!.id,
    );
    const farewellSegment = remainingBody.contentEditorQueue.segments.find(
      (segment) => segment.externalStringId === farewell!.id,
    );
    expect(greetingSegment?.isLocked).toBeUndefined();
    expect(farewellSegment?.isLocked).toBe(true);

    enqueueStringSegmentLockedActivityMock.mockClear();
    const mixedUnlock = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.strings.locked.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          externalStringIds: [greeting!.id, farewell!.id],
          isLocked: false,
        },
      },
      { headers },
    );
    expect(mixedUnlock.status).toBe(200);
    expect(await mixedUnlock.json()).toEqual({
      contentEditorSegmentLock: { updatedCount: 1, isLocked: false },
    });
    expect(enqueueStringSegmentLockedActivityMock).toHaveBeenCalledTimes(1);
    expect(enqueueStringSegmentLockedActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        isLocked: false,
        itemCount: 1,
        segmentId: farewell!.id,
        segmentIds: [farewell!.id],
      }),
    );
  });

  it("locks Crowdin CAT segments without calling the provider hide API", async () => {
    const translator = projectFixture.createWorkosIdentityWithRole("translator");
    getTmsProviderConnectionMock.mockResolvedValue({
      providerKind: "crowdin",
      displayName: "Crowdin",
      validationStatus: "valid",
      validationMessage: null,
    });
    getTmsProviderLiveCatFileMock.mockResolvedValue(
      ok({
        sourcePath: "crowdin/home.json",
        filename: "home.json",
        provider: {
          kind: "crowdin",
          resourceType: "file",
          externalProjectId: "42",
          externalResourceId: "101",
          externalUrl: null,
          syncState: "synced",
          sourceLocale: "en",
          targetLocales: ["fr"],
          localeReadiness: {},
          revision: "1",
          format: "json",
          lastSyncedAt: null,
        },
        targetLocale: "fr",
        canEditTranslations: true,
        truncated: false,
        pagination: {
          offset: 0,
          limit: 50,
          returnedCount: 1,
          totalCount: 1,
          hasMore: false,
        },
        segments: [
          {
            externalStringId: "1001",
            key: "home.title",
            sourceText: "Home",
            context: null,
            type: null,
          },
        ],
        targetsByExternalStringId: {},
      }),
    );

    const lockResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.strings.locked.$post(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        json: {
          sourcePath: "crowdin/home.json",
          targetLocale: "fr",
          externalStringIds: ["1001"],
          isLocked: true,
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );

    expect(lockResponse.status).toBe(200);
    expect(await lockResponse.json()).toEqual({
      contentEditorSegmentLock: { updatedCount: 1, isLocked: true },
    });
    expect(setTmsProviderLiveCatStringsHiddenMock).not.toHaveBeenCalled();

    const queueResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        query: { sourcePath: "crowdin/home.json", targetLocale: "fr" },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );
    expect(queueResponse.status).toBe(200);
    const queueBody = (await queueResponse.json()) as ProjectFileContentEditorQueueResponse;
    expect(queueBody.contentEditorQueue.segments[0]?.isLocked).toBe(true);

    const saveResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.translations.$post(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        json: {
          sourcePath: "crowdin/home.json",
          targetLocale: "fr",
          externalStringId: "1001",
          text: "Accueil",
        },
      },
      { headers: await projectFixture.authHeadersFor(translator) },
    );
    expect(saveResponse.status).toBe(409);
    expect(await saveResponse.json()).toMatchObject({ error: "translation_locked" });
    expect(saveTmsProviderLiveCatTranslationMock).not.toHaveBeenCalled();
  });

  it("denies CAT lock updates without write-back permission", async () => {
    const member = projectFixture.createWorkosIdentityWithRole("member");

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.strings.locked.$post(
      {
        param: {
          organizationSlug: member.organization.slug ?? "missing-slug",
          projectId: "ext:crowdin:42",
        },
        json: {
          sourcePath: "crowdin/home.json",
          targetLocale: "fr",
          externalStringIds: ["1001"],
          isLocked: true,
        },
      },
      { headers: await projectFixture.authHeadersFor(member) },
    );

    expect(response.status).toBe(403);
  });

  it("rejects file-backed image status updates when the segment is locked", async () => {
    const { identity, project, organization } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const sourcePath = "assets/hero.png";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
    });

    await ensureImageVariantsForSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
      repositorySourceFileId: sourceFile.id,
      targetLocales: ["fr-FR"],
    });

    const lockResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.strings.locked.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          externalStringIds: [sourceFile.id],
          isLocked: true,
        },
      },
      { headers },
    );
    expect(lockResponse.status).toBe(200);

    const lockedStatusResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.images.status.$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: {},
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          status: "approved",
        },
      },
      { headers },
    );
    expect(lockedStatusResponse.status).toBe(409);
    expect(await lockedStatusResponse.json()).toMatchObject({ error: "translation_locked" });

    const unlockResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.strings.locked.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          externalStringIds: [sourceFile.id],
          isLocked: false,
        },
      },
      { headers },
    );
    expect(unlockResponse.status).toBe(200);

    const statusResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.images.status.$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: {},
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          status: "approved",
        },
      },
      { headers },
    );
    expect(statusResponse.status).toBe(200);
    expect(await statusResponse.json()).toMatchObject({
      imageVariant: { status: "approved" },
    });
  });

  it("returns project_not_found when locking segments on an unknown native project", async () => {
    const { identity } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.strings.locked.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: randomUUID(),
        },
        json: {
          sourcePath: "locales/en.json",
          targetLocale: "fr-FR",
          externalStringIds: ["key-1"],
          isLocked: true,
        },
      },
      { headers },
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: "project_not_found" });
  });

  it("rejects image status updates when locked via the image: alias id", async () => {
    const { identity, project, organization } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const sourcePath = "assets/banner.png";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
    });

    await ensureImageVariantsForSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
      repositorySourceFileId: sourceFile.id,
      targetLocales: ["fr-FR"],
    });

    const lockResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.strings.locked.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          externalStringIds: [`image:${sourcePath}`],
          isLocked: true,
        },
      },
      { headers },
    );
    expect(lockResponse.status).toBe(200);

    const lockedStatusResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.images.status.$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: {},
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          status: "approved",
        },
      },
      { headers },
    );
    expect(lockedStatusResponse.status).toBe(409);
    expect(await lockedStatusResponse.json()).toMatchObject({ error: "translation_locked" });
  });

  it("rejects file-backed image regenerate when locked under sourceFile.id even if externalStringId is omitted", async () => {
    const { identity, project, organization } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const sourcePath = "assets/hero-locked.png";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
    });

    await ensureImageVariantsForSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
      repositorySourceFileId: sourceFile.id,
      targetLocales: ["fr-FR"],
    });

    const lockResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.strings.locked.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          externalStringIds: [sourceFile.id],
          isLocked: true,
        },
      },
      { headers },
    );
    expect(lockResponse.status).toBe(200);

    const omittedIdResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.images.regenerate.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: {},
        json: {
          sourcePath,
          targetLocale: "fr-FR",
        },
      },
      { headers },
    );
    expect(omittedIdResponse.status).toBe(409);
    expect(await omittedIdResponse.json()).toMatchObject({ error: "translation_locked" });

    const aliasIdResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.images.regenerate.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: {},
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          externalStringId: `binary:${sourcePath}`,
        },
      },
      { headers },
    );
    expect(aliasIdResponse.status).toBe(409);
    expect(await aliasIdResponse.json()).toMatchObject({ error: "translation_locked" });
  });

  it("rejects file-backed image upload when locked under sourceFile.id even if externalStringId is omitted", async () => {
    const { identity, project, organization } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const sourcePath = "assets/hero-upload-locked.png";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
    });

    await ensureImageVariantsForSourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
      repositorySourceFileId: sourceFile.id,
      targetLocales: ["fr-FR"],
    });

    const lockResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.strings.locked.$post(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath,
          targetLocale: "fr-FR",
          externalStringIds: [sourceFile.id],
          isLocked: true,
        },
      },
      { headers },
    );
    expect(lockResponse.status).toBe(200);

    const formData = new FormData();
    formData.set("sourcePath", sourcePath);
    formData.set("targetLocale", "fr-FR");
    formData.set(
      "file",
      new File([Uint8Array.from([137, 80, 78, 71])], "hero-fr.png", { type: "image/png" }),
    );

    const response = await app.request(
      `/api/orgs/${encodeURIComponent(identity.organization.slug ?? "missing-slug")}/projects/${encodeURIComponent(project.id)}/files/detail/cat/images/upload`,
      {
        method: "POST",
        headers,
        body: formData,
      },
    );
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "translation_locked" });
  });

  it("refuses a whole-file save made from an older version, and names the newer file", async () => {
    // The versions are told apart by their stored files, so they are stored for real.
    const { createStoredFile } = await vi.importActual<typeof import("@/lib/file-storage/records")>(
      "@/lib/file-storage/records",
    );
    const adapter = createMemoryFileStorageAdapter();
    createStoredFileMock.mockImplementation((input: Parameters<typeof createStoredFile>[0]) =>
      createStoredFile({ ...input, adapter }),
    );
    const { identity, project, organization } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const sourcePath = "docs/guide.adoc";
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath,
    });
    const save = (content: string, baseFileId?: string) => {
      const formData = new FormData();
      formData.set("sourcePath", sourcePath);
      formData.set("targetLocale", "fr-FR");
      formData.set("file", new File([content], "guide.adoc", { type: "text/asciidoc" }));
      if (baseFileId !== undefined) formData.set("baseFileId", baseFileId);
      return app.request(
        `/api/orgs/${encodeURIComponent(identity.organization.slug ?? "missing-slug")}/projects/${encodeURIComponent(project.id)}/files/detail/cat/images/upload`,
        { method: "POST", headers, body: formData },
      );
    };

    const first = await save("= Un", "");
    expect(first.status).toBe(200);
    const { imageVariant } = (await first.json()) as { imageVariant: { targetAssetUrl: string } };

    const refused = await save("= Deux", "");
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({
      error: "stale_base",
      details: { targetAssetUrl: imageVariant.targetAssetUrl },
    });

    // Older clients do not say what they started from.
    expect((await save("= Trois")).status).toBe(200);
  });

  it("returns all organization teams in CAT contributorTeams for operators", async () => {
    const admin = projectFixture.createWorkosIdentityWithRole("admin");
    const translator = projectFixture.createWorkosIdentityForOrganization(
      admin.organization,
      "translator",
    );
    const organizationSlug = admin.organization.slug ?? "missing-slug";
    const adminHeaders = await projectFixture.authHeadersFor(admin);
    const translatorHeaders = await projectFixture.authHeadersFor(translator);
    const adminUserId = await projectFixture.getLocalUserId(admin.user.workosUserId);
    const translatorUserId = await projectFixture.getLocalUserId(translator.user.workosUserId);

    const alphaTeamResponse = await teamFixture.createTeamViaApi(admin, { name: "CAT Alpha" });
    expect(alphaTeamResponse.status).toBe(201);
    const alphaTeam = ((await alphaTeamResponse.json()) as TeamResponse).team;

    const betaTeamResponse = await teamFixture.createTeamViaApi(admin, { name: "CAT Beta" });
    expect(betaTeamResponse.status).toBe(201);
    const betaTeam = ((await betaTeamResponse.json()) as TeamResponse).team;

    await db.insert(schema.teamMemberships).values({
      teamId: alphaTeam.id,
      userId: translatorUserId,
      role: "member",
    });

    await db
      .delete(schema.teamMemberships)
      .where(
        and(
          eq(schema.teamMemberships.teamId, betaTeam.id),
          eq(schema.teamMemberships.userId, adminUserId),
        ),
      );

    const projectResponse = await projectFixture.createProjectViaApi(admin, {
      name: "CAT Alpha Project",
      teamId: alphaTeam.id,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    });
    expect(projectResponse.status).toBe(201);
    const project = ((await projectResponse.json()) as { project: { id: string } }).project;
    const organizationId = globalThis.__testApiAuthContext!.organization.localOrganizationId;

    const sourcePath = "locales/en.json";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId,
      projectId: project.id,
      sourcePath,
    });
    await upsertProjectTranslationKeysFromEntries({
      organizationId,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [{ key: "greeting", text: "Hello", context: null }],
    });

    const adminQueueResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: { organizationSlug, projectId: project.id },
        query: { sourcePath, targetLocale: "fr-FR" },
      },
      { headers: adminHeaders },
    );
    expect(adminQueueResponse.status).toBe(200);
    const adminBody = (await adminQueueResponse.json()) as ProjectFileContentEditorQueueResponse;
    expect(adminBody.contentEditorQueue.contributorTeams?.map((team) => team.name)).toEqual(
      expect.arrayContaining(["CAT Alpha", "CAT Beta"]),
    );
    expect(adminBody.contentEditorQueue.contributorTeams?.map((team) => team.name)).not.toContain(
      DEFAULT_WORKSPACE_TEAM_NAME,
    );

    const translatorQueueResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: { organizationSlug, projectId: project.id },
        query: { sourcePath, targetLocale: "fr-FR" },
      },
      { headers: translatorHeaders },
    );
    expect(translatorQueueResponse.status).toBe(200);
    const translatorBody =
      (await translatorQueueResponse.json()) as ProjectFileContentEditorQueueResponse;
    expect(translatorBody.contentEditorQueue.contributorTeams).toEqual([
      expect.objectContaining({ id: alphaTeam.id, name: "CAT Alpha" }),
    ]);
  });

  it("wires attached team glossaries onto the native CAT queue", async () => {
    const admin = projectFixture.createWorkosIdentityWithRole("admin");
    const organizationSlug = admin.organization.slug ?? "missing-slug";
    const adminHeaders = await projectFixture.authHeadersFor(admin);

    const teamResponse = await teamFixture.createTeamViaApi(admin, { name: "Glossary Team" });
    expect(teamResponse.status).toBe(201);
    const team = ((await teamResponse.json()) as TeamResponse).team;

    const projectResponse = await projectFixture.createProjectViaApi(admin, {
      name: "CAT Glossary Project",
      teamId: team.id,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    });
    expect(projectResponse.status).toBe(201);
    const project = ((await projectResponse.json()) as { project: { id: string } }).project;
    const organizationId = globalThis.__testApiAuthContext!.organization.localOrganizationId;
    const userId = globalThis.__testApiAuthContext!.user.localUserId;

    const [glossary] = await db
      .insert(schema.glossaries)
      .values({
        organizationId,
        createdByUserId: userId,
        name: "Product team terms",
        description: "",
        sourceLocale: "en-US",
        targetLocale: null,
        controlLevel: "team",
        teamId: team.id,
      })
      .returning();
    await db.insert(schema.projectGlossaries).values({
      organizationId,
      projectId: project.id,
      glossaryId: glossary.id,
      priority: 0,
    });

    // Org-controlled glossary must not appear in teamGlossaries.
    const [orgGlossary] = await db
      .insert(schema.glossaries)
      .values({
        organizationId,
        createdByUserId: userId,
        name: "Org terms",
        description: "",
        sourceLocale: "en-US",
        targetLocale: null,
        controlLevel: "org",
      })
      .returning();
    await db.insert(schema.projectGlossaries).values({
      organizationId,
      projectId: project.id,
      glossaryId: orgGlossary.id,
      priority: 0,
    });

    const sourcePath = "locales/en.json";
    const sourceFile = await ensureRepositorySourceFile({
      organizationId,
      projectId: project.id,
      sourcePath,
    });
    await upsertProjectTranslationKeysFromEntries({
      organizationId,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      entries: [{ key: "greeting", text: "Hello", context: null }],
    });

    const queueResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.queue.$get(
      {
        param: { organizationSlug, projectId: project.id },
        query: { sourcePath, targetLocale: "fr-FR" },
      },
      { headers: adminHeaders },
    );
    expect(queueResponse.status).toBe(200);
    const body = (await queueResponse.json()) as ProjectFileContentEditorQueueResponse;
    expect(body.contentEditorQueue.teamGlossaries).toEqual([
      { id: glossary.id, name: "Product team terms", teamId: team.id },
    ]);
    expect(body.contentEditorQueue.projectTeamId).toBe(team.id);
    expect(body.contentEditorQueue.canContributeTeamGlossary).toBe(true);
  });
});
