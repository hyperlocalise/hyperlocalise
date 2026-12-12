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

import { testClient } from "hono/testing";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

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
  return { ...actual, resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock };
});

import { createApp } from "@/api/app";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import type { AppType } from "@/api/typed-app";
import { db } from "@/lib/database/client";

const client = testClient<AppType>(createApp());
const fixture = createAuthTestFixture();
const groupsApi = client.api.orgs[":organizationSlug"]["language-groups"];

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.clearAllMocks();
  await fixture.cleanup();
});

type Group = { id: string; name: string; locales: string[] };

async function workspace() {
  const admin = fixture.createWorkosIdentityWithRole("admin");
  const headers = await fixture.authHeadersFor(admin);
  const organizationSlug = admin.organization.slug ?? "missing-slug";
  return { admin, headers, organizationSlug };
}

describe("language group routes", () => {
  it("creates, lists, renames and deletes a workspace's language groups", async () => {
    const { headers, organizationSlug } = await workspace();

    const created = await groupsApi.$post(
      {
        param: { organizationSlug },
        json: { name: " Tier 1 ", locales: ["fr-FR", "FR-fr", "ja"] },
      },
      { headers },
    );
    expect(created.status).toBe(201);
    const { languageGroup } = (await created.json()) as { languageGroup: Group };
    // Trimmed, and a locale repeated in another case is kept once.
    expect(languageGroup).toEqual({
      id: expect.any(String),
      name: "Tier 1",
      locales: ["fr-FR", "ja"],
    });
    await groupsApi.$post(
      { param: { organizationSlug }, json: { name: "CJK", locales: ["ja", "ko", "zh"] } },
      { headers },
    );

    const listed = await groupsApi.$get({ param: { organizationSlug } }, { headers });
    expect(listed.status).toBe(200);
    const { languageGroups } = (await listed.json()) as { languageGroups: Group[] };
    expect(languageGroups.map((group) => group.name)).toEqual(["CJK", "Tier 1"]);

    const updated = await groupsApi[":groupId"].$patch(
      { param: { organizationSlug, groupId: languageGroup.id }, json: { locales: ["de"] } },
      { headers },
    );
    expect(updated.status).toBe(200);
    expect(((await updated.json()) as { languageGroup: Group }).languageGroup).toEqual({
      id: languageGroup.id,
      name: "Tier 1",
      locales: ["de"],
    });

    const deleted = await groupsApi[":groupId"].$delete(
      { param: { organizationSlug, groupId: languageGroup.id } },
      { headers },
    );
    expect(deleted.status).toBe(204);
    const again = await groupsApi[":groupId"].$delete(
      { param: { organizationSlug, groupId: languageGroup.id } },
      { headers },
    );
    expect(again.status).toBe(404);
  });

  it("canonicalises BCP-47 locale codes and refuses invalid ones", async () => {
    const { headers, organizationSlug } = await workspace();

    const created = await groupsApi.$post(
      {
        param: { organizationSlug },
        json: { name: "Canonical", locales: ["fr-fr", "zh-hant-tw", "FR-FR", "pt-br"] },
      },
      { headers },
    );
    expect(created.status).toBe(201);
    const { languageGroup } = (await created.json()) as { languageGroup: Group };
    expect(languageGroup.locales).toEqual(["fr-FR", "zh-Hant-TW", "pt-BR"]);

    const invalid = await groupsApi.$post(
      { param: { organizationSlug }, json: { name: "Invalid", locales: ["fr", "not a locale!"] } },
      { headers },
    );
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({ error: "invalid_language_group_payload" });

    const invalidPatch = await groupsApi[":groupId"].$patch(
      { param: { organizationSlug, groupId: languageGroup.id }, json: { locales: ["en-"] } },
      { headers },
    );
    expect(invalidPatch.status).toBe(400);
  });

  it("refuses a second group of the same name and an invalid payload", async () => {
    const { headers, organizationSlug } = await workspace();
    const json = { name: "Tier 1", locales: ["fr"] };
    const first = await groupsApi.$post({ param: { organizationSlug }, json }, { headers });
    const { languageGroup } = (await first.json()) as { languageGroup: Group };
    const other = await groupsApi.$post(
      { param: { organizationSlug }, json: { name: "Tier 2", locales: ["de"] } },
      { headers },
    );
    const { languageGroup: second } = (await other.json()) as { languageGroup: Group };

    const duplicate = await groupsApi.$post({ param: { organizationSlug }, json }, { headers });
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({ error: "language_group_name_taken" });

    const renamed = await groupsApi[":groupId"].$patch(
      { param: { organizationSlug, groupId: second.id }, json: { name: "Tier 1" } },
      { headers },
    );
    expect(renamed.status).toBe(409);

    const empty = await groupsApi.$post(
      { param: { organizationSlug }, json: { name: "Empty", locales: [] } },
      { headers },
    );
    expect(empty.status).toBe(400);
    expect(await empty.json()).toMatchObject({ error: "invalid_language_group_payload" });

    const noChange = await groupsApi[":groupId"].$patch(
      { param: { organizationSlug, groupId: languageGroup.id }, json: {} },
      { headers },
    );
    expect(noChange.status).toBe(400);
    const badId = await groupsApi[":groupId"].$patch(
      { param: { organizationSlug, groupId: "nope" }, json: { name: "X" } },
      { headers },
    );
    expect(badId.status).toBe(400);
  });

  it("lets every member read the groups but only workspace operators change them", async () => {
    const { admin, headers, organizationSlug } = await workspace();
    const created = await groupsApi.$post(
      { param: { organizationSlug }, json: { name: "Tier 1", locales: ["fr"] } },
      { headers },
    );
    const { languageGroup } = (await created.json()) as { languageGroup: Group };

    const translator = fixture.createWorkosIdentityForOrganization(
      admin.organization,
      "translator",
    );
    const translatorHeaders = await fixture.authHeadersFor(translator);

    const listed = await groupsApi.$get(
      { param: { organizationSlug } },
      { headers: translatorHeaders },
    );
    expect(listed.status).toBe(200);
    expect(((await listed.json()) as { languageGroups: Group[] }).languageGroups).toHaveLength(1);

    const post = await groupsApi.$post(
      { param: { organizationSlug }, json: { name: "Mine", locales: ["de"] } },
      { headers: translatorHeaders },
    );
    expect(post.status).toBe(403);
    const patch = await groupsApi[":groupId"].$patch(
      { param: { organizationSlug, groupId: languageGroup.id }, json: { name: "Mine" } },
      { headers: translatorHeaders },
    );
    expect(patch.status).toBe(403);
    const remove = await groupsApi[":groupId"].$delete(
      { param: { organizationSlug, groupId: languageGroup.id } },
      { headers: translatorHeaders },
    );
    expect(remove.status).toBe(403);
  });

  it("keeps one workspace's groups out of another's reach", async () => {
    const mine = await workspace();
    const created = await groupsApi.$post(
      {
        param: { organizationSlug: mine.organizationSlug },
        json: { name: "Tier 1", locales: ["fr"] },
      },
      { headers: mine.headers },
    );
    const { languageGroup } = (await created.json()) as { languageGroup: Group };

    const theirs = await workspace();
    const listed = await groupsApi.$get(
      { param: { organizationSlug: theirs.organizationSlug } },
      { headers: theirs.headers },
    );
    expect(((await listed.json()) as { languageGroups: Group[] }).languageGroups).toEqual([]);
    const patch = await groupsApi[":groupId"].$patch(
      {
        param: { organizationSlug: theirs.organizationSlug, groupId: languageGroup.id },
        json: { name: "Taken" },
      },
      { headers: theirs.headers },
    );
    expect(patch.status).toBe(404);
    const remove = await groupsApi[":groupId"].$delete(
      { param: { organizationSlug: theirs.organizationSlug, groupId: languageGroup.id } },
      { headers: theirs.headers },
    );
    expect(remove.status).toBe(404);
  });
});
