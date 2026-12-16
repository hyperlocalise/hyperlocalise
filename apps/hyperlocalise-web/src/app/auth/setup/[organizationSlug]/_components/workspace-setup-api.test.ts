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
import { createIntl } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";

import { createWorkspaceSetupApi } from "./workspace-setup-api";

const PROJECT = { id: "p1", name: "Web app", sourceLocale: "en-US", targetLocales: ["fr-FR"] };
const SIGNED_UPLOAD = { url: "https://uploads.test/put", method: "PUT", headers: {} };

function mockClient() {
  const glossary = {
    create: vi.fn(async () => ({ glossary: { id: "g1" } })),
    importUpload: vi.fn(async () => ({ reportId: "r1", upload: SIGNED_UPLOAD })),
    importFinalize: vi.fn(async () => ({})),
  };
  const memory = {
    create: vi.fn(async () => ({ memory: { id: "m1" } })),
    projects: { attach: vi.fn(async () => ({})) },
    entries: {
      createImportUpload: vi.fn(async () => ({ attemptId: "a1", upload: SIGNED_UPLOAD })),
      queueImport: vi.fn(async () => ({})),
      cancelImport: vi.fn(async () => ({})),
    },
  };
  return { glossary, memory, client: { glossary, memory } as unknown as GoSvcClient };
}

function setup() {
  const mocks = mockClient();
  const api = createWorkspaceSetupApi({
    client: mocks.client,
    intl: createIntl({ locale: "en", messages: {} }),
    organizationSlug: "acme",
  });
  return { api, ...mocks };
}

/** The first signed PUT fails, later ones succeed. */
function stubFlakyUpload() {
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValue(new Response(null, { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createWorkspaceSetupApi knowledge imports", () => {
  it("reuses the glossary it created when a failed import is retried", async () => {
    const { api, glossary } = setup();
    stubFlakyUpload();
    const file = new File(["source,target\nhi,salut"], "terms.csv", { type: "text/csv" });

    await expect(
      api.importKnowledge({ kind: "glossary", file, project: PROJECT }),
    ).rejects.toThrow();
    await api.importKnowledge({ kind: "glossary", file, project: PROJECT });

    expect(glossary.create).toHaveBeenCalledOnce();
    expect(glossary.importUpload).toHaveBeenCalledTimes(2);
    expect(glossary.importFinalize).toHaveBeenCalledOnce();
    expect(glossary.importFinalize).toHaveBeenCalledWith("acme", "g1", expect.anything());
  });

  it("reuses the memory it created and attached when a failed import is retried", async () => {
    const { api, memory } = setup();
    stubFlakyUpload();
    const file = new File(["source,target\nhi,salut"], "memory.csv", { type: "text/csv" });

    await expect(api.importKnowledge({ kind: "memory", file, project: PROJECT })).rejects.toThrow();
    await api.importKnowledge({ kind: "memory", file, project: PROJECT });

    expect(memory.create).toHaveBeenCalledOnce();
    expect(memory.projects.attach).toHaveBeenCalledOnce();
    expect(memory.entries.createImportUpload).toHaveBeenCalledTimes(2);
    expect(memory.entries.queueImport).toHaveBeenCalledOnce();
  });

  it("attaches a reused memory when attaching failed the first time", async () => {
    const { api, memory } = setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 200 })),
    );
    memory.projects.attach.mockRejectedValueOnce(new Error("503"));
    const file = new File(["source,target\nhi,salut"], "memory.csv", { type: "text/csv" });

    await expect(api.importKnowledge({ kind: "memory", file, project: PROJECT })).rejects.toThrow();
    await api.importKnowledge({ kind: "memory", file, project: PROJECT });

    expect(memory.create).toHaveBeenCalledOnce();
    expect(memory.projects.attach).toHaveBeenCalledTimes(2);
    expect(memory.entries.queueImport).toHaveBeenCalledOnce();
  });
});
