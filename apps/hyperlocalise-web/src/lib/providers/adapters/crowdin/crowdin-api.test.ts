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

const { infoMock } = vi.hoisted(() => ({
  infoMock: vi.fn(),
}));

vi.mock("@/lib/log", () => ({
  createLogger: vi.fn(() => ({
    info: infoMock,
    warn: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
    child: vi.fn(),
  })),
  serializeErrorForLog: vi.fn((error: Error) => ({ error })),
}));

import {
  CrowdinApiClient,
  CrowdinApiError,
  CROWDIN_SOURCE_STRING_BATCH_PATCH_LIMIT,
  crowdinSourceStringKey,
  crowdinTmSegmentRemoveRecordOperation,
  crowdinTmSegmentReplaceTextOperation,
  extractCrowdinApiErrorSummary,
} from "./crowdin-api";

describe("crowdinSourceStringKey", () => {
  it("falls back to the numeric string id when Crowdin omits an identifier", () => {
    expect(crowdinSourceStringKey({ id: 1001, identifier: null })).toBe("1001");
    expect(crowdinSourceStringKey({ id: 1001, identifier: "   " })).toBe("1001");
    expect(crowdinSourceStringKey({ id: 1001, identifier: "hero.title" })).toBe("hero.title");
  });
});

describe("CrowdinApiClient", () => {
  beforeEach(() => {
    infoMock.mockClear();
  });

  function createClient(fetchFn: typeof fetch) {
    return new CrowdinApiClient({
      token: "test-token",
      baseUrl: "https://api.crowdin.test/api/v2",
      fetchFn,
    });
  }

  function createTaskPayload(id: number, projectId = 1) {
    return {
      data: {
        id,
        projectId,
        type: 0,
        status: "todo",
        title: `Task ${id}`,
        description: null,
        languageId: "fr",
        fileIds: [],
        assignees: [],
        deadline: null,
        webUrl: `https://crowdin.com/project/${projectId}/tasks/${id}`,
      },
    };
  }

  it("lists projects with pagination", async () => {
    const fetchMock = vi.fn(async (url) => {
      if (String(url).includes("offset=0")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                data: {
                  id: 1,
                  name: "Project One",
                  identifier: "project-one",
                  sourceLanguageId: "en",
                  targetLanguageIds: ["fr", "de"],
                  webUrl: "https://crowdin.com/project/project-one",
                  isSuspended: false,
                },
              },
            ],
            pagination: { offset: 0, limit: 500 },
          }),
          { status: 200 },
        );
      }

      return new Response(
        JSON.stringify({
          data: [],
          pagination: { offset: 500, limit: 500 },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const projects = await client.listProjects();

    expect(projects).toHaveLength(1);
    expect(projects[0]).toMatchObject({
      id: 1,
      name: "Project One",
      identifier: "project-one",
      sourceLanguageId: "en",
      targetLanguageIds: ["fr", "de"],
      webUrl: "https://crowdin.com/project/project-one",
      isSuspended: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gets a single project", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          data: {
            id: 42,
            name: "Docs",
            identifier: "docs",
            sourceLanguageId: "en",
            targetLanguageIds: ["ja"],
            webUrl: "https://crowdin.com/project/docs",
            isSuspended: false,
          },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const project = await client.getProject(42);

    expect(project.id).toBe(42);
    expect(project.name).toBe("Docs");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.crowdin.test/api/v2/projects/42",
      expect.objectContaining({
        headers: { Authorization: "Bearer test-token", "Content-Type": "application/json" },
      }),
    );
  });

  it("supports live glossary and glossary term CRUD", async () => {
    const requests: Array<{ method: string; url: string; body?: unknown }> = [];
    const fetchMock = vi.fn(async (url, init) => {
      requests.push({
        method: String(init?.method ?? "GET"),
        url: String(url),
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      const path = String(url).replace("https://api.crowdin.test/api/v2", "");
      if (path === "/glossaries/7") {
        return new Response(
          JSON.stringify({
            data: {
              id: 7,
              name: "Product",
              languageId: "en",
              languageIds: ["fr"],
              terms: 1,
              description: null,
              projectIds: [],
              defaultProjectIds: [],
              webUrl: "https://crowdin.test/g/7",
            },
          }),
          { status: 200 },
        );
      }
      if (path === "/glossaries/7/terms") {
        return new Response(
          JSON.stringify({
            data: {
              id: 9,
              glossaryId: 7,
              languageId: "fr",
              text: "Produit",
              description: "",
              partOfSpeech: "",
              status: "DRAFT",
              conceptId: 8,
              note: "",
            },
          }),
          { status: 200 },
        );
      }
      if (path === "/glossaries/7/terms/9") {
        return new Response(
          JSON.stringify({
            data: {
              id: 9,
              glossaryId: 7,
              languageId: "fr",
              text: "Article",
              description: "",
              partOfSpeech: "",
              status: "DRAFT",
              conceptId: 8,
              note: "",
            },
          }),
          { status: 200 },
        );
      }
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    await client.getGlossary(7);
    await client.updateGlossary(7, [{ op: "replace", path: "/name", value: "Updated" }]);
    await client.addGlossaryTerm(7, { languageId: "fr", text: "Produit", conceptId: 8 });
    await client.updateGlossaryTerm(7, 9, [{ op: "replace", path: "/text", value: "Article" }]);
    await client.deleteGlossaryTerm(7, 9);
    await client.deleteGlossary(7);

    expect(requests.map((request) => `${request.method} ${request.url}`)).toEqual([
      "GET https://api.crowdin.test/api/v2/glossaries/7",
      "PATCH https://api.crowdin.test/api/v2/glossaries/7",
      "POST https://api.crowdin.test/api/v2/glossaries/7/terms",
      "PATCH https://api.crowdin.test/api/v2/glossaries/7/terms/9",
      "DELETE https://api.crowdin.test/api/v2/glossaries/7/terms/9",
      "DELETE https://api.crowdin.test/api/v2/glossaries/7",
    ]);
  });

  it("lists branches for a project", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          data: [
            { data: { id: 10, name: "main", title: "Main Branch" } },
            { data: { id: 11, name: "feature/i18n", title: null } },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const branches = await client.listBranches(1);

    expect(branches).toHaveLength(2);
    expect(branches[0]).toMatchObject({ id: 10, name: "main", title: "Main Branch" });
    expect(branches[1]).toMatchObject({ id: 11, name: "feature/i18n", title: null });
  });

  it("supports native glossary concept CRUD", async () => {
    const fetchMock = vi.fn(async (url, init) => {
      const path = String(url).replace("https://api.crowdin.test/api/v2", "");
      if (path.startsWith("/glossaries/7/concepts?")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                data: {
                  id: 8,
                  userId: 3,
                  glossaryId: 7,
                  subject: "product",
                  definition: "A product",
                  translatable: true,
                  note: "",
                  url: "",
                  figure: "",
                  languagesDetails: [],
                  createdAt: "2026-08-20T00:00:00Z",
                  updatedAt: "2026-08-20T00:00:00Z",
                },
              },
            ],
            pagination: { offset: 0, limit: 500 },
          }),
          { status: 200 },
        );
      }
      if (
        path === "/glossaries/7/concepts/8" &&
        init?.method !== "GET" &&
        init?.method !== "DELETE"
      ) {
        expect(init?.method).toBe("PUT");
        expect(JSON.parse(String(init?.body))).toEqual({
          figure: "https://example.com/figure.png",
        });
      }
      if (String(init?.method ?? "GET") === "DELETE") {
        return new Response(null, { status: 204 });
      }
      return new Response(
        JSON.stringify({
          data: {
            id: 8,
            userId: 3,
            glossaryId: 7,
            subject: "product",
            definition: "A product",
            translatable: true,
            note: "",
            url: "",
            figure: "",
            languagesDetails: [],
            createdAt: "2026-08-20T00:00:00Z",
            updatedAt: "2026-08-20T00:00:00Z",
          },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    expect((await client.listGlossaryConcepts(7))[0]?.id).toBe(8);
    expect((await client.getGlossaryConcept(7, 8)).figure).toBe("");
    await client.updateGlossaryConcept(7, 8, {
      figure: "https://example.com/figure.png",
    });
    await client.deleteGlossaryConcept(7, 8);

    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("lists branches with pagination", async () => {
    const fetchMock = vi.fn(async (url) => {
      if (String(url).includes("offset=0")) {
        return new Response(
          JSON.stringify({
            data: [{ data: { id: 10, name: "main", title: "Main Branch" } }],
            pagination: { offset: 0, limit: 500 },
          }),
          { status: 200 },
        );
      }

      return new Response(
        JSON.stringify({
          data: [],
          pagination: { offset: 500, limit: 500 },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const branches = await client.listBranches(1);

    expect(branches).toHaveLength(1);
    expect(branches[0]).toMatchObject({ id: 10, name: "main", title: "Main Branch" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws CrowdinApiError on 401", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ error: { code: 401, message: "Unauthorized" } }), {
        status: 401,
      });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);

    await expect(client.listProjects()).rejects.toBeInstanceOf(CrowdinApiError);
    await expect(client.listProjects()).rejects.toMatchObject({
      status: 401,
    });
  });

  it("throws CrowdinApiError on 500", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ error: "Internal Server Error" }), { status: 500 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);

    await expect(client.listProjects()).rejects.toBeInstanceOf(CrowdinApiError);
    await expect(client.listProjects()).rejects.toMatchObject({
      status: 500,
      responseBody: { error: "Internal Server Error" },
    });
  });

  it("uses the default base URL when none is provided", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = new CrowdinApiClient({ token: "test", fetchFn: fetchMock });
    await client.listProjects();

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.crowdin.com/api/v2/projects?limit=500&offset=0&orderBy=lastActivity%20desc",
      expect.anything(),
    );
  });

  it("trims trailing slashes from baseUrl", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = new CrowdinApiClient({
      token: "test",
      baseUrl: "https://enterprise.crowdin.com/api/v2///",
      fetchFn: fetchMock,
    });
    await client.listProjects();

    expect(fetchMock).toHaveBeenCalledWith(
      "https://enterprise.crowdin.com/api/v2/projects?limit=500&offset=0&orderBy=lastActivity%20desc",
      expect.anything(),
    );
  });

  it("rejects unsafe base URLs before making requests", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    expect(
      () =>
        new CrowdinApiClient({
          token: "test",
          baseUrl: "https://169.254.169.254/api/v2",
          fetchFn: fetchMock,
        }),
    ).toThrow("Crowdin provider base URL is invalid or unsafe.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("manages project webhooks", async () => {
    const fetchMock = vi.fn(async (url, init) => {
      const method = init?.method;
      if (method === "GET") {
        return new Response(
          JSON.stringify({
            data: [
              {
                data: {
                  id: 9,
                  projectId: 42,
                  name: "Hyperlocalise sync",
                  url: "https://app.example.test/api/webhooks/tms/crowdin",
                  events: ["file.updated"],
                  headers: { "X-Hyperlocalise-Provider-Webhook-Id": "9" },
                  payload: {},
                  isActive: true,
                  requestType: "POST",
                  contentType: "application/json",
                  batchingEnabled: false,
                  createdAt: "2026-05-28T00:00:00Z",
                  updatedAt: "2026-05-28T00:00:00Z",
                },
              },
            ],
          }),
          { status: 200 },
        );
      }

      if (method === "POST") {
        return new Response(
          JSON.stringify({
            data: {
              id: 10,
              projectId: 42,
              name: "Hyperlocalise sync",
              url: "https://app.example.test/api/webhooks/tms/crowdin",
              events: ["file.updated"],
              headers: {},
              payload: {},
              isActive: true,
              requestType: "POST",
              contentType: "application/json",
              batchingEnabled: false,
              createdAt: "2026-05-28T00:00:00Z",
              updatedAt: "2026-05-28T00:00:00Z",
            },
          }),
          { status: 200 },
        );
      }

      if (method === "PATCH") {
        return new Response(
          JSON.stringify({
            data: {
              id: 10,
              projectId: 42,
              name: "Hyperlocalise sync",
              url: "https://app.example.test/api/webhooks/tms/crowdin",
              events: ["file.updated", "task.statusChanged"],
              headers: { "X-Hyperlocalise-Provider-Webhook-Id": "10" },
              payload: {},
              isActive: true,
              requestType: "POST",
              contentType: "application/json",
              batchingEnabled: false,
              createdAt: "2026-05-28T00:00:00Z",
              updatedAt: "2026-05-28T00:00:00Z",
            },
          }),
          { status: 200 },
        );
      }

      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);

    await expect(client.listWebhooks(42)).resolves.toMatchObject([{ id: 9 }]);
    await expect(
      client.createWebhook(42, {
        name: "Hyperlocalise sync",
        url: "https://app.example.test/api/webhooks/tms/crowdin",
        events: ["file.updated"],
        requestType: "POST",
        contentType: "application/json",
        isActive: true,
      }),
    ).resolves.toMatchObject({ id: 10 });
    await expect(
      client.updateWebhook(42, 10, [
        { op: "replace", path: "/events", value: ["file.updated", "task.statusChanged"] },
      ]),
    ).resolves.toMatchObject({
      id: 10,
      events: ["file.updated", "task.statusChanged"],
    });
    await expect(client.deleteWebhook(42, 10)).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://api.crowdin.test/api/v2/projects/42/webhooks?limit=500&offset=0",
      expect.objectContaining({ method: "GET" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://api.crowdin.test/api/v2/projects/42/webhooks",
      expect.objectContaining({ method: "POST" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      "https://api.crowdin.test/api/v2/projects/42/webhooks/10",
      expect.objectContaining({ method: "PATCH" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      4,
      "https://api.crowdin.test/api/v2/projects/42/webhooks/10",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("lists directories for a project", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          data: [
            {
              data: {
                id: 1,
                branchId: 10,
                directoryId: null,
                name: "locales",
                title: "Locales",
                exportPattern: null,
                path: "/locales",
              },
            },
            {
              data: {
                id: 2,
                branchId: 10,
                directoryId: 1,
                name: "en",
                title: null,
                exportPattern: null,
                path: "/locales/en",
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const directories = await client.listDirectories(1, 10);

    expect(directories).toHaveLength(2);
    expect(directories[0]).toMatchObject({ id: 1, name: "locales", branchId: 10 });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.crowdin.test/api/v2/projects/1/directories?limit=500&offset=0&branchId=10",
      expect.anything(),
    );
  });

  it("lists files for a project", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          data: [
            {
              data: {
                id: 101,
                branchId: 10,
                directoryId: 2,
                name: "common.json",
                title: "Common Strings",
                type: "json",
                path: "/locales/en/common.json",
                status: "active",
                revisionId: 5,
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const files = await client.listFiles(1, 10, 2);

    expect(files).toHaveLength(1);
    expect(files[0]).toMatchObject({ id: 101, name: "common.json", type: "json", revisionId: 5 });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/projects/1/files?"),
      expect.anything(),
    );
  });

  it("lists directories with pagination across offset pages", async () => {
    const fetchMock = vi.fn(async (url) => {
      const path = String(url);
      if (path.includes("offset=0")) {
        return new Response(
          JSON.stringify({
            data: Array.from({ length: 500 }, (_, index) => ({
              data: {
                id: index + 1,
                branchId: 10,
                directoryId: null,
                name: `dir-${index + 1}`,
                title: null,
                exportPattern: null,
                path: `/dir-${index + 1}`,
              },
            })),
            pagination: { offset: 0, limit: 500 },
          }),
          { status: 200 },
        );
      }

      if (path.includes("offset=500")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                data: {
                  id: 501,
                  branchId: 10,
                  directoryId: null,
                  name: "page-two",
                  title: "Page Two",
                  exportPattern: null,
                  path: "/page-two",
                },
              },
            ],
            pagination: { offset: 500, limit: 500 },
          }),
          { status: 200 },
        );
      }

      throw new Error(`unexpected directories url ${path}`);
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const directories = await client.listDirectories(1, 10);

    expect(directories).toHaveLength(501);
    expect(directories[500]).toMatchObject({ id: 501, name: "page-two", path: "/page-two" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://api.crowdin.test/api/v2/projects/1/directories?limit=500&offset=0&branchId=10",
      expect.anything(),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://api.crowdin.test/api/v2/projects/1/directories?limit=500&offset=500&branchId=10",
      expect.anything(),
    );
  });

  it("lists files with pagination across offset pages", async () => {
    const fetchMock = vi.fn(async (url) => {
      const path = String(url);
      if (path.includes("offset=0")) {
        return new Response(
          JSON.stringify({
            data: Array.from({ length: 500 }, (_, index) => ({
              data: {
                id: index + 1,
                branchId: 10,
                directoryId: 2,
                name: `file-${index + 1}.json`,
                title: null,
                type: "json",
                path: `/locales/en/file-${index + 1}.json`,
                status: "active",
                revisionId: 1,
              },
            })),
            pagination: { offset: 0, limit: 500 },
          }),
          { status: 200 },
        );
      }

      if (path.includes("offset=500")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                data: {
                  id: 501,
                  branchId: 10,
                  directoryId: 2,
                  name: "page-two.json",
                  title: "Page Two",
                  type: "json",
                  path: "/locales/en/page-two.json",
                  status: "active",
                  revisionId: 2,
                },
              },
            ],
            pagination: { offset: 500, limit: 500 },
          }),
          { status: 200 },
        );
      }

      throw new Error(`unexpected files url ${path}`);
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const files = await client.listFiles(1, 10, 2);

    expect(files).toHaveLength(501);
    expect(files[500]).toMatchObject({
      id: 501,
      name: "page-two.json",
      path: "/locales/en/page-two.json",
      revisionId: 2,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/\/projects\/1\/files\?.*offset=0.*branchId=10.*directoryId=2/),
      expect.anything(),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      expect.stringMatching(/\/projects\/1\/files\?.*offset=500/),
      expect.anything(),
    );
  });

  it("lists file revisions", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          data: [
            {
              data: {
                id: 50,
                fileId: 101,
                projectId: 1,
                info: {
                  sourceLanguageId: "en",
                  addedStrings: 2,
                  removedStrings: 0,
                  updatedStrings: 1,
                },
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const revisions = await client.listFileRevisions(1, 101);

    expect(revisions).toHaveLength(1);
    expect(revisions[0]).toMatchObject({ id: 50, fileId: 101, info: { addedStrings: 2 } });
  });

  it("gets a source file download link", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          data: {
            url: "https://downloads.crowdin.test/source.json",
            expireIn: "2026-06-03T00:00:00+00:00",
          },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const downloadLink = await client.downloadFile(1, 101);

    expect(downloadLink).toMatchObject({
      url: "https://downloads.crowdin.test/source.json",
      expireIn: "2026-06-03T00:00:00+00:00",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.crowdin.test/api/v2/projects/1/files/101/download",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("lists source strings by fileId", async () => {
    const fetchMock = vi.fn(async (url) => {
      expect(String(url)).toContain("/projects/1/strings?");
      expect(String(url)).toContain("fileId=101");
      expect(String(url)).not.toContain("stringIds=");
      return new Response(
        JSON.stringify({
          data: [
            {
              data: {
                id: 1001,
                projectId: 1,
                fileId: 101,
                branchId: 10,
                directoryId: 2,
                identifier: "hello",
                text: "Hello",
                type: "text",
                context: null,
                isHidden: false,
                labelIds: null,
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const strings = await client.listSourceStrings(1, { fileId: 101 });

    expect(strings).toHaveLength(1);
    expect(strings[0]).toMatchObject({
      id: 1001,
      identifier: "hello",
      fileId: 101,
      isHidden: false,
    });
  });

  it("batch-hides source strings with JSON Patch replace on isHidden", async () => {
    const fetchMock = vi.fn(async (url, init) => {
      expect(String(url)).toBe("https://api.crowdin.test/api/v2/projects/1/strings");
      expect(init?.method).toBe("PATCH");
      expect(JSON.parse(String(init?.body))).toEqual([
        { op: "replace", path: "/1001/isHidden", value: true },
        { op: "replace", path: "/1002/isHidden", value: true },
      ]);
      return new Response(
        JSON.stringify({
          data: [
            {
              data: {
                id: 1001,
                projectId: 1,
                fileId: 101,
                identifier: "hello",
                text: "Hello",
                type: "text",
                context: null,
                isHidden: true,
                labelIds: null,
              },
            },
            {
              data: {
                id: 1002,
                projectId: 1,
                fileId: 101,
                identifier: "bye",
                text: "Bye",
                type: "text",
                context: null,
                isHidden: true,
                labelIds: null,
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const strings = await client.batchSetSourceStringsHidden(1, [1001, 1002, 1001], true);

    expect(strings).toHaveLength(2);
    expect(strings.map((string) => string.isHidden)).toEqual([true, true]);
  });

  it("chunks source-string batch patches at the Crowdin limit", async () => {
    const patchBodies: unknown[] = [];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (typeof init?.body === "string") {
        patchBodies.push(JSON.parse(init.body));
      }
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    });

    const client = createClient(fetchMock as unknown as typeof fetch);
    const stringIds = Array.from(
      { length: CROWDIN_SOURCE_STRING_BATCH_PATCH_LIMIT + 1 },
      (_, index) => index + 1,
    );

    await client.batchSetSourceStringsHidden(1, stringIds, false);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(patchBodies[0]).toHaveLength(CROWDIN_SOURCE_STRING_BATCH_PATCH_LIMIT);
    expect(patchBodies[1]).toEqual([{ op: "replace", path: "/501/isHidden", value: false }]);
  });

  it("lists source strings by taskId", async () => {
    const fetchMock = vi.fn(async (url) => {
      expect(String(url)).toContain("/projects/1/strings?");
      expect(String(url)).toContain("taskId=9");
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    await client.listSourceStrings(1, { taskId: 9 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gets a source string by numeric id", async () => {
    const fetchMock = vi.fn(async (url) => {
      expect(String(url)).toBe("https://api.crowdin.test/api/v2/projects/1/strings/1001");
      return new Response(
        JSON.stringify({
          data: {
            id: 1001,
            projectId: 1,
            fileId: 101,
            branchId: null,
            directoryId: null,
            identifier: "hello",
            text: "Hello",
            type: "text",
            context: null,
            labelIds: null,
          },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const string = await client.getSourceString(1, 1001);

    expect(string).toMatchObject({ id: 1001, identifier: "hello", fileId: 101 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns null when a source string id is not found", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ errors: [] }), { status: 404 }),
    ) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    await expect(client.getSourceString(1, 9999)).resolves.toBeNull();
  });

  it("gets multiple source strings by numeric id", async () => {
    const fetchMock = vi.fn(async (url) => {
      const path = String(url);
      if (path.endsWith("/strings/1001")) {
        return new Response(
          JSON.stringify({
            data: {
              id: 1001,
              projectId: 1,
              fileId: 101,
              branchId: null,
              directoryId: null,
              identifier: "hello",
              text: "Hello",
              type: "text",
              context: null,
              labelIds: null,
            },
          }),
          { status: 200 },
        );
      }
      if (path.endsWith("/strings/1002")) {
        return new Response(
          JSON.stringify({
            data: {
              id: 1002,
              projectId: 1,
              fileId: 101,
              branchId: null,
              directoryId: null,
              identifier: "world",
              text: "World",
              type: "text",
              context: null,
              labelIds: null,
            },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ errors: [] }), { status: 404 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const strings = await client.getSourceStringsByIds(1, [1001, 1002, 9999]);

    expect(strings.map((entry) => entry.id)).toEqual([1001, 1002]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("lists source strings by croql", async () => {
    const fetchMock = vi.fn(async (url) => {
      expect(String(url)).toContain("croql=identifier+%3D+%22hello%22");
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    await client.listSourceStrings(1, { croql: 'identifier = "hello"' });

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("lists source string pages without exceeding Crowdin max limit", async () => {
    const fetchMock = vi.fn(async (url) => {
      const path = String(url);
      expect(path).toContain("/projects/902807/strings?");
      expect(path).toContain("limit=500");
      expect(path).not.toContain("limit=501");
      expect(path).toContain("fileId=2");
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const page = await client.listSourceStringsPage(902807, {
      fileId: 2,
      offset: 0,
      limit: 500,
    });

    expect(page).toMatchObject({ strings: [], offset: 0, limit: 500, hasMore: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("lists string comments for strings without languageId", async () => {
    const fetchMock = vi.fn(async (url) => {
      const path = String(url);
      expect(path).toContain("/projects/1/comments?stringId=1001&type=comment");
      expect(path).not.toContain("languageId=");
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    await client.listStringCommentsForStrings(1, [1001], { type: "comment" });
  });

  it("lists string comments scoped to targetLanguageId", async () => {
    const fetchMock = vi.fn(async (url) => {
      const path = String(url);
      expect(path).toContain("/projects/1/comments?");
      expect(path).toContain("stringId=1001");
      expect(path).toContain("type=issue");
      expect(path).toContain("targetLanguageId=fr");
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    await client.listStringComments(1, {
      stringId: 1001,
      type: "issue",
      issueStatus: "unresolved",
      targetLanguageId: "fr",
    });
  });

  it("lists translation approvals with fileId and languageId", async () => {
    const fetchMock = vi.fn(async (url) => {
      const path = String(url);
      expect(path).toContain("/projects/1/approvals?");
      expect(path).toContain("languageId=fr");
      expect(path).toContain("fileId=101");
      expect(path).not.toContain("stringIds=");
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    await client.listTranslationApprovals(1, "fr", { fileId: 101 });
  });

  it("scopes translation approvals to source string files", async () => {
    const fetchMock = vi.fn(async (url) => {
      const path = String(url);
      expect(path).toContain("languageId=fr");
      expect(path).toContain("fileId=101");
      return new Response(
        JSON.stringify({
          data: [{ data: { id: 1, translationId: 9001, stringId: 1001, languageId: "fr" } }],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const approvals = await client.listTranslationApprovalsForSourceStrings(1, "fr", [
      { id: 1001, fileId: 101 },
    ]);

    expect(approvals).toHaveLength(1);
    expect(approvals[0]?.translationId).toBe(9001);
  });

  it("skips translation approvals when there are no source strings", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const approvals = await client.listTranslationApprovalsForSourceStrings(1, "fr", []);

    expect(approvals).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lists tasks with live list defaults", async () => {
    const fetchMock = vi.fn(async (url) => {
      const path = String(url);
      expect(path).toContain("/projects/1/tasks?");
      expect(path).toContain("limit=50");
      expect(path).toContain("orderBy=createdAt%20desc");

      return new Response(
        JSON.stringify({
          data: [
            {
              data: {
                id: 2001,
                projectId: 1,
                type: 0,
                status: "in_progress",
                title: "French translations",
                description: "Translate homepage",
                languageId: "fr",
                fileIds: [101],
                assignees: [{ id: 1, username: "translator1" }],
                deadline: "2026-06-01T00:00:00Z",
                webUrl: "https://crowdin.com/project/1/tasks/2001",
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const tasks = await client.listTasks(1);

    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({
      id: 2001,
      title: "French translations",
      status: "in_progress",
    });
  });

  it("paginates project tasks when fetchAll is true", async () => {
    const fetchMock = vi.fn(async (url) => {
      const requestUrl = new URL(String(url));
      const offset = requestUrl.searchParams.get("offset");

      expect(requestUrl.pathname).toBe("/api/v2/projects/1/tasks");
      expect(requestUrl.searchParams.get("limit")).toBe("500");
      expect(requestUrl.searchParams.get("orderBy")).toBeNull();

      if (offset === "0") {
        return new Response(
          JSON.stringify({
            data: Array.from({ length: 500 }, (_, index) => createTaskPayload(index + 1)),
          }),
          { status: 200 },
        );
      }

      expect(offset).toBe("500");
      return new Response(JSON.stringify({ data: [createTaskPayload(501)] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const tasks = await client.listTasks(1, { fetchAll: true });

    expect(tasks).toHaveLength(501);
    expect(tasks[0]?.id).toBe(1);
    expect(tasks.at(-1)?.id).toBe(501);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("supports ordering project tasks by updatedAt", async () => {
    const fetchMock = vi.fn(async (url) => {
      const requestUrl = new URL(String(url));
      expect(requestUrl.pathname).toBe("/api/v2/projects/1/tasks");
      expect(requestUrl.searchParams.get("orderBy")).toBe("updatedAt desc");

      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    await client.listTasks(1, { orderBy: "updatedAt desc" });
  });

  it("filters project tasks by status", async () => {
    const fetchMock = vi.fn(async (url) => {
      const requestUrl = new URL(String(url));
      expect(requestUrl.searchParams.get("status")).toBe("todo,in_progress");

      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    await client.listTasks(1, { statuses: ["todo", "in_progress"] });
  });

  it("lists user tasks with live list defaults", async () => {
    const fetchMock = vi.fn(async (url) => {
      const path = String(url);
      expect(path).toContain("/user/tasks?");
      expect(path).toContain("projectId=1");
      expect(path).toContain("limit=50");
      expect(path).toContain("orderBy=createdAt%20desc");

      return new Response(
        JSON.stringify({
          data: [
            {
              data: {
                id: 3001,
                projectId: 1,
                type: 0,
                status: "todo",
                title: "Assigned task",
                description: null,
                languageId: "de",
                fileIds: [],
                assignees: [{ id: 2, username: "me" }],
                deadline: null,
                webUrl: "https://crowdin.com/project/1/tasks/3001",
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const tasks = await client.listUserTasks({ projectId: 1 });

    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({
      id: 3001,
      projectId: 1,
      title: "Assigned task",
    });
  });

  it("paginates user tasks when fetchAll is true", async () => {
    const fetchMock = vi.fn(async (url) => {
      const requestUrl = new URL(String(url));
      const offset = requestUrl.searchParams.get("offset");

      expect(requestUrl.pathname).toBe("/api/v2/user/tasks");
      expect(requestUrl.searchParams.get("projectId")).toBe("1");
      expect(requestUrl.searchParams.get("limit")).toBe("500");
      expect(requestUrl.searchParams.get("orderBy")).toBeNull();

      if (offset === "0") {
        return new Response(
          JSON.stringify({
            data: Array.from({ length: 500 }, (_, index) => createTaskPayload(index + 1)),
          }),
          { status: 200 },
        );
      }

      expect(offset).toBe("500");
      return new Response(JSON.stringify({ data: [createTaskPayload(501)] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const tasks = await client.listUserTasks({ projectId: 1, fetchAll: true });

    expect(tasks).toHaveLength(501);
    expect(tasks[0]?.id).toBe(1);
    expect(tasks.at(-1)?.id).toBe(501);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gets a task and uploads translations through storage", async () => {
    const fetchMock = vi.fn(async (url, init) => {
      const path = String(url);

      if (path.endsWith("/projects/1/tasks/9")) {
        return new Response(
          JSON.stringify({
            data: {
              id: 9,
              projectId: 1,
              type: 0,
              status: "todo",
              title: "Task",
              description: null,
              targetLanguageId: "fr",
              languageId: "fr",
              fileIds: [101],
              webUrl: "https://crowdin.com/project/1/tasks/9",
            },
          }),
          { status: 200 },
        );
      }

      if (path.endsWith("/storages")) {
        return new Response(JSON.stringify({ data: { id: 12, fileName: "fr.json" } }), {
          status: 201,
        });
      }

      if (path.endsWith("/projects/1/translations/fr") && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            data: { projectId: 1, storageId: 12, languageId: "fr", fileId: 101 },
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const task = await client.getTask(1, 9);
    expect(task.targetLanguageId).toBe("fr");

    const storage = await client.addStorage({
      fileName: "fr.json",
      content: new TextEncoder().encode('{"hello":"Bonjour"}'),
      contentType: "application/json",
    });
    expect(storage.id).toBe(12);

    const upload = await client.uploadTranslations(1, "fr", {
      storageId: storage.id,
      fileId: 101,
    });
    expect(upload.fileId).toBe(101);
  });

  it("adds and replaces approved string translations", async () => {
    const fetchMock = vi.fn(async (url, init) => {
      const path = String(url);

      if (path.endsWith("/projects/1/translations") && init?.method === "POST") {
        expect(JSON.parse(String(init.body))).toEqual({
          stringId: 1001,
          languageId: "fr",
          text: "Bonjour",
        });
        return new Response(
          JSON.stringify({
            data: {
              id: 9001,
              stringId: 1001,
              languageId: "fr",
              text: "Bonjour",
              createdAt: "2026-06-08T00:00:00Z",
            },
          }),
          { status: 200 },
        );
      }

      if (path.endsWith("/projects/1/translations") && init?.method === "PATCH") {
        expect(JSON.parse(String(init.body))).toEqual([
          { op: "remove", path: "/9001" },
          {
            op: "add",
            path: "/-",
            value: {
              stringId: 1001,
              languageId: "fr",
              text: "Salut",
            },
          },
        ]);
        return new Response(
          JSON.stringify({
            data: [
              {
                data: {
                  id: 9001,
                  stringId: 1001,
                  languageId: "fr",
                  text: "Salut",
                  createdAt: "2026-06-08T00:01:00Z",
                },
              },
            ],
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const added = await client.addTranslation(1, {
      stringId: 1001,
      languageId: "fr",
      text: "Bonjour",
    });
    const replaced = await client.replaceApprovedTranslation(1, {
      translationId: 9001,
      stringId: 1001,
      languageId: "fr",
      text: "Salut",
    });

    expect(added).toMatchObject({ id: 9001, text: "Bonjour" });
    expect(replaced).toMatchObject({ id: 9001, text: "Salut" });
  });

  it("fails approved translation replacements when Crowdin returns no added item", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ data: [] }), { status: 200 }),
    );
    const client = createClient(fetchMock as unknown as typeof fetch);

    await expect(
      client.replaceApprovedTranslation(1, {
        translationId: 9001,
        stringId: 1001,
        languageId: "fr",
        text: "Salut",
      }),
    ).rejects.toMatchObject({
      name: "CrowdinApiError",
      status: 502,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("updates unapproved string translations", async () => {
    const fetchMock = vi.fn(async (url, init) => {
      const path = String(url);

      if (path.endsWith("/projects/1/translations") && init?.method === "POST") {
        return new Response(
          JSON.stringify({
            data: {
              id: 9001,
              stringId: 1001,
              languageId: "fr",
              text: "Bonjour",
              createdAt: "2026-06-08T00:00:00Z",
            },
          }),
          { status: 200 },
        );
      }

      if (path.endsWith("/projects/1/translations") && init?.method === "PATCH") {
        expect(JSON.parse(String(init.body))).toEqual([
          { op: "replace", path: "/9001", value: { text: "Salut" } },
        ]);
        return new Response(
          JSON.stringify({
            data: [
              {
                data: {
                  id: 9001,
                  stringId: 1001,
                  languageId: "fr",
                  text: "Salut",
                  createdAt: "2026-06-08T00:01:00Z",
                },
              },
            ],
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const added = await client.addTranslation(1, {
      stringId: 1001,
      languageId: "fr",
      text: "Bonjour",
    });
    const updated = await client.updateTranslation(1, 9001, "Salut");

    expect(added).toMatchObject({ id: 9001, text: "Bonjour" });
    expect(updated).toMatchObject({ id: 9001, text: "Salut" });
  });

  it("fails translation updates when Crowdin returns no updated item", async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ data: [] }), { status: 200 }),
    );
    const client = createClient(fetchMock as unknown as typeof fetch);

    await expect(client.updateTranslation(1, 9001, "Salut")).rejects.toMatchObject({
      name: "CrowdinApiError",
      status: 502,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("removes translations with DELETE", async () => {
    const fetchMock = vi.fn(
      async () => new Response(null, { status: 204 }),
    ) as unknown as typeof fetch;
    const client = createClient(fetchMock);

    await client.removeTranslation(1, 9001);

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.crowdin.test/api/v2/projects/1/translations/9001",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("removes translation approvals with DELETE", async () => {
    const fetchMock = vi.fn(
      async () => new Response(null, { status: 204 }),
    ) as unknown as typeof fetch;
    const client = createClient(fetchMock);

    await client.removeTranslationApproval(1, 7001);

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.crowdin.test/api/v2/projects/1/approvals/7001",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("fails approved translation replacements when response text does not match", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            data: [
              {
                data: {
                  id: 9001,
                  stringId: 1001,
                  languageId: "fr",
                  text: "Different text",
                  createdAt: "2026-06-08T00:01:00Z",
                },
              },
            ],
          }),
          { status: 200 },
        ),
    );
    const client = createClient(fetchMock as unknown as typeof fetch);

    await expect(
      client.replaceApprovedTranslation(1, {
        translationId: 9001,
        stringId: 1001,
        languageId: "fr",
        text: "Salut",
      }),
    ).rejects.toMatchObject({
      name: "CrowdinApiError",
      status: 502,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("lists glossaries and translation memories with pagination", async () => {
    const fetchMock = vi.fn(async (url) => {
      const path = String(url);

      if (path.includes("/glossaries?")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                data: {
                  id: 7,
                  name: "Product glossary",
                  description: null,
                  languageId: "en",
                  languageIds: ["en", "fr"],
                  terms: 12,
                  projectIds: [42],
                  defaultProjectIds: [],
                  webUrl: "https://crowdin.com/glossary/7",
                },
              },
            ],
          }),
          { status: 200 },
        );
      }

      if (path.includes("/tms?")) {
        return new Response(
          JSON.stringify({
            data: [
              {
                data: {
                  id: 9,
                  name: "Product TM",
                  description: null,
                  languageId: "en",
                  languageIds: ["en", "fr"],
                  segmentsCount: 100,
                  projectIds: [42],
                  defaultProjectIds: [],
                  webUrl: "https://crowdin.com/tm/9",
                },
              },
            ],
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const glossaries = await client.listGlossaries();
    const memories = await client.listTranslationMemories();

    expect(glossaries).toHaveLength(1);
    expect(glossaries[0]?.projectIds).toEqual([42]);
    expect(memories).toHaveLength(1);
    expect(memories[0]?.segmentsCount).toBe(100);
  });

  it("loads a translation memory and patches a segment with RFC 6902 operations", async () => {
    const fetchMock = vi.fn(async (url, init) => {
      const path = String(url);
      if (path.endsWith("/tms/9") && (!init || init.method === "GET")) {
        return new Response(
          JSON.stringify({
            data: {
              id: 9,
              name: "Product TM",
              description: null,
              languageId: "en",
              languageIds: ["en", "fr"],
              segmentsCount: 100,
              projectIds: [42],
              defaultProjectIds: [],
              webUrl: "https://crowdin.com/tm/9",
            },
          }),
          { status: 200 },
        );
      }

      if (path.endsWith("/tms/9/segments/4") && init?.method === "PATCH") {
        expect(JSON.parse(String(init.body))).toEqual([
          { op: "replace", path: "/records/12/text", value: "Bonjour !" },
          { op: "remove", path: "/records/13" },
        ]);
        return new Response(
          JSON.stringify({
            data: {
              id: 4,
              records: [{ id: 12, languageId: "fr", text: "Bonjour !" }],
            },
          }),
          { status: 200 },
        );
      }

      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    await expect(client.getTranslationMemory(9)).resolves.toMatchObject({
      id: 9,
      projectIds: [42],
    });
    await expect(
      client.updateTranslationMemorySegment(9, 4, [
        { op: "replace", path: "/records/12/text", value: "Bonjour !" },
        { op: "remove", path: "/records/13" },
      ]),
    ).resolves.toMatchObject({
      id: 4,
      records: [{ id: 12, languageId: "fr", text: "Bonjour !" }],
    });
    await expect(client.deleteTranslationMemorySegment(9, 4)).resolves.toBeUndefined();
  });

  it("builds Crowdin TM segment JSON Patch operations", () => {
    expect(crowdinTmSegmentReplaceTextOperation(12, "Bonjour !")).toEqual({
      op: "replace",
      path: "/records/12/text",
      value: "Bonjour !",
    });
    expect(crowdinTmSegmentRemoveRecordOperation(13)).toEqual({
      op: "remove",
      path: "/records/13",
    });
  });

  it("passes glossary pagination, ordering, user, and filter parameters", async () => {
    let requestedUrl = "";
    const fetchMock = vi.fn(async (url) => {
      requestedUrl = String(url);
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const page = await client.listGlossariesPage({
      limit: 25,
      offset: 50,
      orderBy: "createdAt desc,name",
      userId: 9920,
      filter: "string",
    });

    const query = new URL(requestedUrl).searchParams;
    expect(query.get("limit")).toBe("25");
    expect(query.get("offset")).toBe("50");
    expect(query.get("orderBy")).toBe("createdAt desc,name");
    expect(query.get("userId")).toBe("9920");
    expect(query.get("filter")).toBe("string");
    expect(page).toMatchObject({ offset: 50, limit: 25, hasMore: false, glossaries: [] });
  });

  it("lists project language progress", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          data: [
            {
              data: {
                languageId: "fr",
                words: { total: 100, translated: 80, approved: 60 },
                phrases: { total: 50, translated: 40, approved: 30 },
                translationProgress: 80,
                approvalProgress: 60,
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const progress = await client.listProjectLanguageProgress(1);

    expect(progress).toHaveLength(1);
    expect(progress[0]).toMatchObject({
      languageId: "fr",
      translationProgress: 80,
      approvalProgress: 60,
    });
  });

  it("lists file language progress with language filter", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toContain("/projects/1/files/9/languages/progress");
      expect(url).toContain("languageIds=fr");

      return new Response(
        JSON.stringify({
          data: [
            {
              data: {
                languageId: "fr",
                words: { total: 20, translated: 10, approved: 5 },
                phrases: { total: 10, translated: 5, approved: 2 },
                translationProgress: 50,
                approvalProgress: 25,
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const progress = await client.listFileLanguageProgress(1, 9, { languageIds: ["fr"] });

    expect(progress[0]?.languageId).toBe("fr");
    expect(progress[0]?.translationProgress).toBe(50);
  });

  it("lists per-file progress for one language and drops non-file rows", async () => {
    const counts = {
      words: { total: 20, translated: 10, approved: 5 },
      phrases: { total: 10, translated: 5, approved: 2 },
      translationProgress: 50,
      approvalProgress: 25,
    };
    const fetchMock = vi.fn(async (url: string) => {
      expect(url).toContain("/projects/1/languages/es-ES/progress");

      return new Response(
        JSON.stringify({
          data: [{ data: { fileId: 9, ...counts } }, { data: { branchId: 3, ...counts } }],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const progress = await client.listLanguageFileProgress(1, "es-ES");

    expect(progress).toEqual([{ fileId: 9, ...counts }]);
  });

  it("editTaskFields rejects non-canonical Crowdin assignee ids", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify(createTaskPayload(9)), { status: 200 });
    }) as unknown as typeof fetch;
    const client = createClient(fetchMock);

    await expect(client.editTaskFields(1, 9, { assigneeExternalUserIds: ["abc"] })).rejects.toThrow(
      "invalid_crowdin_assignee_id",
    );
    await expect(client.editTaskFields(1, 9, { assigneeExternalUserIds: ["01"] })).rejects.toThrow(
      "invalid_crowdin_assignee_id",
    );
    await expect(client.editTaskFields(1, 9, { assigneeExternalUserIds: ["0"] })).rejects.toThrow(
      "invalid_crowdin_assignee_id",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("editTaskFields patches canonical Crowdin assignee ids", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify(createTaskPayload(9)), { status: 200 });
    }) as unknown as typeof fetch;
    const client = createClient(fetchMock);

    await client.editTaskFields(1, 9, { assigneeExternalUserIds: ["12", "34"] });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.crowdin.test/api/v2/projects/1/tasks/9",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify([
          {
            op: "replace",
            path: "/assignees",
            value: [{ id: 12 }, { id: 34 }],
          },
        ]),
      }),
    );
  });

  it("editTaskFields patches the deadline", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify(createTaskPayload(9)), { status: 200 });
    }) as unknown as typeof fetch;
    const client = createClient(fetchMock);

    await client.editTaskFields(1, 9, { deadline: "2026-12-31T23:59:59.000Z" });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.crowdin.test/api/v2/projects/1/tasks/9",
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify([
          { op: "replace", path: "/deadline", value: "2026-12-31T23:59:59.000Z" },
        ]),
      }),
    );
  });

  it("logs each API request with method and endpoint", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          data: {
            id: 1,
            username: "tester",
            email: "tester@example.com",
            fullName: "Tester",
          },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    await client.getAuthenticatedUser();

    expect(infoMock).toHaveBeenCalledWith(
      {
        method: "GET",
        endpoint: "https://api.crowdin.test/api/v2/user",
      },
      "Crowdin API request",
    );
  });

  it("uses globalThis.fetch when fetchFn is omitted", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          data: {
            id: 1,
            username: "tester",
            email: "tester@example.com",
            fullName: "Tester",
          },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock;

    try {
      const client = new CrowdinApiClient({
        token: "test-token",
        baseUrl: "https://api.crowdin.test/api/v2",
      });
      await client.getAuthenticatedUser();
    } finally {
      globalThis.fetch = originalFetch;
    }

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.crowdin.test/api/v2/user",
      expect.objectContaining({ method: "GET", redirect: "error" }),
    );
  });

  it("lists AI prompts from /ai/prompts on enterprise hosts", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          data: [
            {
              data: {
                id: 7,
                name: "Brand voice",
                action: "assist",
                isEnabled: true,
                enabledProjectIds: [42],
                config: { prompt: "Use sentence case." },
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;

    const client = createClient(fetchMock);
    const prompts = await client.listAiPrompts({ projectId: 42, action: "assist" });

    expect(prompts).toEqual([
      {
        id: 7,
        name: "Brand voice",
        action: "assist",
        isEnabled: true,
        enabledProjectIds: [42],
        config: { prompt: "Use sentence case." },
      },
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.crowdin.test/api/v2/ai/prompts?projectId=42&action=assist&limit=500&offset=0",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("passes the client abort signal to fetches", async () => {
    const abortSignal = new AbortController().signal;
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = new CrowdinApiClient({
      token: "test-token",
      baseUrl: "https://api.crowdin.test/api/v2",
      fetchFn: fetchMock,
      signal: abortSignal,
    });
    await client.listAiPrompts({ projectId: 42 });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.crowdin.test/api/v2/ai/prompts?projectId=42&limit=500&offset=0",
      expect.objectContaining({ method: "GET", redirect: "error", signal: abortSignal }),
    );
  });

  it("lists AI prompts from /users/{id}/ai/prompts on Crowdin.com", async () => {
    const fetchMock = vi.fn(async (url) => {
      const href = String(url);
      if (href.endsWith("/user")) {
        return new Response(
          JSON.stringify({
            data: {
              id: 99,
              username: "tester",
              email: "tester@example.com",
            },
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const client = new CrowdinApiClient({
      token: "test-token",
      baseUrl: "https://api.crowdin.com/api/v2",
      fetchFn: fetchMock,
    });
    await client.listAiPrompts({ projectId: 42 });

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "https://api.crowdin.com/api/v2/user",
      expect.objectContaining({ method: "GET" }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://api.crowdin.com/api/v2/users/99/ai/prompts?projectId=42&limit=500&offset=0",
      expect.objectContaining({ method: "GET" }),
    );
  });
});

describe("extractCrowdinApiErrorSummary", () => {
  it("returns null for non-object bodies", () => {
    expect(extractCrowdinApiErrorSummary(null)).toBeNull();
    expect(extractCrowdinApiErrorSummary("oops")).toBeNull();
    expect(extractCrowdinApiErrorSummary([1, 2])).toBeNull();
  });

  it("extracts top-level error code and message", () => {
    expect(extractCrowdinApiErrorSummary({ error: { message: "Forbidden", code: 403 } })).toEqual({
      code: 403,
      message: "Forbidden",
    });
  });

  it("extracts JSON Patch error entries with codes", () => {
    expect(
      extractCrowdinApiErrorSummary({
        errors: [
          {
            index: 0,
            errors: [
              {
                error: {
                  key: "value",
                  errors: [{ code: "validation_error", message: "Invalid request parameters" }],
                },
              },
            ],
          },
        ],
      }),
    ).toEqual({
      errors: [{ index: 0, code: "validation_error", message: "Invalid request parameters" }],
    });
  });

  it("extracts direct nested validation errors", () => {
    expect(
      extractCrowdinApiErrorSummary({
        errors: [
          {
            error: {
              key: "text",
              errors: [{ code: "notUnique", message: "The term must be unique" }],
            },
          },
        ],
      }),
    ).toEqual({
      errors: [{ code: "notUnique", message: "The term must be unique" }],
    });
  });

  it("truncates long messages and ignores non-string codes", () => {
    const summary = extractCrowdinApiErrorSummary({
      error: { message: "x".repeat(500), code: null },
    });
    expect(summary).toEqual({ message: "x".repeat(200) });
  });
});
