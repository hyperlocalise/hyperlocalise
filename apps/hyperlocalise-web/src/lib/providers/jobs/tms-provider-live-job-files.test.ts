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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { ok } from "@/lib/primitives/result/results";

const { runJobActionMock, runStringActionMock } = vi.hoisted(() => ({
  runJobActionMock: vi.fn(),
  runStringActionMock: vi.fn(),
}));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({
    tms: { runJobAction: runJobActionMock, runStringAction: runStringActionMock },
  }),
}));
vi.mock("@/lib/providers/credentials/organization-external-tms-provider-credentials", () => ({
  getActiveOrganizationExternalTmsProviderCredentialRow: async () => ({
    id: "cred",
    providerKind: "crowdin",
  }),
}));

import {
  getTmsProviderLiveFileDetail,
  getTmsProviderLiveJobDetail,
  getTmsProviderLiveJobFileDetail,
  listTmsProviderLiveJobFiles,
} from "./tms-provider-live-job-files";

const jobId = "ext:crowdin:42:10";
const actor = { actorUserId: "user" };

function providerFile(sourcePath: string) {
  return {
    sourcePath,
    filename: sourcePath,
    uploadedAt: "2026-12-23T00:00:00Z",
    provider: {
      kind: "crowdin",
      resourceType: "file",
      externalProjectId: "42",
      externalResourceId: "101",
      externalUrl: "https://crowdin.com/file/101",
      revision: "3",
    },
  };
}

function refusal(code: string) {
  return new GoSvcClientError({ code, message: "No", status: 400 });
}

beforeEach(() => {
  runJobActionMock.mockReset();
  runStringActionMock.mockReset();
});

describe("tms-provider-live-job-files", () => {
  it("reads a job and its files through go-svc", async () => {
    runJobActionMock.mockResolvedValueOnce({ job: { id: jobId } });
    await expect(getTmsProviderLiveJobDetail("org", jobId, actor)).resolves.toEqual(
      ok({ id: jobId }),
    );
    expect(runJobActionMock).toHaveBeenCalledWith("detail", {
      organizationId: "org",
      jobId,
      actorUserId: "user",
    });

    runJobActionMock.mockResolvedValueOnce({ files: [providerFile("home.json")] });
    await expect(listTmsProviderLiveJobFiles("org", jobId, actor)).resolves.toEqual(
      ok([providerFile("home.json")]),
    );
  });

  it.each([
    ["job_not_found", null],
    ["provider_project_unavailable", null],
    ["tms_not_connected", "no_active_tms_provider"],
    ["crowdin_auth_invalid", "crowdin_auth_invalid"],
  ])("answers %s with %s", async (code, expected) => {
    runJobActionMock.mockRejectedValue(refusal(code));
    const result = await getTmsProviderLiveJobDetail("org", jobId, actor);
    if (expected === null) {
      expect(result).toEqual(ok(null));
    } else {
      expect(result).toMatchObject({ error: { code: expected } });
    }
  });

  it("opens a job's file with its text", async () => {
    const file = providerFile("home.json");
    runJobActionMock.mockResolvedValue({ files: [file] });
    runStringActionMock.mockResolvedValue({
      file,
      content: { byteSize: 17, text: '{"title":"Hello"}' },
    });

    const result = await getTmsProviderLiveJobFileDetail("org", jobId, "home.json", actor);

    expect(result).toMatchObject({
      value: {
        sourcePath: "home.json",
        provider: file.provider,
        versions: [
          {
            id: "provider-live:crowdin:42:101",
            revision: "3",
            byteSize: 17,
            contentType: "application/json",
            content: { text: '{"title":"Hello"}' },
          },
        ],
      },
    });
    expect(runStringActionMock).toHaveBeenCalledWith("file", {
      organizationId: "org",
      providerKind: "crowdin",
      credentialId: "cred",
      actorUserId: "user",
      externalProjectId: "42",
      sourcePath: "home.json",
      externalResourceId: "101",
      resourceType: "file",
      includeContent: true,
    });
  });

  it("doesn't read a file the job doesn't have", async () => {
    runJobActionMock.mockResolvedValue({ files: [providerFile("home.json")] });
    await expect(
      getTmsProviderLiveJobFileDetail("org", jobId, "other.json", actor),
    ).resolves.toEqual(ok(null));
    expect(runStringActionMock).not.toHaveBeenCalled();
  });

  it("shows a file's strings when it can't be downloaded", async () => {
    runStringActionMock.mockResolvedValue({
      file: providerFile("home.json"),
      content: {
        byteSize: null,
        text: null,
        strings: [
          { externalStringId: "5", key: "title", sourceText: "Hello", context: null, type: "text" },
        ],
        truncated: true,
      },
    });

    await expect(
      getTmsProviderLiveFileDetail("org", "42", "home.json", actor),
    ).resolves.toMatchObject({
      value: {
        versions: [
          {
            content: {
              sourceStrings: {
                truncated: true,
                entries: [{ id: 5, key: "title", text: "Hello", context: null, type: "text" }],
              },
            },
          },
        ],
      },
    });
  });

  it("shows no content for images, files we can't translate and missing files", async () => {
    runStringActionMock.mockResolvedValue({
      file: providerFile("hero.png"),
      content: { byteSize: 5, text: "x" },
    });
    await expect(
      getTmsProviderLiveFileDetail("org", "42", "hero.png", actor),
    ).resolves.toMatchObject({ value: { versions: [{ byteSize: 5, content: null }] } });

    runStringActionMock.mockResolvedValue({ file: providerFile("notes.bin"), content: null });
    await getTmsProviderLiveFileDetail("org", "42", "notes.bin", actor);
    expect(runStringActionMock).toHaveBeenLastCalledWith(
      "file",
      expect.objectContaining({ includeContent: false }),
    );

    runStringActionMock.mockRejectedValue(refusal("tms_file_not_found"));
    await expect(getTmsProviderLiveFileDetail("org", "42", "gone.json", actor)).resolves.toEqual(
      ok(null),
    );
  });
});
