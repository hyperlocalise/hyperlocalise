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
import { db, schema } from "@/lib/database/client";
import { createStoredFile } from "@/lib/file-storage/records";
import {
  EMPTY_VIDEO_REFINEMENTS,
  type VideoRefinements,
} from "@/lib/projects/files/video-refinements";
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

const fileStorageAdapter = createMemoryFileStorageAdapter();
const app = createApp({ fileStorageAdapter });
const projectFixture = createProjectTestFixture();
const { authHeadersFor, cleanup, createStoredProjectFixture, createWorkosIdentityForOrganization } =
  projectFixture;

const german: VideoRefinements = {
  preserveSpeech: false,
  voice: "Warm",
  background: "",
  elements: [
    { id: "title", timestamp: 2, text: "Welcome", replacement: "Willkommen", keepOriginal: false },
  ],
};

async function videoFixture(contentType = "video/mp4") {
  const fixture = await createStoredProjectFixture();
  const file = await createStoredFile({
    organizationId: fixture.organization.id,
    projectId: fixture.project.id,
    createdByUserId: fixture.user.id,
    role: "source",
    sourceKind: "repository_file",
    filename: "walkthrough.mp4",
    contentType,
    content: Buffer.from("source-video"),
    adapter: fileStorageAdapter,
  });
  const headers = await authHeadersFor(fixture.identity);
  const path = `/api/orgs/${fixture.identity.organization.slug}/projects/${fixture.project.id}/assets/${file.id}/refinements`;
  return { ...fixture, headers, path };
}

function load(path: string, headers: { cookie: string }, locale = "de") {
  return app.request(`${path}?locale=${locale}`, { headers });
}

function save(
  path: string,
  headers: { cookie: string },
  revision: string | null,
  refinements = german,
  locale = "de",
) {
  return app.request(`${path}?locale=${locale}`, {
    method: "PUT",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ revision, refinements }),
  });
}

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(cleanup);

describe("video refinements", () => {
  it("starts empty and gives back what was saved", async () => {
    const { path, headers } = await videoFixture();
    expect(await (await load(path, headers)).json()).toEqual({
      revision: null,
      refinements: EMPTY_VIDEO_REFINEMENTS,
    });
    const saved = await save(path, headers, null);
    expect(saved.status).toBe(200);
    const body = await saved.json();
    expect(body).toEqual({ revision: expect.any(String), refinements: german });
    expect(await (await load(path, headers)).json()).toEqual(body);
  });

  it("gives another language the texts that were found, without their wording", async () => {
    const { path, headers } = await videoFixture();
    await save(path, headers, null);
    const french = await (await load(path, headers, "fr")).json();
    expect(french).toEqual({
      revision: null,
      refinements: {
        ...EMPTY_VIDEO_REFINEMENTS,
        elements: [{ ...german.elements[0], replacement: "" }],
      },
    });
    expect((await save(path, headers, null, french.refinements, "fr")).status).toBe(200);
    expect((await (await load(path, headers)).json()).refinements).toEqual(german);
  });

  it("refuses to save over someone else's changes", async () => {
    const { path, headers } = await videoFixture();
    await save(path, headers, null);
    expect((await save(path, headers, null)).status).toBe(409);
  });

  it("refuses people who may only view, other files and broken input", async () => {
    const { path, headers, identity, project } = await videoFixture();
    const member = createWorkosIdentityForOrganization(identity.organization, "member");
    await authHeadersFor(member);
    await db.insert(schema.teamMemberships).values({
      teamId: project.teamId!,
      userId: globalThis.__testApiAuthContext!.user.localUserId,
      role: "member",
    });
    expect((await save(path, await authHeadersFor(member), null)).status).toBe(403);
    expect((await app.request(path, { headers })).status).toBe(400);
    const twice = { ...german, elements: [german.elements[0]!, german.elements[0]!] };
    expect((await save(path, headers, null, twice)).status).toBe(400);
    const image = await videoFixture("image/png");
    expect((await load(image.path, image.headers)).status).toBe(400);
  });
});
