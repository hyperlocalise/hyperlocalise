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
import { sql } from "drizzle-orm";

import { db } from "@/lib/database/client";
import { formatMemberDisplayName } from "@/lib/members/member-management";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { officeTranslationDownloadFilename } from "@/lib/projects/files/office-translation-download";
import { inferSupportedOfficeTranslationFileFormat } from "@/lib/translation/file-formats";

import {
  textTranslationAsSourceFormat,
  TRANSLATION_AS_SOURCE_UPLOAD_SURFACE,
} from "./translation-as-source-support";

/** Uploads whose next run may store their own copy again over anything sent in their place. */
const SYNC_UPLOAD_SURFACES = new Set([
  "content_sync",
  "gitlab_content_sync",
  "bitbucket_content_sync",
  "contentful_content_sync",
  "github_automation",
]);

/** What the destination has at the path a send writes to. */
export type TranslationAsSourceDestinationFile =
  | { state: "empty" }
  /** The last send from this same file: a send replaces it without asking. */
  | {
      state: "sent_from_here";
      versionId: string;
      /** What that send read (`translationSourceFingerprintSql`). */
      fingerprint: string | null;
      /** The workflow step that made it, for an automatic send. */
      workflowStepKey: string | null;
    }
  /** Added by the destination's repository sync, which may put its copy back on its next run. */
  | { state: "from_sync"; versionId: string; addedAt: Date }
  /** Anything else, which a send replaces only when a person confirmed this version. */
  | {
      state: "other";
      versionId: string;
      addedAt: Date;
      /** The person who uploaded it, when a person did. */
      addedBy: string | null;
      /** For a send from elsewhere: the project and path it was built from. */
      sentFrom: { projectId: string; sourcePath: string } | null;
    };

/**
 * The path a send writes to: the same path, with an old `.xls` file sent as `.xlsx`. A JSON or
 * HTML path that names the sending project's source language (`locales/zh-CN.json`,
 * `zh/home.html`, `messages.zh_CN.json`) names the language sent instead (`locales/en-US.json`),
 * so the destination does not hold English in a file named for Chinese. The same file always
 * gives the same path, so a later send finds the file it sent before.
 */
export function translationAsSourceDestinationPath(
  sourcePath: string,
  locales: { sourceLocale: string | null; locale: string },
): string {
  if (inferSupportedOfficeTranslationFileFormat(sourcePath) === "xls") {
    return officeTranslationDownloadFilename(sourcePath, { extension: ".xlsx" });
  }
  if (!textTranslationAsSourceFormat(sourcePath) || !locales.sourceLocale || !locales.locale) {
    return sourcePath;
  }
  return swapPathLocale(sourcePath, locales.sourceLocale, locales.locale);
}

function localeToken(value: string): string {
  return value.toLowerCase().replaceAll("_", "-");
}

/**
 * `token` spelled as `to`: the whole tag, or only its language when `token` is only the
 * source's language, in `token`'s separator and, when it is all lower case, its case.
 */
function swapLocaleToken(token: string, from: string, to: string): string | null {
  const normalized = localeToken(token);
  const fromTag = localeToken(from);
  const fromLanguage = fromTag.split("-")[0];
  let replacement: string;
  if (normalized === fromTag) {
    replacement = to;
  } else if (normalized === fromLanguage) {
    replacement = to.split(/[-_]/)[0];
  } else {
    return null;
  }
  if (token.includes("_")) {
    replacement = replacement.replaceAll("-", "_");
  }
  return token === token.toLowerCase() ? replacement.toLowerCase() : replacement;
}

