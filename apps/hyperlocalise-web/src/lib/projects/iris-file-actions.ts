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
import {
  createPublicTranslationBuildBodySchema,
  type CreatePublicTranslationBuildBody,
} from "@/api/routes/public-translations/public-translations.schema";
import {
  moveProjectFileBodySchema,
  projectFileDeleteQuerySchema,
} from "@/api/routes/project/project.schema";
import type { schema } from "@/lib/database/client";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { isErr } from "@/lib/primitives/result/results";
import {
  grantScopeAllowsAny,
  grantScopeAllowsLocales,
  type ProjectGrantScope,
} from "@/lib/projects/access/project-grant-policy";
import {
  DEFAULT_PROJECT_BRANCH_NAME,
  resolvedProjectBranchName,
} from "@/lib/projects/branches/project-branch-name";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import {
  loadProjectTranslationFileDownload,
  type ProjectTranslationFileDownloadError,
} from "@/lib/projects/files/project-translation-file-download";
import { isProjectLocale, PSEUDO_LOCALE_PATTERN } from "@/lib/projects/files/pseudo-translation";
import { deleteRepositorySourceFile } from "@/lib/projects/files/source-file-delete";
import { moveRepositorySourceFile } from "@/lib/projects/files/source-file-move";
import { asString, fail, ok, type ActionResult } from "@/lib/projects/iris-action-result";
import {
  createProjectTranslationBuild,
  failProjectTranslationBuild,
  getProjectTranslationBuild,
  getProjectTranslationBuildStoredFileId,
  type CreateProjectTranslationBuildError,
} from "@/lib/projects/translation-builds/project-translation-build-service";
import type { TranslationBuildQueue } from "@/lib/workflow/types";

/** The signed-in person and the project, which the caller has checked they can open. */
export type IrisFileActionCaller = {
  project: typeof schema.projects.$inferSelect;
  userId: string;
  /** What their grants allow; null for someone with the whole project. */
  scope: ProjectGrantScope | null;
};

type Payload = Record<string, unknown>;

/** The branch to read from, or null when the project has no such branch. */
async function readableBranch(projectId: string, branch: unknown): Promise<string | null> {
  const name = resolvedProjectBranchName(asString(branch));
  if (name === DEFAULT_PROJECT_BRANCH_NAME) return name;
  const found = await projectBranchService.getByName(projectId, name);
  return isErr(found) ? null : found.value.name;
}

/** The branch to change, or why it can't be changed. */
async function writableBranch(caller: IrisFileActionCaller, branch: string | undefined) {
  await projectBranchService.ensureDefaultBranch({
    organizationId: caller.project.organizationId,
    projectId: caller.project.id,
    createdByUserId: caller.userId,
  });
  const writable = await projectBranchService.assertWritable({
    projectId: caller.project.id,
    branchName: branch,
  });
  if (!isErr(writable)) return { ok: true as const, name: writable.value };
  return {
    ok: false as const,
    error:
      writable.error === "protected_branch"
        ? fail(409, "protected_branch", "This branch is protected.")
        : branchNotFound(),
  };
}

function branchNotFound(): ActionResult {
  return fail(404, "branch_not_found", "Branch not found.");
}

function pseudoLocaleInProject(): ActionResult {
  return fail(
    400,
    "pseudo_locale_in_project",
    "This pseudo-locale is one of the project's locales. Choose another.",
  );
}

function downloadFailure(error: ProjectTranslationFileDownloadError): ActionResult {
  switch (error.code) {
    case "source_file_not_found":
      return fail(404, error.code, "Source file not found");
    case "translations_not_found":
    case "file_variant_not_found":
      return fail(404, "translation_not_found", "No translations found for this locale");
    case "translation_file_unavailable":
      return fail(
        422,
        error.code,
        "The translations could not be written into this source file. Upload the source file again, then retry.",
      );
    case "file_untranslated":
      return fail(404, error.code, "No string of this file has a translation in this locale.");
    case "skip_untranslated_strings_unsupported":
      return fail(
        422,
        error.code,
        "Untranslated strings can only be left out of JSON and YAML files. Download without leaving them out.",
      );
    case "pdf_script_unsupported":
      return fail(422, error.code, error.message);
    case "export_failed":
      return fail(500, error.errorCode, error.message);
    default:
      return assertNever(error);
  }
}

