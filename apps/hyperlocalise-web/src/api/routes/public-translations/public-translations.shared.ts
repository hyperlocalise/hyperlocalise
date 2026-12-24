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
import type { Context } from "hono";

import { resolveCallerProjectAccessLevel } from "@/api/auth/team-access";
import type { ApiAuthContext } from "@/api/auth/workos";
import {
  badRequestResponse,
  forbiddenResponse,
  internalErrorResponse,
  JsonContext,
  notFoundResponse,
} from "@/api/response.schema";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { isErr } from "@/lib/primitives/result/results";
import {
  DEFAULT_PROJECT_BRANCH_NAME,
  resolvedProjectBranchName,
} from "@/lib/projects/branches/project-branch-name";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import {
  grantScopeAllowsAny,
  grantScopeAllowsLocales,
  type ProjectGrantAction,
} from "@/lib/projects/access/project-grant-policy";
import type { TranslationFileImportState } from "@/lib/projects/files/translation-file-import-state-schema";
import type {
  ProjectTranslationFileDownload,
  ProjectTranslationFileDownloadError,
} from "@/lib/projects/files/project-translation-file-download";
import type {
  CreateProjectTranslationBuildError,
  ProjectTranslationBuildArchiveError,
} from "@/lib/projects/translation-builds/project-translation-build-service";

export function invalidTranslationPayloadResponse(c: JsonContext) {
  return badRequestResponse(c, "invalid_translation_payload");
}

export function localeNotInProjectResponse(c: JsonContext) {
  return badRequestResponse(
    c,
    "locale_not_in_project",
    "The locale is not one of the project's target locales.",
  );
}

/** The same answer as the public API's own string and review routes. */
export function localeForbiddenResponse(c: JsonContext) {
  return forbiddenResponse(
    c,
    "locale_forbidden",
    "This project is shared with you for other languages",
  );
}

export function projectNotFoundResponse(c: JsonContext) {
  return notFoundResponse(c, "project_not_found");
}

export function sourceFileTooLargeResponse(c: JsonContext, maxKeyCount: number) {
  return c.json(
    {
      error: "source_file_too_large",
      message: `Source file exceeds the maximum of ${maxKeyCount} keys`,
    },
    422,
  );
}

export function sourceFileNotFoundResponse(c: JsonContext) {
  return notFoundResponse(c, "source_file_not_found", "Source file not found");
}

export function fileVariantNotFoundResponse(c: JsonContext) {
  return notFoundResponse(
    c,
    "file_variant_not_found",
    "No translated file has been saved for this source file and locale.",
  );
}

/** The translations could not be written into the source file, in its own format. */
export function translationFileUnavailableResponse(c: JsonContext) {
  return c.json(
    {
      error: "translation_file_unavailable",
      message:
        "The translations could not be written into this source file. Upload the source file again, then retry.",
    },
    422,
  );
}

export function translationsNotFoundResponse(c: JsonContext) {
  return notFoundResponse(
    c,
    "translations_not_found",
    "No translations are available for this source file and locale.",
  );
}

export function branchNotFoundResponse(c: JsonContext) {
  return notFoundResponse(c, "branch_not_found", "Branch not found.");
}

/**
 * The branch an export reads, or `null` when the project has no active branch of that name.
 * The default branch always exists, even before its row is created.
 */
export async function resolveExportBranch(
  projectId: string,
  branch: string | null | undefined,
): Promise<string | null> {
  const name = resolvedProjectBranchName(branch);
  if (name === DEFAULT_PROJECT_BRANCH_NAME) {
    return name;
  }
  const found = await projectBranchService.getByName(projectId, name);
  return isErr(found) ? null : found.value.name;
}

/**
 * Whether the key's owner may take the action in every one of these languages. A project can limit
 * its owning team to some languages, which the project gate alone does not check.
 */
export async function callerAllowsLocales(
  access: ApiAuthContext,
  projectId: string,
  action: ProjectGrantAction,
  locales: readonly string[],
) {
  const level = await resolveCallerProjectAccessLevel(access, projectId);
  return level.kind === "full" || grantScopeAllowsLocales(level.scope, action, locales);
}

