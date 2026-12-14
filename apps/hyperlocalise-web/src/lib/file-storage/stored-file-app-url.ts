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

import { getStoredFileStore, type StoredFileLocator } from "./stored-file-store";

/** go-svc signs links for an hour at most. */
const SIGNED_LINK_SECONDS = 60 * 60;

/**
 * The app's lasting link to a stored file, for links saved in messages. The route checks
 * access and streams the bytes through go-svc, so it works for every storage provider.
 */
export function storedFileAppUrl(organizationSlug: string, fileId: string) {
  return `/api/orgs/${encodeURIComponent(organizationSlug)}/files/${encodeURIComponent(fileId)}`;
}

/**
 * The app link for a file, looking up its organization's slug. An organization without a
 * slug has no app route, so it gets a signed link, which stops working after an hour.
 */
export async function storedFileAppUrlFor(
  file: StoredFileLocator,
  organizationSlug?: string | null,
): Promise<string> {
  const slug = organizationSlug?.trim() || (await organizationSlugOf(file.organizationId));
  if (slug) {
    return storedFileAppUrl(slug, file.id);
  }
  return storedFileSignedUrl(file);
}

/** A signed link to a file's bytes, for callers with no app route to link to. */
export async function storedFileSignedUrl(file: StoredFileLocator): Promise<string> {
  const link = await getStoredFileStore().downloadUrl(file, {
    expiresInSeconds: SIGNED_LINK_SECONDS,
  });
  if (!link) {
    throw new Error(`Stored file ${file.id} has no retrievable URL`);
  }
  return link.url;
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
