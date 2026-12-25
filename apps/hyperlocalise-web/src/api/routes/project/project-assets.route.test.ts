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

import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createApp } from "@/api/app";
import { eq } from "drizzle-orm";
import { extractImageText } from "@/lib/agents/image-text-extraction";
import { rejectIfAiFeaturesUnavailable } from "@/api/billing/ai-features-response";
import { err, ok } from "@/lib/primitives/result/results";
import { db, schema } from "@/lib/database/client";
import { createStoredFile } from "@/lib/file-storage/records";
import { readBoundedResponseBody } from "@/lib/security/public-http-fetch";
import { createMemoryFileStorageAdapter } from "../file/file.fixture";
import { createProjectTestFixture } from "./project.fixture";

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

vi.mock("@/lib/agents/image-text-extraction", () => ({ extractImageText: vi.fn() }));
vi.mock("@/lib/security/public-http-fetch", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/security/public-http-fetch")>();
  return {
    ...actual,
    readBoundedResponseBody: vi.fn(actual.readBoundedResponseBody),
  };
});
vi.mock("@/api/billing/ai-features-response", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/billing/ai-features-response")>()),
  rejectIfAiFeaturesUnavailable: vi.fn(async () => null),
}));

const fileStorageAdapter = createMemoryFileStorageAdapter();
const app = createApp({ fileStorageAdapter });
const projectFixture = createProjectTestFixture();
const { authHeadersFor, cleanup, createStoredProjectFixture, createWorkosIdentityForOrganization } =
  projectFixture;

/** Someone the project is shared with for French: they are not in the team that owns it. */
async function shareInFrench(
  { identity, organization, project }: Awaited<ReturnType<typeof createStoredProjectFixture>>,
  role: "viewer" | "translator" = "translator",
) {
  const person = createWorkosIdentityForOrganization(identity.organization, "translator");
  const headers = await authHeadersFor(person);
  await db.insert(schema.projectAccessGrants).values({
    organizationId: organization.id,
    projectId: project.id,
    userId: globalThis.__testApiAuthContext!.user.localUserId,
    role,
    locales: ["fr-FR"],
  });
  return headers;
}

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.clearAllMocks();
  await cleanup();
});

describe("project asset route", () => {
  it("serves stored file bytes inline for CAT image tags", async () => {
    const { identity, organization, user, project } = await createStoredProjectFixture();
    const headers = await authHeadersFor(identity);

    const imageBytes = Buffer.from("fake-png-bytes");
    const file = await createStoredFile({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
      role: "source",
      sourceKind: "repository_file",
      filename: "banner.png",
      contentType: "image/png",
      content: imageBytes,
      adapter: fileStorageAdapter,
    });

    const response = await app.request(
      `/api/orgs/${identity.organization.slug}/projects/${project.id}/assets/${file.id}`,
      {
        method: "GET",
        headers,
      },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("content-disposition")).toContain("inline");
    expect(response.headers.get("content-disposition")).toContain("banner.png");
    expect(response.headers.get("content-security-policy")).toContain("sandbox");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("cache-control")).toContain("private");
    expect(Buffer.from(await response.arrayBuffer()).toString()).toBe("fake-png-bytes");
  });

  it("sends the part of a video that the browser asks for", async () => {
    const { identity, organization, user, project } = await createStoredProjectFixture();
    const headers = await authHeadersFor(identity);
    const file = await createStoredFile({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: user.id,
      role: "source",
      sourceKind: "repository_file",
      filename: "tour.mp4",
      contentType: "video/mp4",
      content: Buffer.from("0123456789"),
      adapter: fileStorageAdapter,
    });
    const request = (range: string) =>
      app.request(
        `/api/orgs/${identity.organization.slug}/projects/${project.id}/assets/${file.id}`,
        { headers: { ...headers, Range: range } },
      );

    const part = await request("bytes=2-5");
    expect(part.status).toBe(206);
    expect(part.headers.get("accept-ranges")).toBe("bytes");
    expect(part.headers.get("content-range")).toBe("bytes 2-5/10");
    expect(part.headers.get("content-length")).toBe("4");
    expect(await part.text()).toBe("2345");
    expect((await request("bytes=10-")).status).toBe(416);
  });

  it("serves someone the project is shared with the source and their own languages", async () => {
    const fixture = await createStoredProjectFixture();
    const { identity, organization, project } = fixture;
    const headers = await shareInFrench(fixture, "viewer");
    const read = async (metadata: Record<string, unknown>) => {
      const file = await createStoredFile({
        organizationId: organization.id,
        projectId: project.id,
        role: "output",
        sourceKind: "job_output",
        filename: "banner.png",
        contentType: "image/png",
        content: Buffer.from("image"),
        adapter: fileStorageAdapter,
        metadata,
      });
      const response = await app.request(
        `/api/orgs/${identity.organization.slug}/projects/${project.id}/assets/${file.id}`,
        { headers },
      );
      return response.status;
    };

    expect(await read({})).toBe(200);
    expect(await read({ targetLocale: "fr-FR" })).toBe(200);
    expect(await read({ targetLocale: "de-DE" })).toBe(404);
  });
});

