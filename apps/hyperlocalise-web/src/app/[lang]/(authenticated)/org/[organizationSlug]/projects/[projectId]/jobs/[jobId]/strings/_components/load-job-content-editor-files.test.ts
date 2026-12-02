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
import { describe, expect, it } from "vite-plus/test";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";

import {
  createNativeJobDetail,
  createProviderBackedJobDetail,
} from "../../_components/job-detail.fixture";
import {
  PROJECT_FILES_FETCH_LIMIT,
  assertProviderJobBelongsToProject,
  mapSyncedProviderSourceFiles,
  resolveJobContentEditorTargetFromJob,
  resolveJobContentEditorTargetFromTaskFile,
  resolveJobContentEditorTargetFromStoredFileId,
  resolveSyncedProviderTargetLocales,
} from "./load-job-content-editor-files";

function createFile(overrides: Partial<ProjectFileRecord> = {}): ProjectFileRecord {
  return {
    origin: "repository",
    sourcePath: "locales/en.json",
    sourceHash: null,
    commitSha: null,
    workflowRunId: null,
    uploadedAt: "2026-06-01T00:00:00.000Z",
    storedFileId: "file_en",
    metadata: {},
    filename: "en.json",
    byteSize: 128,
    provider: null,
    latestJob: null,
    ...overrides,
  };
}

describe("resolveJobContentEditorTargetFromStoredFileId", () => {
  it("returns the matching file when present", () => {
    const files = [createFile({ storedFileId: "file_en", sourcePath: "locales/en.json" })];

    expect(resolveJobContentEditorTargetFromStoredFileId(files, "file_en")).toEqual({
      status: "found",
      file: files[0],
    });
  });

  it("returns not_found when the file is absent and the list is below the fetch limit", () => {
    expect(resolveJobContentEditorTargetFromStoredFileId([createFile()], "file_missing")).toEqual({
      status: "not_found",
      reference: "file_missing",
    });
  });

  it("returns list_truncated when the file is absent and the list hit the fetch limit", () => {
    const files = Array.from({ length: PROJECT_FILES_FETCH_LIMIT }, (_, index) =>
      createFile({ storedFileId: `file_${index}`, sourcePath: `locales/${index}.json` }),
    );

    expect(resolveJobContentEditorTargetFromStoredFileId(files, "file_missing")).toEqual({
      status: "list_truncated",
      reference: "file_missing",
      fetchedCount: PROJECT_FILES_FETCH_LIMIT,
    });
  });
});

describe("resolveJobContentEditorTargetFromJob", () => {
  it("opens the file by the job's source path after it was uploaded again", () => {
    const files = [
      createFile({ storedFileId: "file_en_v2", sourcePath: "locales/en.json" }),
      createFile({ storedFileId: "file_fr", sourcePath: "locales/fr.json" }),
    ];
    const job = createNativeJobDetail({
      inputPayload: { sourceFileId: "file_en_v1", targetLocales: ["fr-FR"] },
      sourcePath: "locales/en.json",
    });

    expect(resolveJobContentEditorTargetFromJob(files, "file_en_v1", job)).toEqual({
      status: "found",
      file: files[0],
    });
  });

  it("falls back to the job's source path when it has no task file", () => {
    const files = [createFile({ storedFileId: "file_en_v2", sourcePath: "locales/en.json" })];
    const job = createNativeJobDetail({
      inputPayload: { sourceFileId: "file_en_v1", targetLocales: ["fr-FR"] },
      sourcePath: "locales/en.json",
      sourceFilename: "en.json",
    });

    expect(resolveJobContentEditorTargetFromJob(files, "file_en_v1", job)).toEqual({
      status: "found",
      file: files[0],
    });
  });

  it("names the job's file when it is no longer in the project", () => {
    const job = createNativeJobDetail({
      inputPayload: { sourceFileId: "file_gone", targetLocales: ["fr-FR"] },
      sourcePath: "locales/removed.json",
      sourceFilename: "removed.json",
    });

    expect(resolveJobContentEditorTargetFromJob([createFile()], "file_gone", job)).toEqual({
      status: "not_found",
      reference: "file_gone",
      filename: "removed.json",
    });
  });

  it("keeps the stored file id match when the job is unavailable", () => {
    expect(resolveJobContentEditorTargetFromJob([createFile()], "file_missing", null)).toEqual({
      status: "not_found",
      reference: "file_missing",
    });
  });
});

