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
import { readApiResponseError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import type { PseudoTranslationOptions } from "@/lib/projects/files/pseudo-translation";
import type { ProjectTranslationBuildRecord } from "@/lib/projects/translation-builds/project-translation-build-service";

/** How often the dialog checks a running build. */
export const TRANSLATION_BUILD_POLL_INTERVAL_MS = 1_500;

export type StartTranslationBuildInput = {
  organizationSlug: string;
  projectId: string;
  locales?: string[];
  sourcePaths?: string[];
  branch?: string | null;
  approvedOnly?: boolean;
  skipUntranslatedStrings?: boolean;
  skipUntranslatedFiles?: boolean;
  /** Builds a pseudo-translation, without `locales`. */
  pseudo?: PseudoTranslationOptions;
  fallbackMessage: string;
};

/** Starts a build of the chosen files and locales as one zip. */
export async function startTranslationBuild(
  input: StartTranslationBuildInput,
): Promise<ProjectTranslationBuildRecord> {
  const response = await apiClient.api.orgs[":organizationSlug"].projects[
    ":projectId"
  ].files.translations.builds.$post({
    param: { organizationSlug: input.organizationSlug, projectId: input.projectId },
    json: {
      locales: input.locales,
      sourcePaths: input.sourcePaths,
      branch: input.branch ?? undefined,
      approvedOnly: input.approvedOnly,
      skipUntranslatedStrings: input.skipUntranslatedStrings,
      skipUntranslatedFiles: input.skipUntranslatedFiles,
      pseudo: input.pseudo,
    },
  });
  if (response.status !== 202) {
    throw await readApiResponseError(response, input.fallbackMessage);
  }
  const body = await response.json();
  return body.build;
}

/** Reads where one build stands. */
export async function fetchTranslationBuild(input: {
  organizationSlug: string;
  projectId: string;
  buildId: string;
  fallbackMessage: string;
}): Promise<ProjectTranslationBuildRecord> {
  const response = await apiClient.api.orgs[":organizationSlug"].projects[
    ":projectId"
  ].files.translations.builds[":buildId"].$get({
    param: {
      organizationSlug: input.organizationSlug,
      projectId: input.projectId,
      buildId: input.buildId,
    },
  });
  if (response.status !== 200) {
    throw await readApiResponseError(response, input.fallbackMessage);
  }
  const body = await response.json();
  return body.build;
}

/** Same-origin URL of a finished build's zip. */
export function translationBuildDownloadHref(input: {
  organizationSlug: string;
  projectId: string;
  buildId: string;
}): string {
  return `/api/orgs/${encodeURIComponent(input.organizationSlug)}/projects/${encodeURIComponent(input.projectId)}/files/translations/builds/${encodeURIComponent(input.buildId)}/download`;
}

/** Polls a build until it finishes or fails. */
export async function waitForTranslationBuild(input: {
  organizationSlug: string;
  projectId: string;
  buildId: string;
  fallbackMessage: string;
  signal?: AbortSignal;
}): Promise<ProjectTranslationBuildRecord> {
  for (;;) {
    const build = await fetchTranslationBuild(input);
    if (build.status === "finished" || build.status === "failed") {
      return build;
    }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(resolve, TRANSLATION_BUILD_POLL_INTERVAL_MS);
      input.signal?.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          reject(input.signal?.reason ?? new Error("aborted"));
        },
        { once: true },
      );
    });
  }
}