/** One file in one locale, the same file the web app's Download translations gives. */
export async function downloadFile(
  { project }: IrisFileActionCaller,
  payload: Payload,
): Promise<ActionResult> {
  const sourcePath = asString(payload.sourcePath);
  const locale = asString(payload.locale);
  if (!sourcePath || !locale) {
    return fail(400, "invalid_request_body", "source path and locale are required");
  }
  const pseudo = payload.pseudo === true;
  if (pseudo && !PSEUDO_LOCALE_PATTERN.test(locale)) {
    return fail(400, "invalid_request_body", "locale must be a pseudo-locale");
  }
  if (pseudo && isProjectLocale(project, locale)) return pseudoLocaleInProject();
  const branchName = await readableBranch(project.id, payload.branch);
  if (!branchName) return branchNotFound();

  const download = await loadProjectTranslationFileDownload({
    organizationId: project.organizationId,
    projectId: project.id,
    sourcePath,
    locale,
    branchName,
    pseudo,
    approvedOnly: payload.approvedOnly === true,
    skipUntranslatedStrings: payload.skipUntranslatedStrings === true,
    skipUntranslatedFiles: payload.skipUntranslatedFiles === true,
  });
  if (isErr(download)) return downloadFailure(download.error);
  const { content, filename } = download.value;
  const bytes = content instanceof Uint8Array ? content : await new Response(content).arrayBuffer();
  return ok({
    filename,
    contentBase64: Buffer.from(bytes as Uint8Array<ArrayBuffer>).toString("base64"),
  });
}

/** The locales of a build that the grants let someone read, or null when they asked for others. */
function buildLocales(
  { project, scope }: IrisFileActionCaller,
  body: CreatePublicTranslationBuildBody,
): string[] | undefined | null {
  if (!scope || body.pseudo || body.locales?.length) return body.locales;
  const locales = project.targetLocales.filter((locale) =>
    grantScopeAllowsLocales(scope, "read", [locale]),
  );
  return locales.length > 0 ? locales : null;
}

/** Whether the grants cover the locales a build names. One that names none gets those they cover. */
export function grantAllowsTranslationBuild(scope: ProjectGrantScope, payload: Payload): boolean {
  const locales = Array.isArray(payload.locales) ? payload.locales.map(asString) : [];
  return payload.pseudo === true || locales.length === 0
    ? grantScopeAllowsAny(scope, "read")
    : grantScopeAllowsLocales(scope, "read", locales);
}

function buildFailure(error: CreateProjectTranslationBuildError): ActionResult {
  switch (error.code) {
    case "locale_not_in_project":
      return fail(400, error.code, "The locale is not one of the project's target locales.");
    case "pseudo_locale_in_project":
      return pseudoLocaleInProject();
    case "source_file_not_found":
      return fail(404, error.code, "Source file not found");
    case "no_files_to_build":
      return fail(400, error.code, "The build has no files to write.");
    case "build_too_large":
      return fail(
        400,
        error.code,
        `A build can write at most ${error.maxFiles} files. Choose fewer files or locales.`,
      );
    default:
      return assertNever(error);
  }
}

/** Starts a build of several files or locales as one zip. */
export async function createTranslationBuild(
  caller: IrisFileActionCaller,
  payload: Payload,
  queue: TranslationBuildQueue,
): Promise<ActionResult> {
  const { project } = caller;
  const body = createPublicTranslationBuildBodySchema.safeParse(payload);
  if (!body.success) {
    return fail(400, "invalid_request_body", "The files and locales to download are invalid");
  }
  const locales = buildLocales(caller, body.data);
  if (locales === null) {
    return fail(403, "project_grant_forbidden", "Your access to this project does not allow this");
  }
  const branchName = await readableBranch(project.id, body.data.branch);
  if (!branchName) return branchNotFound();
  const { branch: _branch, ...options } = body.data;
  const created = await createProjectTranslationBuild({
    ...options,
    organizationId: project.organizationId,
    projectId: project.id,
    projectSourceLocale: project.sourceLocale,
    projectTargetLocales: project.targetLocales,
    createdByUserId: caller.userId,
    locales,
    branchName,
  });
  if (isErr(created)) return buildFailure(created.error);
  try {
    await queue.enqueue({
      organizationId: project.organizationId,
      projectId: project.id,
      buildId: created.value.id,
    });
  } catch {
    await failProjectTranslationBuild(created.value.id, "build_not_started");
    return fail(503, "build_not_started", "The download could not be started. Try again.");
  }
  return ok({ build: created.value }, 202);
}

