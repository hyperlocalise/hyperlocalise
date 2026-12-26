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
import { and, desc, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { isErr, ok, type Result } from "@/lib/primitives/result/results";
import {
  decryptProviderCredential,
  encryptProviderCredential,
  maskProviderCredentialSuffix,
  unwrapProviderCredentialCrypto,
} from "@/lib/security/provider-credential-crypto";

import { ZendeskHelpCenterClient } from "./client";
import type {
  ZendeskClientError,
  ZendeskConnectionSummary,
  ZendeskHelpCenterDiscovery,
  ZendeskLocales,
} from "./types";

type ZendeskConnectionRow = typeof schema.zendeskConnections.$inferSelect;

export type ZendeskConnectionSettings = {
  displayName: string;
  subdomain: string;
  helpCenterSubdomain: string;
  clientId: string;
  clientSecret: string;
};

function serializeConnection(connection: ZendeskConnectionRow): ZendeskConnectionSummary {
  return {
    id: connection.id,
    displayName: connection.displayName,
    subdomain: connection.subdomain,
    helpCenterSubdomain: connection.helpCenterSubdomain,
    clientId: connection.clientId,
    maskedSecretSuffix: connection.maskedSecretSuffix,
    lastValidatedAt: connection.lastValidatedAt?.toISOString() ?? null,
    createdAt: connection.createdAt.toISOString(),
    updatedAt: connection.updatedAt.toISOString(),
  };
}

function encryptSecret(clientSecret: string) {
  const encrypted = unwrapProviderCredentialCrypto(encryptProviderCredential(clientSecret));
  return {
    encryptionAlgorithm: encrypted.algorithm,
    ciphertext: encrypted.ciphertext,
    iv: encrypted.iv,
    authTag: encrypted.authTag,
    keyVersion: encrypted.keyVersion,
    maskedSecretSuffix: maskProviderCredentialSuffix(clientSecret),
  };
}

function decryptSecret(connection: ZendeskConnectionRow): string {
  return unwrapProviderCredentialCrypto(
    decryptProviderCredential({
      algorithm: connection.encryptionAlgorithm,
      keyVersion: connection.keyVersion,
      ciphertext: connection.ciphertext,
      iv: connection.iv,
      authTag: connection.authTag,
    }),
  );
}

function ownedBy(input: { organizationId: string; connectionId: string }) {
  return and(
    eq(schema.zendeskConnections.organizationId, input.organizationId),
    eq(schema.zendeskConnections.id, input.connectionId),
  );
}

async function loadConnection(input: { organizationId: string; connectionId: string }) {
  const [connection] = await db
    .select()
    .from(schema.zendeskConnections)
    .where(ownedBy(input))
    .limit(1);
  return connection ?? null;
}

export async function listZendeskConnections(
  organizationId: string,
): Promise<ZendeskConnectionSummary[]> {
  const rows = await db
    .select()
    .from(schema.zendeskConnections)
    .where(eq(schema.zendeskConnections.organizationId, organizationId))
    .orderBy(desc(schema.zendeskConnections.createdAt));
  return rows.map(serializeConnection);
}

export async function getZendeskConnection(input: {
  organizationId: string;
  connectionId: string;
}): Promise<ZendeskConnectionSummary | null> {
  const connection = await loadConnection(input);
  return connection ? serializeConnection(connection) : null;
}

export async function isZendeskHelpCenterConnected(input: {
  organizationId: string;
  helpCenterSubdomain: string;
}): Promise<boolean> {
  const [connection] = await db
    .select({ id: schema.zendeskConnections.id })
    .from(schema.zendeskConnections)
    .where(
      and(
        eq(schema.zendeskConnections.organizationId, input.organizationId),
        eq(schema.zendeskConnections.helpCenterSubdomain, input.helpCenterSubdomain),
      ),
    )
    .limit(1);
  return connection !== undefined;
}

/** Signs in and reads the languages, so settings that cannot work are never saved. */
export async function checkZendeskSettings(
  settings: Omit<ZendeskConnectionSettings, "displayName">,
): Promise<Result<ZendeskLocales, ZendeskClientError>> {
  return new ZendeskHelpCenterClient(settings).getLocales();
}

/** Null when the workspace already has a connection to this help center. */
export async function createZendeskConnection(
  input: ZendeskConnectionSettings & { organizationId: string; userId: string },
): Promise<ZendeskConnectionSummary | null> {
  const [connection] = await db
    .insert(schema.zendeskConnections)
    .values({
      organizationId: input.organizationId,
      createdByUserId: input.userId,
      updatedByUserId: input.userId,
      displayName: input.displayName,
      subdomain: input.subdomain,
      helpCenterSubdomain: input.helpCenterSubdomain,
      clientId: input.clientId,
      ...encryptSecret(input.clientSecret),
      lastValidatedAt: new Date(),
    })
    .onConflictDoNothing()
    .returning();
  return connection ? serializeConnection(connection) : null;
}

/** Replaces the sign-in of a connection. The account and help center stay, since imports point at them. */
export async function updateZendeskConnection(input: {
  organizationId: string;
  userId: string;
  connectionId: string;
  displayName?: string;
  credentials?: { clientId: string; clientSecret: string };
}): Promise<ZendeskConnectionSummary | null> {
  const [connection] = await db
    .update(schema.zendeskConnections)
    .set({
      updatedByUserId: input.userId,
      ...(input.displayName === undefined ? {} : { displayName: input.displayName }),
      ...(input.credentials
        ? {
            clientId: input.credentials.clientId,
            ...encryptSecret(input.credentials.clientSecret),
            lastValidatedAt: new Date(),
          }
        : {}),
    })
    .where(ownedBy(input))
    .returning();
  return connection ? serializeConnection(connection) : null;
}

export async function deleteZendeskConnection(input: {
  organizationId: string;
  connectionId: string;
}): Promise<boolean> {
  const deleted = await db
    .delete(schema.zendeskConnections)
    .where(ownedBy(input))
    .returning({ id: schema.zendeskConnections.id });
  return deleted.length > 0;
}

/** Throws the stable code that automation runs report when the connection is gone. */
export async function loadZendeskClient(input: {
  organizationId: string;
  connectionId: string;
  signal?: AbortSignal;
}) {
  const connection = await loadConnection(input);
  if (!connection) {
    throw new Error("zendesk_not_connected");
  }
  return {
    helpCenterSubdomain: connection.helpCenterSubdomain,
    client: new ZendeskHelpCenterClient({
      subdomain: connection.subdomain,
      helpCenterSubdomain: connection.helpCenterSubdomain,
      clientId: connection.clientId,
      clientSecret: decryptSecret(connection),
      signal: input.signal,
    }),
  };
}

/** Languages and sections for the automation form. */
export async function discoverZendeskHelpCenter(
  client: ZendeskHelpCenterClient,
): Promise<Result<ZendeskHelpCenterDiscovery, ZendeskClientError>> {
  const [locales, sections, categories] = await Promise.all([
    client.getLocales(),
    client.listAllItems({ kind: "section", includeTranslations: false }),
    client.listAllItems({ kind: "category", includeTranslations: false }),
  ]);
  if (isErr(locales)) {
    return locales;
  }
  if (isErr(sections)) {
    return sections;
  }
  if (isErr(categories)) {
    return categories;
  }
  const categoryNames = new Map(categories.value.map((category) => [category.id, category.title]));
  return ok({
    ...locales.value,
    sections: sections.value.map((section) => ({
      id: section.id,
      name: section.title,
      categoryName: categoryNames.get(section.parentId ?? "") ?? null,
    })),
  });
}