/** Each directory, then the file name's stem or a part of it after a separator, that names `from`. */
function swapPathLocale(sourcePath: string, from: string, to: string): string {
  const segments = sourcePath.split("/");
  const fileName = segments.pop() ?? "";
  const swapped = segments.map((segment) => swapLocaleToken(segment, from, to) ?? segment);

  const dot = fileName.lastIndexOf(".");
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  const extension = dot > 0 ? fileName.slice(dot) : "";
  let newStem = swapLocaleToken(stem, from, to);
  // A suffix after a separator (`messages.zh`, `messages_zh_CN`, `app-zh-CN`), longest first.
  for (let index = 1; newStem === null && index < stem.length; index += 1) {
    if (".-_".includes(stem[index])) {
      const suffix = swapLocaleToken(stem.slice(index + 1), from, to);
      if (suffix !== null) {
        newStem = stem.slice(0, index + 1) + suffix;
      }
    }
  }
  return [...swapped, (newStem ?? stem) + extension].join("/");
}

/**
 * The destination's newest version at `destinationPath` on its default branch, which a send
 * writes to, and where it came from.
 */
export async function getTranslationAsSourceDestinationFile(input: {
  organizationId: string;
  destinationProjectId: string;
  destinationPath: string;
  /** The file in the sending project. */
  repositorySourceFileId: string;
}): Promise<TranslationAsSourceDestinationFile> {
  const result = await db.execute<{
    id: string;
    created_at: string | Date;
    upload_surface: string | null;
    first_name: string | null;
    last_name: string | null;
    email: string | null;
    origin_file_id: string | null;
    origin_project_id: string | null;
    origin_path: string | null;
    fingerprint: string | null;
    workflow_step_key: string | null;
  }>(sql`
    select
      newest.id,
      newest.created_at,
      newest.upload_surface,
      uploader.first_name,
      uploader.last_name,
      uploader.email,
      origin.repository_source_file_id as origin_file_id,
      origin.project_id as origin_project_id,
      origin.source_path as origin_path,
      stored.metadata -> 'translationSource' ->> 'fingerprint' as fingerprint,
      stored.metadata -> 'translationSource' ->> 'workflowStepKey' as workflow_step_key
    from repository_source_file_versions newest
    join repository_source_files newest_file
      on newest_file.id = newest.repository_source_file_id
      and newest_file.branch_name = ${DEFAULT_PROJECT_BRANCH_NAME}
    join stored_files stored on stored.id = newest.stored_file_id
    left join users uploader on uploader.id = newest.uploaded_by_user_id
    left join repository_source_file_versions origin
      on newest.upload_surface = ${TRANSLATION_AS_SOURCE_UPLOAD_SURFACE}
      and origin.id = (stored.metadata -> 'translationSource' ->> 'sourceFileVersionId')::uuid
    where newest.organization_id = ${input.organizationId}
      and newest.project_id = ${input.destinationProjectId}
      and newest.source_path = ${input.destinationPath}
    order by newest.created_at desc
    limit 1
  `);
  const row = result.rows[0];
  if (!row) {
    return { state: "empty" };
  }
  if (row.origin_file_id === input.repositorySourceFileId) {
    return {
      state: "sent_from_here",
      versionId: row.id,
      fingerprint: row.fingerprint,
      workflowStepKey: row.workflow_step_key,
    };
  }
  const addedAt = new Date(row.created_at);
  if (row.upload_surface && SYNC_UPLOAD_SURFACES.has(row.upload_surface)) {
    return { state: "from_sync", versionId: row.id, addedAt };
  }
  return {
    state: "other",
    versionId: row.id,
    addedAt,
    addedBy: row.email
      ? formatMemberDisplayName({
          firstName: row.first_name,
          lastName: row.last_name,
          email: row.email,
        })
      : null,
    sentFrom:
      row.origin_project_id && row.origin_path
        ? { projectId: row.origin_project_id, sourcePath: row.origin_path }
        : null,
  };
}

/**
 * Why a send may not replace the destination's file, if it may not: a file this file did not send
 * is replaced only when a person confirmed that very version.
 */
export function translationAsSourceDestinationRefusal(
  file: TranslationAsSourceDestinationFile,
  replaceVersionId: string | undefined,
): { code: "destination_file_replaced" } | null {
  switch (file.state) {
    case "empty":
    case "sent_from_here":
      return null;
    case "from_sync":
    case "other":
      return file.versionId === replaceVersionId ? null : { code: "destination_file_replaced" };
  }
}
