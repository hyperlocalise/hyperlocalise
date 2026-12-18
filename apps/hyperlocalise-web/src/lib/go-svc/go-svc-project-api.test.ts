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
import { describe, expect, it, vi } from "vite-plus/test";

import { GoSvcProjectApi } from "./go-svc-project-api";
import { DEFAULT_GO_SVC_BASE_URL, GoSvcRequest } from "./go-svc-request";

function projectApi(body: unknown) {
  const fetchMock = vi.fn(async (..._args: Parameters<typeof fetch>) => Response.json(body));
  const api = new GoSvcProjectApi(
    new GoSvcRequest({
      getAccessToken: () => "session-token",
      fetch: fetchMock as unknown as typeof fetch,
    }),
  );
  return {
    api,
    sent: () => {
      const [url, init] = fetchMock.mock.calls[0]!;
      return {
        url: (url instanceof Request ? url.url : url.toString()).replace(
          DEFAULT_GO_SVC_BASE_URL,
          "",
        ),
        method: init?.method,
        body: init?.body ? (JSON.parse(init.body as string) as unknown) : undefined,
      };
    },
  };
}

describe("GoSvcProjectApi file uploads", () => {
  it("records an uploaded source file", async () => {
    const answer = {
      sourcePath: "en.json",
      fileId: "file_1",
      file: { id: "file_1", sourceFileVersionId: "version_1", filename: "en.json" },
    };
    const { api, sent } = projectApi(answer);
    const body = { uploadId: "upload-1", sourcePath: "en.json", keepApproved: true };

    await expect(api.uploadFile("acme", "project_1", body)).resolves.toEqual(answer);
    expect(sent()).toEqual({
      url: "/v1/orgs/acme/projects/project_1/files",
      method: "POST",
      body,
    });
  });

  it("queues a translation import", async () => {
    const { api, sent } = projectApi({ import: { id: "file_1" } });
    const body = {
      uploadId: "upload-1",
      sourcePath: "en.json",
      locale: "fr",
      status: "needs_review" as const,
    };

    await expect(api.importTranslations("acme", "project_1", body)).resolves.toEqual({
      import: { id: "file_1" },
    });
    expect(sent()).toEqual({
      url: "/v1/orgs/acme/projects/project_1/files/translations/import",
      method: "POST",
      body,
    });
  });

  it("reads where an import stands", async () => {
    const { api, sent } = projectApi({ import: { id: "file/1" } });
    await api.translationImport("acme", "project_1", "file/1");
    expect(sent()).toEqual({
      url: "/v1/orgs/acme/projects/project_1/files/translations/import/file%2F1",
      method: "GET",
      body: undefined,
    });
  });

  it("imports a bilingual export", async () => {
    const { api, sent } = projectApi({ import: { imported: 2 } });
    const body = { uploadId: "upload-1", sourcePath: "en.json", locale: "fr" };

    await expect(
      api.importBilingual<{ imported: number }>("acme", "project_1", body),
    ).resolves.toEqual({ import: { imported: 2 } });
    expect(sent()).toEqual({
      url: "/v1/orgs/acme/projects/project_1/files/bilingual/import",
      method: "POST",
      body,
    });
  });
});

describe("GoSvcProjectApi file visibility", () => {
  it("hides a file on a branch", async () => {
    const answer = { file: { sourcePath: "en.json", branch: "release", isFileHidden: true } };
    const { api, sent } = projectApi(answer);

    await expect(
      api.setFileHidden("acme", "project_1", {
        sourcePath: "en.json",
        isHidden: true,
        branch: " release ",
      }),
    ).resolves.toEqual(answer);
    expect(sent()).toEqual({
      url: "/v1/orgs/acme/projects/project_1/files/hidden",
      method: "PUT",
      body: { sourcePath: "en.json", isHidden: true, branch: "release" },
    });
  });

  it("leaves the branch out for the default branch", async () => {
    const { api, sent } = projectApi({
      file: { sourcePath: "en.json", branch: "main", isFileHidden: false },
    });

    await api.setFileHidden("acme", "project_1", { sourcePath: "en.json", isHidden: false });
    expect(sent().body).toEqual({ sourcePath: "en.json", isHidden: false });
  });
});
