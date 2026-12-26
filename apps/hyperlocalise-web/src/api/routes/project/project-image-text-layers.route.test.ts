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
import { Hono } from "hono";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { AuthVariables } from "@/api/auth/workos";
import { createMemoryFileStorageAdapter } from "@/lib/file-storage/memory";
import { ok } from "@/lib/primitives/result/results";

const mocks = vi.hoisted(() => ({ rows: vi.fn(), updated: vi.fn(), extractImageText: vi.fn() }));

vi.mock("@/lib/database/client", async () => ({
  schema: await import("@/lib/database/schema"),
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: mocks.rows }) }) }),
    update: () => ({ set: () => ({ where: () => ({ returning: mocks.updated }) }) }),
  },
}));
vi.mock("@/api/auth/team-access", () => ({
  canAccessStoredFile: async () => true,
  resolveCallerProjectAccessLevel: async () => ({ kind: "full" }),
}));
vi.mock("@/api/billing/ai-features-response", () => ({
  rejectIfAiFeaturesUnavailable: async () => null,
}));
vi.mock("@/lib/agents/image-text-extraction", () => ({
  extractImageText: mocks.extractImageText,
}));
vi.mock("./project.shared", () => ({
  getOwnedProject: async () => ({ id: "project_1" }),
  projectNotFoundResponse: vi.fn(),
  projectForbiddenResponse: vi.fn(),
}));

import { createProjectImageTextLayerRoutes } from "./project-image-text-layers.route";

const file = {
  id: "file_1",
  organizationId: "org_1",
  projectId: "project_1",
  storageProvider: "primary",
  storageKey: "organizations/org_1/projects/project_1/files/file_1/hero.png",
  contentType: "image/png",
  byteSize: 3,
  sha256: "abc",
  metadata: {},
};

function extractText(adapter: ReturnType<typeof createMemoryFileStorageAdapter>) {
  const app = new Hono<{ Variables: AuthVariables }>()
    .use(async (c, next) => {
      c.set("auth", {
        organization: { localOrganizationId: "org_1" },
        membership: { role: "admin" },
      } as unknown as AuthVariables["auth"]);
      await next();
    })
    .route(
      "/projects/:projectId/files/:fileId/text-layers",
      createProjectImageTextLayerRoutes({ fileStorageAdapter: adapter }),
    );
  return app.request("/projects/project_1/files/file_1/text-layers", { method: "POST" });
}

beforeEach(() => {
  mocks.rows.mockReset().mockResolvedValue([file]);
  mocks.updated.mockReset().mockResolvedValue([{ id: "file_1" }]);
  mocks.extractImageText.mockReset().mockResolvedValue(ok([]));
});

describe("project image text layers", () => {
  it("extracts text from the stored image's bytes", async () => {
    const adapter = createMemoryFileStorageAdapter();
    await adapter.put({
      key: file.storageKey,
      body: Buffer.from("png"),
      contentType: file.contentType,
    });

    const response = await extractText(adapter);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      textLayers: { version: 1, sourceHash: "abc", regions: [] },
    });
    const [input] = mocks.extractImageText.mock.calls[0] as [{ content: Uint8Array }];
    expect(new TextDecoder().decode(input.content)).toBe("png");
  });

  it("answers 404 when the image's bytes are gone", async () => {
    const response = await extractText(createMemoryFileStorageAdapter());
    expect(response.status).toBe(404);
    expect(mocks.extractImageText).not.toHaveBeenCalled();
  });
});