async function imageFixture() {
  const fixture = await createStoredProjectFixture();
  const file = await createStoredFile({
    organizationId: fixture.organization.id,
    projectId: fixture.project.id,
    createdByUserId: fixture.user.id,
    role: "source",
    sourceKind: "repository_file",
    filename: "hero.png",
    contentType: "image/png",
    content: Buffer.from("source-image"),
    adapter: fileStorageAdapter,
    metadata: { provenance: "keep-me" },
  });
  return {
    ...fixture,
    file,
    headers: await authHeadersFor(fixture.identity),
    path: `/api/orgs/${fixture.identity.organization.slug}/projects/${fixture.project.id}/assets/${file.id}/text-layers`,
  };
}
const extractedRegions = [
  {
    id: "headline",
    text: "A little closer",
    bounds: { x: 0.1, y: 0.2, width: 0.6, height: 0.2 },
    translations: {},
  },
];

describe("project image text layers", () => {
  it("extracts once, persists on the file, and rejects stale saves", async () => {
    const { path, headers, file } = await imageFixture();
    vi.mocked(extractImageText).mockResolvedValue(ok(extractedRegions));
    const empty = await app.request(path, { headers });
    expect(await empty.json()).toEqual({ textLayers: null });
    const extracted = await app.request(path, { method: "POST", headers });
    expect(extracted.status).toBe(200);
    const { textLayers } = await extracted.json();
    expect(textLayers.sourceHash).toBe(file.sha256);
    const repeated = await app.request(path, { method: "POST", headers });
    expect(repeated.status).toBe(200);
    expect(extractImageText).toHaveBeenCalledTimes(1);
    const edited = {
      ...textLayers,
      regions: [
        {
          ...textLayers.regions[0],
          translations: { fr: { text: "Plus près", instructions: "Friendly" } },
        },
      ],
    };
    const saved = await app.request(path, {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(edited),
    });
    expect(saved.status).toBe(200);
    const read = await app.request(path, { headers });
    expect((await read.json()).textLayers.regions[0].translations.fr.text).toBe("Plus près");
    const stale = await app.request(path, {
      method: "PATCH",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(edited),
    });
    expect(stale.status).toBe(409);
    const [stored] = await db
      .select()
      .from(schema.storedFiles)
      .where(eq(schema.storedFiles.id, file.id));
    expect(stored.metadata.provenance).toBe("keep-me");
  });
  it("does not expose another project's file", async () => {
    const source = await imageFixture();
    const other = await imageFixture();
    const path = other.path.replace(other.file.id, source.file.id);
    for (const method of ["GET", "POST", "PATCH"]) {
      const response = await app.request(path, { method, headers: other.headers });
      expect(response.status).toBe(404);
    }
    expect(extractImageText).not.toHaveBeenCalled();
  });
  it("does not extract when AI access is unavailable", async () => {
    const { path, headers } = await imageFixture();
    vi.mocked(rejectIfAiFeaturesUnavailable).mockResolvedValueOnce(
      Response.json({ error: "ai_features_required" }, { status: 403 }) as Awaited<
        ReturnType<typeof rejectIfAiFeaturesUnavailable>
      >,
    );
    const response = await app.request(path, { method: "POST", headers });
    expect(response.status).toBe(403);
    expect(extractImageText).not.toHaveBeenCalled();
  });
  it("rejects invalid regions and ignores old source hashes", async () => {
    const { path, headers, file } = await imageFixture();
    vi.mocked(extractImageText).mockResolvedValue(ok(extractedRegions));
    const response = await app.request(path, { method: "POST", headers });
    const { textLayers } = await response.json();
    const bad = {
      ...textLayers,
      regions: [{ ...textLayers.regions[0], bounds: { x: 2, y: 0, width: 1, height: 1 } }],
    };
    expect(
      (
        await app.request(path, {
          method: "PATCH",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify(bad),
        })
      ).status,
    ).toBe(400);
    await db
      .update(schema.storedFiles)
      .set({ sha256: "replaced-image" })
      .where(eq(schema.storedFiles.id, file.id));
    expect(await (await app.request(path, { headers })).json()).toEqual({ textLayers: null });
    expect(
      (
        await app.request(path, {
          method: "PATCH",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify(textLayers),
        })
      ).status,
    ).toBe(409);
  });

  it("rejects unsupported image types before extraction", async () => {
    const fixture = await createStoredProjectFixture();
    const file = await createStoredFile({
      organizationId: fixture.organization.id,
      projectId: fixture.project.id,
      createdByUserId: fixture.user.id,
      role: "source",
      sourceKind: "repository_file",
      filename: "hero.gif",
      contentType: "image/gif",
      content: Buffer.from("gif-bytes"),
      adapter: fileStorageAdapter,
    });
    const headers = await authHeadersFor(fixture.identity);
    const path = `/api/orgs/${fixture.identity.organization.slug}/projects/${fixture.project.id}/assets/${file.id}/text-layers`;

    const response = await app.request(path, { method: "POST", headers });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "unsupported_image_type" });
    expect(extractImageText).not.toHaveBeenCalled();
  });

  it("rejects images larger than the extraction size limit", async () => {
    const { path, headers, file } = await imageFixture();
    await db
      .update(schema.storedFiles)
      .set({ byteSize: 20 * 1024 * 1024 + 1 })
      .where(eq(schema.storedFiles.id, file.id));

    const response = await app.request(path, { method: "POST", headers });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "image_too_large" });
    expect(extractImageText).not.toHaveBeenCalled();
  });

  it("rejects when image bytes cannot be read within the size bound", async () => {
    const { path, headers } = await imageFixture();
    vi.mocked(readBoundedResponseBody).mockRejectedValueOnce(new Error("too large"));

    const response = await app.request(path, { method: "POST", headers });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "image_bytes_unavailable" });
    expect(extractImageText).not.toHaveBeenCalled();
  });

  it("returns 503 when extraction fails", async () => {
    const { path, headers } = await imageFixture();
    vi.mocked(extractImageText).mockResolvedValue(err({ code: "image_text_extraction_failed" }));

    const response = await app.request(path, { method: "POST", headers });
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      error: "image_text_extraction_failed",
    });
  });

  it("forbids members from extracting or saving text layers", async () => {
    const fixture = await imageFixture();
    vi.mocked(extractImageText).mockResolvedValue(ok(extractedRegions));
    const extracted = await app.request(fixture.path, {
      method: "POST",
      headers: fixture.headers,
    });
    expect(extracted.status).toBe(200);
    const { textLayers } = await extracted.json();

    const member = projectFixture.createWorkosIdentityForOrganization(
      fixture.identity.organization,
      "member",
    );
    await authHeadersFor(member);
    const memberUserId = await projectFixture.getLocalUserId(member.user.workosUserId);
    await db.insert(schema.teamMemberships).values({
      teamId: fixture.project.teamId!,
      userId: memberUserId,
      role: "member",
    });
    const memberHeaders = await authHeadersFor(member);

    expect((await app.request(fixture.path, { headers: memberHeaders })).status).toBe(200);

    const patchResponse = await app.request(fixture.path, {
      method: "PATCH",
      headers: { ...memberHeaders, "Content-Type": "application/json" },
      body: JSON.stringify(textLayers),
    });
    expect(patchResponse.status).toBe(403);

    await db
      .update(schema.storedFiles)
      .set({ metadata: { provenance: "keep-me" } })
      .where(eq(schema.storedFiles.id, fixture.file.id));
    const freshPost = await app.request(fixture.path, {
      method: "POST",
      headers: memberHeaders,
    });
    expect(freshPost.status).toBe(403);
    expect(extractImageText).toHaveBeenCalledTimes(1);
  });

  it("returns conflict when another writer persists layers during extraction", async () => {
    const { path, headers, file } = await imageFixture();
    const concurrentLayers = {
      version: 1 as const,
      sourceHash: file.sha256,
      revision: "concurrent-revision",
      extractedAt: new Date().toISOString(),
      regions: extractedRegions,
    };
    vi.mocked(extractImageText).mockImplementation(async () => {
      await db
        .update(schema.storedFiles)
        .set({
          metadata: {
            provenance: "keep-me",
            imageTextLayers: concurrentLayers,
          },
        })
        .where(eq(schema.storedFiles.id, file.id));
      return ok(extractedRegions);
    });

    const response = await app.request(path, { method: "POST", headers });
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: "text_layers_conflict" });
  });

  it("keeps someone the project is shared with to the wording of their own languages", async () => {
    const fixture = await imageFixture();
    const { headers, path } = fixture;
    vi.mocked(extractImageText).mockResolvedValue(ok(extractedRegions));
    const save = (as: typeof headers, layers: unknown) =>
      app.request(path, {
        method: "PATCH",
        headers: { ...as, "content-type": "application/json" },
        body: JSON.stringify(layers),
      });
    type Layers = { revision: string; regions: typeof extractedRegions };
    const layersOf = async (response: Response) =>
      ((await response.json()) as { textLayers: Layers }).textLayers;
    const wording = (layers: Layers, translations: Record<string, string>) => ({
      ...layers,
      regions: layers.regions.map((region) => ({
        ...region,
        translations: Object.fromEntries(
          Object.entries(translations).map(([locale, text]) => [
            locale,
            { text, instructions: "" },
          ]),
        ),
      })),
    });
    const extracted = await layersOf(await app.request(path, { method: "POST", headers }));
    const german = await layersOf(await save(headers, wording(extracted, { "de-DE": "Näher" })));

    const theirs = await shareInFrench(fixture);
    const french = await save(
      theirs,
      wording(german, { "de-DE": "Näher", "fr-FR": "Un peu plus près" }),
    );
    expect(french.status).toBe(200);
    const current = await layersOf(french);

    for (const refused of [
      wording(current, { "de-DE": "Weiter weg", "fr-FR": "Un peu plus près" }),
      { ...current, regions: [] },
    ]) {
      expect((await save(theirs, refused)).status).toBe(403);
    }
    const kept = await layersOf(await app.request(path, { headers: theirs }));
    expect(kept).toEqual(current);
  });
});
