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
import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { formatMemberDisplayName } from "@/lib/members/member-management";
import { PROJECT_ARCHIVED_ERROR } from "@/lib/projects/archived-project";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import {
  getTranslationAsSourceDestinationFile,
  translationAsSourceDestinationPath,
} from "@/lib/projects/files/translation-as-source-destination";
import type { TranslationAsSourceError } from "@/lib/projects/files/translation-as-source";
import {
  uploadSourceFile,
  type SourceFileUploadError,
} from "@/lib/projects/files/source-file-upload-service";
import { getRepositorySourceFileByPath } from "@/lib/projects/translations/project-translation-service";
import { isErr } from "@/lib/primitives/result/results";

/**
 * The parts of the public file routes go-svc asks this app for (HL-920): sending a source file to
 * a project of another TMS, whose clients and credentials live here, and the refusals of a
 * translation-as-source send, which name what the destination holds. go-svc has checked the
 * credential and the project before it asks.
 */

export type PublicFileActionResult = { status: number; body: Record<string, unknown> };

function fail(
  status: number,
  code: string,
  message?: string,
  details?: Record<string, unknown>,
): PublicFileActionResult {
  return {
    status,
    body: { error: code, ...(message ? { message } : {}), ...(details ? { details } : {}) },
  };
}

function asOptionalString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

/** The public route's answer to each upload refusal. */
function sourceUploadFailure(error: SourceFileUploadError): PublicFileActionResult {
  switch (error.code) {
    case "external_tms_project_not_found":
      return fail(404, "project_not_found");
    case "provider_credential_not_found":
      return fail(400, "provider_credential_not_found");
    case "invalid_crowdin_project_id":
    case "crowdin_branch_not_found":
    case "phrase_source_locale_not_found":
    case "phrase_source_file_format_required":
    case "lokalise_source_locale_required":
    case "lokalise_source_file_format_required":
    case "smartling_source_file_type_required":
      return fail(400, "invalid_file_payload", error.code);
    case "source_upload_failed":
      return fail(502, "source_upload_failed", "External TMS source upload failed.");
    case "protected_branch":
      return fail(409, "protected_branch", "This branch is protected.");
    case PROJECT_ARCHIVED_ERROR.code:
      return fail(409, PROJECT_ARCHIVED_ERROR.code, PROJECT_ARCHIVED_ERROR.message);
    case "branch_not_found":
      return fail(404, "branch_not_found", "Branch not found.");
  }
}

/**
 * Sends a source file go-svc stored to the project's TMS. The stored file is go-svc's to remove;
 * only the provider keeps the file.
 */
export async function uploadPublicSourceFileToProvider(input: {
  organizationId: string;
  userId: string;
  projectId: string;
  payload: Record<string, unknown>;
}): Promise<PublicFileActionResult> {
  const [project] = await db
    .select()
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.source, "external_tms"),
      ),
    )
    .limit(1);
  if (!project) return fail(404, "project_not_found");

  const storedFileId = asOptionalString(input.payload.storedFileId);
  const [storedFile] = storedFileId
    ? await db
        .select()
        .from(schema.storedFiles)
        .where(
          and(
            eq(schema.storedFiles.id, storedFileId),
            eq(schema.storedFiles.organizationId, input.organizationId),
            eq(schema.storedFiles.projectId, project.id),
          ),
        )
        .limit(1)
    : [];
  const sourcePath = asOptionalString(input.payload.sourcePath);
  if (!storedFile || !sourcePath) return fail(400, "invalid_file_payload");

  const uploaded = await uploadSourceFile({
    organizationId: input.organizationId,
    project,
    file: { storedFile },
    sourcePath,
    sourceHash: asOptionalString(input.payload.sourceHash),
    commitSha: asOptionalString(input.payload.commitSha),
    workflowRunId: asOptionalString(input.payload.workflowRunId),
    sourceLocale: asOptionalString(input.payload.sourceLocale),
    format: asOptionalString(input.payload.format),
    branch: asOptionalString(input.payload.branch),
    uploadSurface: "public_api",
    uploadedByApiKeyId: asOptionalString(input.payload.apiKeyId),
    actorUserId: input.userId,
  });
  if (isErr(uploaded)) return sourceUploadFailure(uploaded.error);
  return { status: 200, body: { result: { file: uploaded.value.file } } };
}

/** Refusals over what the request names. */
const BAD_REQUEST_MESSAGES = {
  unsupported_file_format:
    "Only Word, Excel, JSON and HTML files can be used as another project's source.",
  same_project: "The destination must be a different project.",
  project_not_native: "Both projects must store their files in the workspace.",
  locale_not_a_target:
    "The destination's source language is not a target language of this project.",
  destination_source_locale_mismatch:
    "The destination's source language is not a target language of this project.",
} satisfies Partial<Record<TranslationAsSourceError["code"], string>>;

/** Refusals over the file itself, which sending again unchanged does not fix. */
const UNPROCESSABLE_MESSAGES = {
  source_file_read_failed:
    "The file's newest upload could not be read. Upload the file again, then send it.",
  no_strings: "This file has no strings to send.",
  file_cannot_be_written: "This file could not be written in that language, so it was not sent.",
  file_reads_differently:
    "This file was not sent, because the destination would not read it as the same strings.",
} satisfies Partial<Record<TranslationAsSourceError["code"], string>>;

/** A project the person can open, named in a refusal; null when they cannot. */
export type VisibleProject = { id: string; name: string } | null;

