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
import { eq } from "drizzle-orm";

import type { schema } from "@/lib/database/client";

type LinkableStoredFile = Pick<
  typeof schema.storedFiles.$inferSelect,
  "id" | "organizationId" | "storageUrl" | "downloadUrl"
>;

/**
 * The app's lasting link to a stored file, for links saved in messages. The route checks
 * access and streams the bytes through go-svc, so it works for every storage provider.
 */
export function storedFileAppUrl(organizationSlug: string, fileId: string) {
  return `/api/orgs/${encodeURIComponent(organizationSlug)}/files/${encodeURIComponent(fileId)}`;
}

/**
 * The app link for a file, looking up its organization's slug. An organization without a
 * slug has no app route, so it keeps the provider URL older Vercel Blob files carry.
 */
export async function storedFileAppUrlFor(
  file: LinkableStoredFile,
  organizationSlug?: string | null,
): Promise<string> {
  const slug = organizationSlug?.trim() || (await organizationSlugOf(file.organizationId));
  if (slug) {
    return storedFileAppUrl(slug, file.id);
  }
  // Deprecated columns, read only for an organization without a slug.
  return file.downloadUrl ?? file.storageUrl;
}

async function organizationSlugOf(organizationId: string): Promise<string | null> {
  // Loaded here so modules that only build links do not need the database env.
  const { db, schema } = await import("@/lib/database/client");
  const [organization] = await db
    .select({ slug: schema.organizations.slug })
    .from(schema.organizations)
    .where(eq(schema.organizations.id, organizationId))
    .limit(1);
  return organization?.slug?.trim() || null;
}