function buildOf({ project, userId, scope }: IrisFileActionCaller, payload: Payload) {
  return {
    organizationId: project.organizationId,
    projectId: project.id,
    buildId: asString(payload.buildId),
    // Someone held to some languages sees only the builds they started.
    ...(scope ? { createdByUserId: userId } : {}),
  };
}

/** Where a build stands. */
export async function readTranslationBuild(
  caller: IrisFileActionCaller,
  payload: Payload,
): Promise<ActionResult> {
  const build = await getProjectTranslationBuild(buildOf(caller, payload));
  return build ? ok({ build }) : fail(404, "build_not_found", "Build not found.");
}

/** The stored file of a finished build's zip, which go-svc makes a link to. */
export async function readTranslationBuildArchive(
  caller: IrisFileActionCaller,
  payload: Payload,
): Promise<ActionResult> {
  const archive = await getProjectTranslationBuildStoredFileId(buildOf(caller, payload));
  if (!isErr(archive)) return ok({ storedFileId: archive.value });
  switch (archive.error.code) {
    case "build_not_found":
      return fail(404, archive.error.code, "Build not found.");
    case "build_not_finished":
      return fail(409, archive.error.code, "The build is still running.");
    case "build_failed":
      return fail(409, archive.error.code, "The build failed.");
    default:
      return assertNever(archive.error);
  }
}

/** Deletes a file, with its strings and translations, from one branch. */
export async function deleteFile(
  caller: IrisFileActionCaller,
  payload: Payload,
): Promise<ActionResult> {
  const query = projectFileDeleteQuerySchema.safeParse(payload);
  if (!query.success) return fail(400, "invalid_request_body", "source path is required");
  const branch = await writableBranch(caller, query.data.branch);
  if (!branch.ok) return branch.error;
  const deleted = await deleteRepositorySourceFile({
    organizationId: caller.project.organizationId,
    projectId: caller.project.id,
    sourcePath: query.data.sourcePath,
    branchName: branch.name,
    actorUserId: caller.userId,
  });
  return isErr(deleted)
    ? fail(404, deleted.error.code, "Source file not found")
    : ok({ deleted: true, sourcePath: query.data.sourcePath });
}

/** Renames or moves a file, which keeps its strings, translations and jobs. */
export async function moveFile(
  caller: IrisFileActionCaller,
  payload: Payload,
): Promise<ActionResult> {
  const body = moveProjectFileBodySchema.safeParse(payload);
  if (!body.success) {
    return fail(400, "invalid_request_body", "source path and new source path are required");
  }
  const branch = await writableBranch(caller, body.data.branch);
  if (!branch.ok) return branch.error;
  const moved = await moveRepositorySourceFile({
    organizationId: caller.project.organizationId,
    projectId: caller.project.id,
    sourcePath: body.data.sourcePath,
    newSourcePath: body.data.newSourcePath,
    branchName: branch.name,
  });
  if (!isErr(moved)) return ok({ file: { sourcePath: moved.value.sourcePath } });
  switch (moved.error.code) {
    case "source_file_not_found":
      return fail(404, moved.error.code, "Source file not found");
    case "source_path_taken":
      return fail(409, moved.error.code, "Another file is already at that path.");
    case "unsupported_file":
      return fail(400, moved.error.code, "Unsupported source file format.");
    case "source_path_format_mismatch":
      return fail(400, moved.error.code, "The new path must keep the file's format.");
    case "source_file_connector_synced":
      return fail(
        409,
        moved.error.code,
        "This file is kept in sync with a connected app, so it can't be renamed or moved here.",
      );
    default:
      return assertNever(moved.error);
  }
}