/**
 * The public route's answer to a translation-as-source refusal
 * (`POST /v1/projects/{projectId}/files/translation-source`).
 */
export async function publicTranslationAsSourceFailure(input: {
  organizationId: string;
  sourceProject: { id: string; name: string; sourceLocale: string | null };
  destinationProjectId: string;
  /** The language sent: the destination's source language. */
  locale: string;
  sourcePath: string;
  error: TranslationAsSourceError;
  visibleProject: (projectId: string) => Promise<VisibleProject>;
}): Promise<PublicFileActionResult> {
  const { error } = input;
  switch (error.code) {
    case "translations_not_approved":
      return fail(
        409,
        error.code,
        "Some strings have no approved translation in this language yet.",
        {
          missingCount: error.missingCount,
          totalCount: error.totalCount,
          missingStrings: error.missingStrings,
        },
      );
    case "destination_file_replaced": {
      const destinationFile = await describeDestinationFile(input);
      return fail(
        409,
        error.code,
        destinationFile
          ? "The destination has a file at this path that this file did not send. Send again with its versionId as replaceVersionId to replace it."
          : "The destination's file at this path changed while sending. Send again.",
        { destinationFile },
      );
    }
    case "destination_branch_protected":
      return fail(
        409,
        error.code,
        "The destination's default branch is protected, so files cannot be sent to it.",
      );
    case "source_file_not_found":
      return fail(404, error.code, "Source file not found");
    case "source_file_not_ready":
      return fail(409, error.code, "The file is still being read. Try again in a moment.");
    case "source_file_read_failed":
    case "no_strings":
    case "file_cannot_be_written":
    case "file_reads_differently":
      return fail(422, error.code, UNPROCESSABLE_MESSAGES[error.code]);
    case "file_build_failed":
    case "upload_failed":
      return fail(500, error.code, "Could not send the file. Try again.");
    case "file_check_unavailable":
      return fail(
        503,
        error.code,
        "The file could not be checked before sending. Try again in a moment.",
      );
    default:
      return fail(400, error.code, BAD_REQUEST_MESSAGES[error.code]);
  }
}

/**
 * What the destination has now at the path a send of `sourcePath` writes to, when a send would
 * need its version named; null when nothing there needs confirming any more.
 */
async function describeDestinationFile(input: {
  organizationId: string;
  sourceProject: { id: string; name: string; sourceLocale: string | null };
  destinationProjectId: string;
  locale: string;
  sourcePath: string;
  visibleProject: (projectId: string) => Promise<VisibleProject>;
}) {
  const sourceFile = await getRepositorySourceFileByPath({
    organizationId: input.organizationId,
    projectId: input.sourceProject.id,
    sourcePath: input.sourcePath,
    branchName: DEFAULT_PROJECT_BRANCH_NAME,
  });
  if (!sourceFile) {
    return null;
  }
  const path = translationAsSourceDestinationPath(sourceFile.sourcePath, {
    sourceLocale: input.sourceProject.sourceLocale,
    locale: input.locale,
  });
  const file = await getTranslationAsSourceDestinationFile({
    organizationId: input.organizationId,
    destinationProjectId: input.destinationProjectId,
    destinationPath: path,
    repositorySourceFileId: sourceFile.id,
  });
  if (file.state === "empty" || file.state === "sent_from_here") {
    return null;
  }
  const other = file.state === "other" ? file : null;
  // An upload through the API records its key, which acts as the key's owner, not a person.
  const keyOwner =
    other && !other.addedBy
      ? await uploadingApiKeyOwner(input.organizationId, file.versionId)
      : null;
  const sentFrom = other?.sentFrom ?? null;
  const sentFromProject = sentFrom
    ? sentFrom.projectId === input.sourceProject.id
      ? input.sourceProject
      : await input.visibleProject(sentFrom.projectId)
    : null;
  return {
    path,
    versionId: file.versionId,
    addedAt: file.addedAt.toISOString(),
    addedBy: other?.addedBy ?? keyOwner?.name ?? null,
    addedThroughApi: keyOwner !== null,
    fromRepositorySync: file.state === "from_sync",
    sentFrom: sentFrom
      ? {
          projectId: sentFromProject?.id ?? null,
          projectName: sentFromProject?.name ?? null,
          sourcePath: sentFrom.sourcePath,
        }
      : null,
  };
}

/** The owner of the API key that uploaded `versionId`, if a key did; the key itself is not named. */
async function uploadingApiKeyOwner(
  organizationId: string,
  versionId: string,
): Promise<{ name: string | null } | null> {
  const [row] = await db
    .select({
      firstName: schema.users.firstName,
      lastName: schema.users.lastName,
      email: schema.users.email,
    })
    .from(schema.repositorySourceFileVersions)
    .innerJoin(
      schema.organizationApiKeys,
      and(
        eq(schema.organizationApiKeys.id, schema.repositorySourceFileVersions.uploadedByApiKeyId),
        eq(schema.organizationApiKeys.organizationId, organizationId),
      ),
    )
    .leftJoin(schema.users, eq(schema.users.id, schema.organizationApiKeys.createdByUserId))
    .where(eq(schema.repositorySourceFileVersions.id, versionId))
    .limit(1);
  if (!row) {
    return null;
  }
  return {
    name: row.email
      ? formatMemberDisplayName({
          firstName: row.firstName,
          lastName: row.lastName,
          email: row.email,
        })
      : null,
  };
}
