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

/**
 * Seeds a freshly migrated local database with one workspace: an admin, the default team and a
 * native project whose file has strings in every state (approved, draft, empty, missing), so the
 * jobs, queries and editor screens have something to show. With the default ids it also adds a
 * teammate to that workspace, and someone in another one, as e2e/workos-emulate.config.yaml does.
 *
 * Run by `scripts/local-db-refresh.sh`, or on its own: `bun scripts/seed-local-db.ts`.
 *
 * Signing in links you to this workspace when the WorkOS ids match yours. Set them in `.env`:
 *   LOCAL_SEED_WORKOS_USER_ID, LOCAL_SEED_WORKOS_ORG_ID, LOCAL_SEED_EMAIL
 *
 * LOCAL_SEED_S3_ENDPOINT is the test stack's S3, where the file's contents go. Without it the file
 * is still listed and its strings open, but it cannot be downloaded until a run that has it.
 */
import "dotenv/config";

import { createHash, randomUUID } from "node:crypto";

import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { and, eq } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";

import * as schema from "../src/lib/database/schema";
import { tagSyncChanges } from "../src/lib/sync/sync-changes";
import { DEFAULT_WORKSPACE_TEAM_SLUG } from "../src/lib/teams/default-workspace-team-constants";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function localDatabaseUrl() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const { hostname } = new URL(url);
  if (!LOCAL_HOSTS.has(hostname)) {
    throw new Error(`Refusing to seed ${hostname}: the seed only runs against a local database`);
  }
  return url;
}

const EMULATOR_ORGANIZATION_ID = "org_local_seed";

const seed = {
  workosUserId: process.env.LOCAL_SEED_WORKOS_USER_ID ?? "user_local_seed",
  workosOrganizationId: process.env.LOCAL_SEED_WORKOS_ORG_ID ?? EMULATOR_ORGANIZATION_ID,
  email: process.env.LOCAL_SEED_EMAIL ?? "dev@hyperlocalise.local",
  organizationName: "Local Workspace",
  organizationSlug: "local",
};

/** More people to sign in as, each in a workspace. The ids are those of the WorkOS emulator. */
const MORE_PEOPLE = [
  {
    workosUserId: "user_local_teammate",
    email: "teammate@hyperlocalise.local",
    firstName: "Local",
    lastName: "Teammate",
    role: "localization_manager",
    organization: {
      workosOrganizationId: EMULATOR_ORGANIZATION_ID,
      name: seed.organizationName,
      slug: seed.organizationSlug,
    },
  },
  {
    workosUserId: "user_other_seed",
    email: "other@hyperlocalise.local",
    firstName: "Other",
    lastName: "Dev",
    role: "admin",
    organization: {
      workosOrganizationId: "org_other_seed",
      name: "Other Workspace",
      slug: "other",
    },
  },
] as const;

const PROJECT_ID = "project_local_seed";
const STORAGE_PREFIX = "local-seed";
const SOURCE_PATH = "locales/en.json";

/** go-svc's storage location and bucket in docker-compose.e2e.yml. */
const STORAGE_LOCATION = "s3-files";
const BUCKET = "hyperlocalise-e2e";

const STRINGS: Array<{ key: string; source: string; fr?: [string, "approved" | "draft"] }> = [
  { key: "home.title", source: "Welcome back", fr: ["Bon retour", "approved"] },
  { key: "home.cta", source: "Start a project", fr: ["Lancer un projet", "approved"] },
  { key: "checkout.pay", source: "Pay now", fr: ["Payer maintenant", "draft"] },
  { key: "checkout.total", source: "Total", fr: ["  ", "draft"] },
  { key: "settings.save", source: "Save changes" },
  { key: "settings.delete", source: "Delete workspace" },
];