describe("resolveJobContentEditorTargetFromTaskFile", () => {
  it("opens the task file on the default branch without a branch", () => {
    const job = createNativeJobDetail({
      inputPayload: { sourceFileId: "file_en_v1", targetLocales: ["fr-FR"] },
      taskFile: { sourcePath: "locales/en.json", branch: "main" },
    });

    expect(resolveJobContentEditorTargetFromTaskFile(job)).toMatchObject({
      status: "found",
      file: { sourcePath: "locales/en.json", storedFileId: "file_en_v1", provider: null },
      branch: null,
    });
  });

  it("opens the task file on its own branch", () => {
    const job = createNativeJobDetail({
      inputPayload: { sourceFileId: "file_en_v1", targetLocales: ["fr-FR"] },
      taskFile: { sourcePath: "locales/en.json", branch: "release/2027" },
    });

    expect(resolveJobContentEditorTargetFromTaskFile(job)).toMatchObject({
      status: "found",
      file: { sourcePath: "locales/en.json" },
      branch: "release/2027",
    });
  });

  it("returns null when the job has no task file", () => {
    expect(resolveJobContentEditorTargetFromTaskFile(createNativeJobDetail())).toBeNull();
    expect(resolveJobContentEditorTargetFromTaskFile(null)).toBeNull();
  });
});

describe("mapSyncedProviderSourceFiles", () => {
  it("maps synced provider source files to project file records", () => {
    const job = createProviderBackedJobDetail({
      providerSourceFiles: [
        {
          id: "42",
          displayName: "messages.po",
          sourcePath: "locales/messages.po",
          resourceType: "file",
          externalUrl: null,
        },
        {
          id: "99",
          displayName: "missing-path",
          sourcePath: null,
          resourceType: "file",
          externalUrl: null,
        },
      ],
    });

    const files = mapSyncedProviderSourceFiles({
      job,
      projectId: "ext:crowdin:902807",
    });

    expect(files).toHaveLength(1);
    expect(files[0]?.sourcePath).toBe("locales/messages.po");
    expect(files[0]?.provider?.kind).toBe("crowdin");
    expect(files[0]?.provider?.externalProjectId).toBe("902807");
    expect(files[0]?.provider?.targetLocales).toEqual(["fr-FR", "de-DE"]);
  });

  it("falls back to the requested target locale when synced job locales are missing", () => {
    const job = createProviderBackedJobDetail({
      externalTargetLocales: null,
      providerSourceFiles: [
        {
          id: "42",
          displayName: "messages.po",
          sourcePath: "locales/messages.po",
          resourceType: "file",
          externalUrl: null,
        },
      ],
    });

    const files = mapSyncedProviderSourceFiles({
      job,
      projectId: "ext:crowdin:902807",
      targetLocale: "fr-FR",
    });

    expect(files[0]?.provider?.targetLocales).toEqual(["fr-FR"]);
  });

  it("returns an empty list when the job has no provider kind", () => {
    const files = mapSyncedProviderSourceFiles({
      job: createNativeJobDetail({ externalProviderKind: null, providerSourceFiles: [] }),
      projectId: "project_1",
    });

    expect(files).toEqual([]);
  });
});

describe("resolveSyncedProviderTargetLocales", () => {
  it("prefers external target locales from the job", () => {
    expect(
      resolveSyncedProviderTargetLocales(
        createProviderBackedJobDetail({ externalTargetLocales: ["fr-FR", "de-DE"] }),
        "ja-JP",
      ),
    ).toEqual(["fr-FR", "de-DE"]);
  });

  it("falls back to the requested locale when the job has none", () => {
    expect(
      resolveSyncedProviderTargetLocales(
        createProviderBackedJobDetail({ externalTargetLocales: null }),
        "fr-FR",
      ),
    ).toEqual(["fr-FR"]);
  });
});

describe("assertProviderJobBelongsToProject", () => {
  it("allows encoded provider jobs that match the encoded project id", () => {
    expect(() =>
      assertProviderJobBelongsToProject("ext:crowdin:902807:1204", "ext:crowdin:902807"),
    ).not.toThrow();
  });

  it("rejects encoded provider jobs from a different project", () => {
    expect(() =>
      assertProviderJobBelongsToProject("ext:crowdin:902807:1204", "ext:crowdin:999999"),
    ).toThrow("Task does not belong to this project");
  });
});
