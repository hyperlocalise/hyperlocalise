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
 * Qualifiers of the CAT queue's "translated_by" filter, which keeps strings whose current text one
 * author wrote: `agent` (the AI agent or a translation job), `user:<users.id>` or `job:<jobs.id>`.
 * go-svc parses the same shapes in `editor-cat-translated-by.go`.
 */
export type TranslatedByAuthor =
  | { kind: "agent" }
  | { kind: "member"; userId: string }
  | { kind: "job"; jobId: string };

export const TRANSLATED_BY_AGENT_QUALIFIER = "agent";
const MEMBER_PREFIX = "user:";
const JOB_PREFIX = "job:";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOB_ID_PATTERN = /^[A-Za-z0-9_-]{1,59}$/;

export function translatedByMemberQualifier(userId: string) {
  return `${MEMBER_PREFIX}${userId}`;
}

export function translatedByJobQualifier(jobId: string) {
  return `${JOB_PREFIX}${jobId}`;
}

export function parseTranslatedByQualifier(
  value: string | null | undefined,
): TranslatedByAuthor | undefined {
  const trimmed = value?.trim() ?? "";
  if (trimmed === TRANSLATED_BY_AGENT_QUALIFIER) {
    return { kind: "agent" };
  }
  if (trimmed.startsWith(MEMBER_PREFIX)) {
    const userId = trimmed.slice(MEMBER_PREFIX.length);
    return UUID_PATTERN.test(userId) ? { kind: "member", userId: userId.toLowerCase() } : undefined;
  }
  if (trimmed.startsWith(JOB_PREFIX)) {
    const jobId = trimmed.slice(JOB_PREFIX.length);
    return JOB_ID_PATTERN.test(jobId) ? { kind: "job", jobId } : undefined;
  }
  return undefined;
}

export function isTranslatedByQualifier(value: string | null | undefined) {
  return parseTranslatedByQualifier(value) !== undefined;
}