/** Adds who is missing, so a database seeded before gets them too. */
async function seedMorePeople(db: NodePgDatabase<typeof schema>) {
  for (const { organization: workspace, role, ...person } of MORE_PEOPLE) {
    await db.transaction(async (tx) => {
      // Someone who was added by hand has another id, and could not sign in with this one.
      const [known] = await tx
        .update(schema.users)
        .set(person)
        .where(eq(schema.users.email, person.email))
        .returning();
      const [user] = known ? [known] : await tx.insert(schema.users).values(person).returning();
      await tx.insert(schema.organizations).values(workspace).onConflictDoNothing();
      const [organization] = await tx
        .select({ id: schema.organizations.id })
        .from(schema.organizations)
        .where(eq(schema.organizations.workosOrganizationId, workspace.workosOrganizationId));
      const organizationId = organization!.id;
      await tx
        .insert(schema.organizationMemberships)
        .values({ organizationId, userId: user!.id, role })
        .onConflictDoNothing();
      await tx
        .insert(schema.teams)
        .values({ organizationId, slug: DEFAULT_WORKSPACE_TEAM_SLUG, name: "Workspace" })
        .onConflictDoNothing();
      const [team] = await tx
        .select({ id: schema.teams.id })
        .from(schema.teams)
        .where(
          and(
            eq(schema.teams.organizationId, organizationId),
            eq(schema.teams.slug, DEFAULT_WORKSPACE_TEAM_SLUG),
          ),
        );
      await tx
        .insert(schema.teamMemberships)
        .values({ teamId: team!.id, userId: user!.id })
        .onConflictDoNothing();
      console.log(`${person.email} can sign in to workspace "${workspace.slug}"`);
    });
  }
}

async function seedWorkspace(db: NodePgDatabase<typeof schema>) {
  // docker-compose.e2e.yml runs this on every `up`, also when the database is already seeded.
  const [existing] = await db
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(eq(schema.organizations.workosOrganizationId, seed.workosOrganizationId))
    .limit(1);
  if (existing) {
    console.log(`Workspace "${seed.organizationSlug}" is already seeded`);
    return;
  }

  await db.transaction(async (tx) => {
    await tagSyncChanges(tx, { actor: { actorKind: "system" } });
    const [organization] = await tx
      .insert(schema.organizations)
      .values({
        workosOrganizationId: seed.workosOrganizationId,
        name: seed.organizationName,
        slug: seed.organizationSlug,
      })
      .returning();
    const [user] = await tx
      .insert(schema.users)
      .values({
        workosUserId: seed.workosUserId,
        email: seed.email,
        firstName: "Local",
        lastName: "Dev",
      })
      .returning();
    await tx.insert(schema.organizationMemberships).values({
      organizationId: organization!.id,
      userId: user!.id,
      role: "admin",
    });
    const [team] = await tx
      .insert(schema.teams)
      .values({
        organizationId: organization!.id,
        slug: DEFAULT_WORKSPACE_TEAM_SLUG,
        name: "Workspace",
      })
      .returning();
    await tx.insert(schema.teamMemberships).values({
      teamId: team!.id,
      userId: user!.id,
    });

    const [project] = await tx
      .insert(schema.projects)
      .values({
        id: PROJECT_ID,
        identifier: "LOC",
        organizationId: organization!.id,
        teamId: team!.id,
        createdByUserId: user!.id,
        name: "Marketing site",
        description: "Seeded by scripts/seed-local-db.ts",
        translationContext: "Friendly, concise product copy.",
        source: "native",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR", "de-DE", "ja-JP"],
      })
      .returning();
    const [sourceFile] = await tx
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: organization!.id,
        projectId: project!.id,
        sourcePath: SOURCE_PATH,
      })
      .returning();
    const keys = await tx
      .insert(schema.projectTranslationKeys)
      .values(
        STRINGS.map((string) => ({
          organizationId: organization!.id,
          projectId: project!.id,
          repositorySourceFileId: sourceFile!.id,
          key: string.key,
          sourceText: string.source,
          normalizedSourceText: string.source.toLowerCase(),
        })),
      )
      .returning({
        id: schema.projectTranslationKeys.id,
        key: schema.projectTranslationKeys.key,
      });
    const translations = STRINGS.flatMap((string) => {
      const key = keys.find((row) => row.key === string.key);
      if (!key || !string.fr) return [];
      const [text, status] = string.fr;
      return [
        {
          organizationId: organization!.id,
          projectId: project!.id,
          translationKeyId: key.id,
          targetLocale: "fr-FR",
          text,
          status,
        },
      ];
    });
    await tx.insert(schema.projectTranslations).values(translations);

    console.log(
      `Seeded workspace "${organization!.slug}" (${seed.email}) with project ${project!.identifier}: ` +
        `${keys.length} strings, ${translations.length} French translations`,
    );
  });
}

