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
import { hasCapability } from "@/api/auth/policy";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import {
  grantScopeAllowsLocale,
  type ProjectGrantScope,
} from "@/lib/projects/access/project-grant-policy";
import {
  defaultTranslationImportStatus,
  isApprovingTranslationImportStatus,
  type TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";

/**
 * Whether a person may approve what they import into one language: an approving role
 * (`reviews:approve`), and for someone here only through grants, an approve grant on it.
 */
export function canApproveImportedTranslations(input: {
  role: OrganizationMembershipRole;
  access: { kind: "full" } | { kind: "grant"; scope: ProjectGrantScope };
  locale: string;
}): boolean {
  if (!hasCapability(input.role, "reviews:approve")) {
    return false;
  }
  return (
    input.access.kind === "full" ||
    grantScopeAllowsLocale(input.access.scope, "approve", input.locale)
  );
}

/**
 * The status an import runs with: what the person chose (changed rows to review when they chose
 * nothing), and never more than review for someone who may not approve.
 */
export function effectiveTranslationImportStatus(
  requested: TranslationImportStatus | undefined,
  canApprove: boolean,
): TranslationImportStatus {
  const status = requested ?? defaultTranslationImportStatus;
  return canApprove || !isApprovingTranslationImportStatus(status) ? status : "needs_review";
}

/** The error code when someone who may not approve asks an import to replace approved text. */
export const OVERWRITE_APPROVED_FORBIDDEN = "overwrite_approved_forbidden";

export const overwriteApprovedForbiddenMessage =
  "Only people who can approve translations in this language can replace approved translations.";
