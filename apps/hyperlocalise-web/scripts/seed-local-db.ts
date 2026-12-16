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
 * jobs, queries and editor screens have something to show.
 *
 * Run by `scripts/local-db-refresh.sh`, or on its own: `bun scripts/seed-local-db.ts`.
 *
 * Signing in links you to this workspace when the WorkOS ids match yours. Set them in `.env`:
 *   LOCAL_SEED_WORKOS_USER_ID, LOCAL_SEED_WORKOS_ORG_ID, LOCAL_SEED_EMAIL
 */
import "dotenv/config";

import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";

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

const seed = {
  workosUserId: process.env.LOCAL_SEED_WORKOS_USER_ID ?? "user_local_seed",
  workosOrganizationId: process.env.LOCAL_SEED_WORKOS_ORG_ID ?? "org_local_seed",
  email: process.env.LOCAL_SEED_EMAIL ?? "dev@hyperlocalise.local",
  organizationName: "Local Workspace",
  organizationSlug: "local",
};

const STRINGS: Array<{ key: string; source: string; fr?: [string, "approved" | "draft"] }> = [
  { key: "home.title", source: "Welcome back", fr: ["Bon retour", "approved"] },
  { key: "home.cta", source: "Start a project", fr: ["Lancer un projet", "approved"] },
  { key: "checkout.pay", source: "Pay now", fr: ["Payer maintenant", "draft"] },
  { key: "checkout.total", source: "Total", fr: ["  ", "draft"] },
  { key: "settings.save", source: "Save changes" },
  { key: "settings.delete", source: "Delete workspace" },
];

async function main() {
  const db = drizzle(localDatabaseUrl(), { schema });

  try {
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
          id: "project_local_seed",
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
          sourcePath: "locales/en.json",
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
  } finally {
    await db.$client.end();
  }
}

await main();