/** The file the seeded strings come from, and the row that says where its contents are. */
export function seededFile(organizationId: string) {
  const content = JSON.stringify(
    Object.fromEntries(STRINGS.map(({ key, source }) => [key, source])),
    null,
    2,
  );
  const body = Buffer.from(`${content}\n`);
  const id = `file_${randomUUID()}`;
  const storageKey = `${STORAGE_PREFIX}/${organizationId}/${id}/en.json`;
  return {
    body,
    row: {
      id,
      organizationId,
      projectId: PROJECT_ID,
      role: "source",
      sourceKind: "repository_file",
      storageProvider: STORAGE_LOCATION,
      storageKey,
      storageUrl: `object://${STORAGE_LOCATION}/${storageKey}`,
      filename: "en.json",
      contentType: "application/json",
      byteSize: body.length,
      sha256: createHash("sha256").update(body).digest("hex"),
    } satisfies typeof schema.storedFiles.$inferInsert,
  };
}

type StoredContents = { storageKey: string; sha256: string };

/**
 * The version that an earlier run saved, if its contents are still what the seed uploads. Someone's
 * own upload of the file is not the seed's to write.
 */
export function earlierSeededFile(
  organizationId: string,
  stored: readonly StoredContents[],
): StoredContents | undefined {
  const { sha256 } = seededFile(organizationId).row;
  return stored.find(
    (file) =>
      file.storageKey.startsWith(`${STORAGE_PREFIX}/${organizationId}/`) && file.sha256 === sha256,
  );
}

async function uploadFile(body: Buffer, storageKey: string) {
  const endpoint = process.env.LOCAL_SEED_S3_ENDPOINT;
  if (!endpoint) return;
  const client = new S3Client({
    region: "us-east-1",
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId: "test", secretAccessKey: "test" },
  });
  try {
    await client.send(
      new PutObjectCommand({
        Bucket: BUCKET,
        Key: storageKey,
        Body: body,
        ContentType: "application/json",
      }),
    );
  } finally {
    client.destroy();
  }
}

/**
 * The file lists show only a file with an uploaded version. Adds it when there is none. An earlier
 * run may have had no S3 to upload to, so its contents are uploaded again.
 */
async function seedFileVersion(db: NodePgDatabase<typeof schema>) {
  const {
    repositorySourceFiles: files,
    repositorySourceFileVersions: versions,
    storedFiles,
  } = schema;
  const [source] = await db
    .select({ id: files.id, organizationId: files.organizationId })
    .from(files)
    .where(and(eq(files.projectId, PROJECT_ID), eq(files.sourcePath, SOURCE_PATH)))
    .limit(1);
  if (!source) return;

  const file = seededFile(source.organizationId);
  const stored = await db
    .select({ storageKey: storedFiles.storageKey, sha256: storedFiles.sha256 })
    .from(versions)
    .innerJoin(storedFiles, eq(storedFiles.id, versions.storedFileId))
    .where(eq(versions.repositorySourceFileId, source.id));
  if (stored.length > 0) {
    const earlier = earlierSeededFile(source.organizationId, stored);
    if (earlier) await uploadFile(file.body, earlier.storageKey);
    return;
  }

  await uploadFile(file.body, file.row.storageKey);
  await db.transaction(async (tx) => {
    await tagSyncChanges(tx, { actor: { actorKind: "system" } });
    await tx.insert(schema.storedFiles).values(file.row);
    const [version] = await tx
      .insert(versions)
      .values({
        repositorySourceFileId: source.id,
        organizationId: source.organizationId,
        projectId: PROJECT_ID,
        sourcePath: SOURCE_PATH,
        storedFileId: file.row.id,
        sourceHash: file.row.sha256,
        // Its strings are already here, so nothing has to read the file.
        ingestState: "ingested",
        ingestedAt: new Date(),
      })
      .returning({ id: versions.id });
    await tx
      .update(files)
      .set({ reconciledSourceFileVersionId: version!.id })
      .where(eq(files.id, source.id));
  });
  console.log(`Seeded ${SOURCE_PATH}`);
}

async function main() {
  const db = drizzle(localDatabaseUrl(), { schema });

  try {
    await seedWorkspace(db);
    await seedFileVersion(db);
    if (seed.workosOrganizationId === EMULATOR_ORGANIZATION_ID) await seedMorePeople(db);
  } finally {
    await db.$client.end();
  }
}

// Not when a test imports this file.
if (import.meta.main) await main();