/**
 * Whether the caller may read a build. A pseudo-translation has only source text, which everyone
 * who can read one of the project's languages can read.
 */
export async function callerAllowsBuild(
  access: ApiAuthContext,
  projectId: string,
  build: { locales: readonly string[]; pseudo?: unknown },
) {
  const level = await resolveCallerProjectAccessLevel(access, projectId);
  return (
    level.kind === "full" ||
    (build.pseudo
      ? grantScopeAllowsAny(level.scope, "read")
      : grantScopeAllowsLocales(level.scope, "read", build.locales))
  );
}

/** The response with a file to save. */
export function translationFileDownloadResponse(
  c: Context,
  download: ProjectTranslationFileDownload,
  headers: Record<string, string> = {},
) {
  return c.body(download.content, 200, {
    ...download.headers,
    "Content-Type": download.contentType,
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(download.filename)}`,
    ...headers,
  });
}

/** The response for a file download that could not be written. */
export function translationFileDownloadErrorResponse(
  c: JsonContext,
  error: ProjectTranslationFileDownloadError,
) {
  switch (error.code) {
    case "source_file_not_found":
      return sourceFileNotFoundResponse(c);
    case "translations_not_found":
      return translationsNotFoundResponse(c);
    case "file_variant_not_found":
      return fileVariantNotFoundResponse(c);
    case "translation_file_unavailable":
      return translationFileUnavailableResponse(c);
    case "file_untranslated":
      return notFoundResponse(
        c,
        "file_untranslated",
        "No string of this file has a translation in this locale.",
      );
    case "skip_untranslated_strings_unsupported":
      return c.json(
        {
          error: "skip_untranslated_strings_unsupported",
          message:
            "Untranslated strings can only be left out of JSON and YAML files. Download without skipUntranslatedStrings.",
        },
        422,
      );
    case "pdf_script_unsupported":
      return c.json({ error: "pdf_script_unsupported", message: error.message }, 422);
    case "export_failed":
      return internalErrorResponse(c, error.errorCode, error.message);
    default:
      return assertNever(error);
  }
}

export function pseudoLocaleInProjectResponse(c: JsonContext) {
  return badRequestResponse(
    c,
    "pseudo_locale_in_project",
    "The project already has this pseudo-translation locale. Choose another.",
  );
}

/** The response for a build that could not be created. */
export function createTranslationBuildErrorResponse(
  c: JsonContext,
  error: CreateProjectTranslationBuildError,
) {
  switch (error.code) {
    case "locale_not_in_project":
      return localeNotInProjectResponse(c);
    case "pseudo_locale_in_project":
      return pseudoLocaleInProjectResponse(c);
    case "source_file_not_found":
      return sourceFileNotFoundResponse(c);
    case "no_files_to_build":
      return badRequestResponse(c, "no_files_to_build", "The build has no files to write.");
    case "build_too_large":
      return badRequestResponse(
        c,
        "build_too_large",
        `A build can write at most ${error.maxFiles} files. Choose fewer files or locales.`,
      );
    default:
      return assertNever(error);
  }
}

/** The response for a build archive that cannot be downloaded. */
export function translationBuildArchiveErrorResponse(
  c: JsonContext,
  error: ProjectTranslationBuildArchiveError,
) {
  switch (error.code) {
    case "build_not_found":
      return notFoundResponse(c, "build_not_found", "Build not found.");
    case "build_not_finished":
      return c.json({ error: "build_not_finished", message: "The build is still running." }, 409);
    case "build_failed":
      return c.json({ error: "build_failed", message: "The build failed." }, 409);
    default:
      return assertNever(error);
  }
}

/**
 * The `status` and `error` of an import, beside its `state`. Released CLIs wait while `status` is
 * `queued` or `running`, and take every other value, or a state's own such as `importing`, as the end.
 */
export function publicTranslationImportProgress(state: TranslationFileImportState) {
  switch (state.status) {
    case "queued":
    case "waiting_for_source":
      return { status: "queued" as const, error: null };
    case "importing":
      return { status: "running" as const, error: null };
    case "imported":
      return { status: "imported" as const, error: null };
    case "failed":
      return { status: "failed" as const, error: state.error };
    default:
      return assertNever(state);
  }
}
