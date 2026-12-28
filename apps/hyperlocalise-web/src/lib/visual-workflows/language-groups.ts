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
import { and, count, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { err, ok, type Result } from "@/lib/primitives/result/results";

export const MAX_LANGUAGE_GROUPS = 100;

const groups = schema.workspaceLanguageGroups;
const groupFields = { id: groups.id, name: groups.name, locales: groups.locales };

export type LanguageGroupRecord = { id: string; name: string; locales: string[] };

export type LanguageGroupError = {
  code: "language_group_limit_reached" | "language_group_name_taken" | "language_group_not_found";
  message: string;
};

const NAME_TAKEN: LanguageGroupError = {
  code: "language_group_name_taken",
  message: "A language group with this name already exists.",
};
const NOT_FOUND: LanguageGroupError = {
  code: "language_group_not_found",
  message: "Language group not found",
};

/** Postgres reports a second group of the same name in a workspace as a unique violation. */
function isUniqueViolation(error: unknown): boolean {
  for (let current: unknown = error; current instanceof Error; current = current.cause) {
    if ((current as { code?: unknown }).code === "23505") return true;
  }
  return false;
}

export async function listLanguageGroups(organizationId: string): Promise<LanguageGroupRecord[]> {
  return db
    .select(groupFields)
    .from(groups)
    .where(eq(groups.organizationId, organizationId))
    .orderBy(groups.name);
}

export async function createLanguageGroup(
  organizationId: string,
  body: { name: string; locales: string[] },
): Promise<Result<LanguageGroupRecord, LanguageGroupError>> {
  const [existing] = await db
    .select({ value: count() })
    .from(groups)
    .where(eq(groups.organizationId, organizationId));
  if ((existing?.value ?? 0) >= MAX_LANGUAGE_GROUPS) {
    return err({
      code: "language_group_limit_reached",
      message: `A workspace keeps at most ${MAX_LANGUAGE_GROUPS} language groups.`,
    });
  }
  try {
    const [languageGroup] = await db
      .insert(groups)
      .values({ organizationId, name: body.name, locales: body.locales })
      .returning(groupFields);
    return ok(languageGroup!);
  } catch (error) {
    if (isUniqueViolation(error)) return err(NAME_TAKEN);
    throw error;
  }
}

export async function updateLanguageGroup(
  organizationId: string,
  groupId: string,
  body: { name?: string; locales?: string[] },
): Promise<Result<LanguageGroupRecord, LanguageGroupError>> {
  try {
    const [languageGroup] = await db
      .update(groups)
      .set({
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.locales !== undefined ? { locales: body.locales } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(groups.id, groupId), eq(groups.organizationId, organizationId)))
      .returning(groupFields);
    return languageGroup ? ok(languageGroup) : err(NOT_FOUND);
  } catch (error) {
    if (isUniqueViolation(error)) return err(NAME_TAKEN);
    throw error;
  }
}

export async function deleteLanguageGroup(
  organizationId: string,
  groupId: string,
): Promise<Result<void, LanguageGroupError>> {
  const [deleted] = await db
    .delete(groups)
    .where(and(eq(groups.id, groupId), eq(groups.organizationId, organizationId)))
    .returning({ id: groups.id });
  return deleted ? ok(undefined) : err(NOT_FOUND);
}
