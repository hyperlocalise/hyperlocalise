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

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { eq } from "drizzle-orm";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { isErr, isOk } from "@/lib/primitives/result/results";

import {
  createCdnDestination,
  decryptCdnDestinationSecret,
  getCdnDestination,
  listCdnDestinations,
  sameOtaStorage,
  updateCdnDestination,
  testCdnDestination,
} from "./destinations";
import { createMemoryOtaObjectStore } from "./memory-store";
import { setOtaPublicReaderForTests } from "./public-check";

const fixture = createProjectTestFixture();

const ACCESS_KEY = "AKIAIOSFODNN7EXAMPLE";
const SECRET_KEY = "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY";

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  setOtaPublicReaderForTests(null);
  await fixture.cleanup();
});

describe("cdn destinations", () => {
  it("encrypts credentials, probes, and lists a destination without secrets", async () => {
    const { organization, user } = await fixture.createStoredProjectFixture();
    let probed = 0;

    const created = await createCdnDestination({
      organizationId: organization.id,
      actorUserId: user.id,
      name: " Customer CDN ",
      bucket: "acme-ota-prod",
      region: "eu-west-1",
      publicBaseUrl: "https://cdn.acme.test",
      accessKeyId: ACCESS_KEY,
      secretAccessKey: SECRET_KEY,
      probe: async () => {
        probed += 1;
      },
    });

    expect(isOk(created)).toBe(true);
    if (!isOk(created)) {
      return;
    }
    expect(probed).toBe(1);
    expect(created.value.name).toBe("Customer CDN");
    expect(created.value.bucket).toBe("acme-ota-prod");
    expect(created.value.maskedSecretSuffix).toBe("••••MPLE");
    expect(JSON.stringify(created.value)).not.toContain(SECRET_KEY);

    const listed = await listCdnDestinations(organization.id);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe(created.value.id);

    const row = await getCdnDestination({
      organizationId: organization.id,
      destinationId: created.value.id,
    });
    expect(row).not.toBeNull();
    if (!row) {
      return;
    }
    const secret = decryptCdnDestinationSecret(row);
    expect(isOk(secret)).toBe(true);
    if (isOk(secret)) {
      expect(secret.value.accessKeyId).toBe(ACCESS_KEY);
      expect(secret.value.secretAccessKey).toBe(SECRET_KEY);
    }
  });

  it("refuses private endpoints and duplicate names", async () => {
    const { organization, user } = await fixture.createStoredProjectFixture();
    const privateEndpoint = await createCdnDestination({
      organizationId: organization.id,
      actorUserId: user.id,
      name: "Loopback",
      bucket: "acme-ota-prod",
      region: "us-east-1",
      endpoint: "https://127.0.0.1:9000",
      publicBaseUrl: "https://cdn.acme.test",
      accessKeyId: ACCESS_KEY,
      secretAccessKey: SECRET_KEY,
      probe: async () => undefined,
    });
    expect(isErr(privateEndpoint)).toBe(true);
    if (isErr(privateEndpoint)) {
      expect(privateEndpoint.error).toEqual({ code: "invalid_endpoint" });
    }

    const first = await createCdnDestination({
      organizationId: organization.id,
      actorUserId: user.id,
      name: "Prod",
      bucket: "acme-ota-prod",
      region: "us-east-1",
      publicBaseUrl: "https://cdn.acme.test",
      accessKeyId: ACCESS_KEY,
      secretAccessKey: SECRET_KEY,
      probe: async () => undefined,
    });
    expect(isOk(first)).toBe(true);

    const duplicate = await createCdnDestination({
      organizationId: organization.id,
      actorUserId: user.id,
      name: "Prod",
      bucket: "acme-ota-other",
      region: "us-east-1",
      publicBaseUrl: "https://cdn.acme.test",
      accessKeyId: ACCESS_KEY,
      secretAccessKey: SECRET_KEY,
      probe: async () => undefined,
    });
    expect(isErr(duplicate)).toBe(true);
    if (isErr(duplicate)) {
      expect(duplicate.error).toEqual({ code: "destination_name_taken" });
    }
  });

  it("keeps live distributions reachable when a destination is edited", async () => {
    const { organization, user, project } = await fixture.createStoredProjectFixture();
    const created = await createCdnDestination({
      organizationId: organization.id,
      actorUserId: user.id,
      name: "Prod",
      bucket: "acme-ota-prod",
      region: "us-east-1",
      endpoint: "https://s3.example.com",
      publicBaseUrl: "https://cdn.acme.test",
      accessKeyId: ACCESS_KEY,
      secretAccessKey: SECRET_KEY,
      probe: async () => undefined,
    });
    if (!isOk(created)) {
      throw new Error("expected destination");
    }
    const edit = (patch: Partial<Parameters<typeof updateCdnDestination>[0]>) =>
      updateCdnDestination({
        organizationId: organization.id,
        destinationId: created.value.id,
        actorUserId: user.id,
        probe: async () => undefined,
        ...patch,
      });
    // Unused, so anything goes, and null really clears the endpoint.
    const cleared = await edit({ endpoint: null });
    expect(isOk(cleared) && cleared.value.endpoint).toBeNull();

    const hash = "ab".repeat(16);
    const store = createMemoryOtaObjectStore();
    const manifest = {
      schema_version: 1 as const,
      format: "json" as const,
      files: ["/messages.json"],
      languages: ["fr-FR"],
      language_mapping: {},
      timestamp: 1_756_961_280,
      content: { "fr-FR": ["/content/fr-FR/messages.json"] },
    };
    await store.put({
      key: `${hash}/manifest.json`,
      body: Buffer.from(JSON.stringify(manifest)),
      contentType: "application/json",
      cacheControl: "public",
    });
    const [distribution] = await db
      .insert(schema.otaDistributions)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        destinationId: created.value.id,
        name: "Mobile",
        publicHash: hash,
        format: "json",
      })
      .returning();
    await db.insert(schema.otaReleases).values({
      organizationId: organization.id,
      distributionId: distribution!.id,
      sequence: 1,
      manifest,
    });

    expect(await edit({ bucket: "acme-other" })).toEqual({
      ok: false,
      error: { code: "destination_location_in_use", distributions: ["Mobile"] },
    });
    setOtaPublicReaderForTests(async () => null);
    expect(await edit({ publicBaseUrl: "https://new.acme.test" })).toEqual({
      ok: false,
      error: { code: "public_url_unverified", distributions: ["Mobile"] },
    });
    setOtaPublicReaderForTests(
      async (url) => (await store.get(new URL(url).pathname.slice(1)))?.body ?? null,
    );
    const moved = await edit({ publicBaseUrl: "https://new.acme.test" });
    expect(isOk(moved) && moved.value.publicBaseUrl).toBe("https://new.acme.test");
    expect(isOk(await edit({ name: "Renamed" }))).toBe(true);

    // Revoked, but its files are still in the bucket: cleanup must keep reaching them.
    await db
      .update(schema.otaDistributions)
      .set({ revokedAt: new Date() })
      .where(eq(schema.otaDistributions.id, distribution!.id));
    const [leftover] = await db
      .insert(schema.otaRetiredLocations)
      .values({
        organizationId: organization.id,
        distributionId: distribution!.id,
        destinationId: created.value.id,
        hosted: false,
        destinationName: "Prod",
        bucket: "acme-ota-prod",
        publicBaseUrl: "https://new.acme.test",
        publicHash: hash,
        reason: "revoked",
      })
      .returning();
    expect(await edit({ bucket: "acme-other" })).toMatchObject({
      error: { code: "destination_location_in_use", distributions: ["Mobile"] },
    });
    await db
      .update(schema.otaRetiredLocations)
      .set({ cleanedAt: new Date() })
      .where(eq(schema.otaRetiredLocations.id, leftover!.id));
    expect(isOk(await edit({ bucket: "acme-other" }))).toBe(true);
  });

  it("keeps working credentials when a replacement fails, and records connection tests", async () => {
    const { organization, user } = await fixture.createStoredProjectFixture();
    const created = await createCdnDestination({
      organizationId: organization.id,
      actorUserId: user.id,
      name: "Prod",
      bucket: "acme-ota-prod",
      region: "us-east-1",
      publicBaseUrl: "https://cdn.acme.test",
      accessKeyId: ACCESS_KEY,
      secretAccessKey: SECRET_KEY,
      probe: async () => undefined,
    });
    if (!isOk(created)) {
      throw new Error("expected destination");
    }
    const key = { organizationId: organization.id, destinationId: created.value.id };
    const refuse = (name: string) => async () => {
      throw Object.assign(new Error(name), { name });
    };

    const replaced = await updateCdnDestination({
      ...key,
      actorUserId: user.id,
      accessKeyId: "AKIAIOSFODNN7REPLACE",
      secretAccessKey: "another-secret-access-key",
      probe: refuse("InvalidAccessKeyId"),
    });
    expect(replaced).toMatchObject({
      error: { code: "destination_probe_failed", reason: "invalid_credentials" },
    });

    const used: unknown[] = [];
    const passed = await testCdnDestination({
      ...key,
      probe: async (location) => {
        used.push(location.credentials?.accessKeyId);
      },
    });
    expect(used).toEqual([ACCESS_KEY]);
    expect(isOk(passed) && passed.value.validationStatus).toBe("valid");

    const failed = await testCdnDestination({ ...key, probe: refuse("AccessDenied") });
    expect(failed).toMatchObject({ error: { reason: "access_denied" } });
    const row = await getCdnDestination(key);
    expect(row).toMatchObject({ validationStatus: "invalid", validationMessage: "access_denied" });
    // The result is not an edit, so an open form can still save.
    expect(
      isOk(
        await updateCdnDestination({
          ...key,
          actorUserId: user.id,
          name: "Renamed",
          probe: async () => undefined,
        }),
      ),
    ).toBe(true);
  });

  it("recognises one bucket behind different AWS hosts", () => {
    const at = (endpoint: string | null, bucket = "acme") => ({ bucket, endpoint });
    expect(sameOtaStorage(at(null), at("https://s3.us-east-1.amazonaws.com"))).toBe(true);
    expect(sameOtaStorage(at(null), at("https://s3.dualstack.eu-west-1.amazonaws.com"))).toBe(true);
    expect(sameOtaStorage(at(null), at("https://s3-us-west-2.amazonaws.com"))).toBe(true);
    // Repeated hyphens must not make the host check backtrack exponentially.
    expect(sameOtaStorage(at(null), at(`https://s3-${"--".repeat(100)}.example.com`))).toBe(false);
    expect(sameOtaStorage(at(null), at("https://s3.example.com"))).toBe(false);
    expect(sameOtaStorage(at(null), at(null, "other"))).toBe(false);
    expect(sameOtaStorage(at("https://a.example.com"), at("https://b.example.com"))).toBe(false);
  });
});
