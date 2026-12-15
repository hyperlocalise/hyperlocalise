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
import { err, ok, type Result } from "@/lib/primitives/result/results";

import { canonicalizeLocale } from "./locales";

export type JobLocaleValidationError = {
  code: string;
  message: string;
};

type ProjectLocaleScope = {
  source: "native" | "external_tms";
  sourceLocale: string | null;
  targetLocales: string[];
};

type JobLocaleInput = {
  sourceLocale: string;
  targetLocales: string[];
};

function localeKey(locale: string) {
  return locale.trim().toLowerCase();
}

function projectAllowsLocale(
  project: ProjectLocaleScope,
  locale: string,
  role: "source" | "target",
) {
  if (project.source === "external_tms") {
    const allowed =
      role === "source"
        ? project.sourceLocale
          ? [project.sourceLocale]
          : []
        : project.targetLocales;
    return allowed.some((entry) => entry === locale);
  }

  const canonical = canonicalizeLocale(locale);
  if (!canonical) {
    return false;
  }

  if (role === "source") {
    return project.sourceLocale ? localeKey(project.sourceLocale) === localeKey(canonical) : true;
  }

  if (project.targetLocales.length === 0) {
    return true;
  }

  return project.targetLocales.some((entry) => localeKey(entry) === localeKey(canonical));
}

/**
 * Validates translation job locales against a project's configured locale scope.
 * External TMS projects use exact provider locale IDs; native projects use canonical BCP-47.
 */
export function validateJobLocalesAgainstProject(
  project: ProjectLocaleScope,
  input: JobLocaleInput,
): Result<void, JobLocaleValidationError> {
  if (project.source === "external_tms") {
    if (project.sourceLocale && input.sourceLocale !== project.sourceLocale) {
      return err({
        code: "job_source_locale_not_in_project",
        message: "Source locale must match the synced TMS project source locale",
      });
    }

    if (project.targetLocales.length > 0) {
      const invalidTargets = input.targetLocales.filter(
        (locale) => !project.targetLocales.includes(locale),
      );
      if (invalidTargets.length > 0) {
        return err({
          code: "job_target_locale_not_in_project",
          message: `Target locales must be configured on the project: ${invalidTargets.join(", ")}`,
        });
      }
    }

    if (new Set(input.targetLocales).size !== input.targetLocales.length) {
      return err({
        code: "duplicate_job_target_locales",
        message: "Target locales must be unique",
      });
    }

    return ok(undefined);
  }

  const sourceLocale = canonicalizeLocale(input.sourceLocale);
  if (!sourceLocale) {
    return err({
      code: "invalid_job_source_locale",
      message: "Invalid source locale",
    });
  }

  if (!projectAllowsLocale(project, sourceLocale, "source")) {
    return err({
      code: "job_source_locale_not_in_project",
      message: "Source locale must match the project source locale",
    });
  }

  const normalizedTargets: string[] = [];
  for (const raw of input.targetLocales) {
    const canonical = canonicalizeLocale(raw);
    if (!canonical) {
      return err({
        code: "invalid_job_target_locale",
        message: `Invalid target locale: ${raw}`,
      });
    }

    if (!projectAllowsLocale(project, canonical, "target")) {
      return err({
        code: "job_target_locale_not_in_project",
        message: `Target locale is not enabled on this project: ${canonical}`,
      });
    }

    normalizedTargets.push(canonical);
  }

  if (normalizedTargets.some((locale) => localeKey(locale) === localeKey(sourceLocale))) {
    return err({
      code: "job_source_in_targets",
      message: "Source locale cannot appear in target locales",
    });
  }

  const uniqueTargetKeys = new Set(normalizedTargets.map((locale) => localeKey(locale)));
  if (uniqueTargetKeys.size !== normalizedTargets.length) {
    return err({
      code: "duplicate_job_target_locales",
      message: "Target locales must be unique",
    });
  }

  return ok(undefined);
}

/**
 * Resolves a requested target locale to the project's stored spelling (HL-1150), so `pt-br` or
 * `pt_BR` find `pt-BR` translations. Returns null when the locale is not one of the project's
 * targets, so callers refuse it instead of silently falling back to the source text. A native
 * project with no targets configured accepts any valid locale, in its canonical form, as jobs do.
 */
export function resolveProjectTargetLocale(
  project: ProjectLocaleScope,
  locale: string,
): string | null {
  const requested = locale.trim();
  if (!requested) {
    return null;
  }
  const exact = project.targetLocales.find((entry) => entry === requested);
  if (exact) {
    return exact;
  }
  const canonical = canonicalizeLocale(requested.replaceAll("_", "-"));
  const requestedKey = localeKey(canonical ?? requested.replaceAll("_", "-"));
  const match = project.targetLocales.find((entry) => {
    const entryCanonical = canonicalizeLocale(entry.replaceAll("_", "-"));
    return localeKey(entryCanonical ?? entry.replaceAll("_", "-")) === requestedKey;
  });
  if (match) {
    return match;
  }
  if (project.source === "native" && project.targetLocales.length === 0) {
    return canonical;
  }
  return null;
}
