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

import { mcpToolError } from "@/api/routes/mcp/mcp-tool-result";
import {
  grantScopeAllowsLocale,
  type ProjectGrantAction,
} from "@/lib/projects/access/project-grant-policy";
import type { ProjectAccessLevel } from "@/lib/projects/access/project-grant-scope";

/**
 * Whether the caller's access (`resolveCallerProjectAccessLevel`) allows the action in this
 * language. Access is full, or limited to some languages by project access grants or the owning
 * team's languages, as the app and go-svc check it.
 */
export function accessAllowsLocale(
  access: ProjectAccessLevel,
  action: ProjectGrantAction,
  locale: string,
): boolean {
  return access.kind === "full" || grantScopeAllowsLocale(access.scope, action, locale);
}

/**
 * Whether the caller may take the action in this language of the project: one of the project's
 * languages, and within their access.
 */
export function projectAllowsLocale(
  project: { targetLocales: readonly string[]; access: ProjectAccessLevel },
  action: ProjectGrantAction,
  locale: string,
): boolean {
  return (
    project.targetLocales.includes(locale) && accessAllowsLocale(project.access, action, locale)
  );
}

export function mcpLocaleForbidden() {
  return mcpToolError("locale_forbidden", "You cannot change translations in this language");
}

/** The same refusal as the editor's, from go-svc. */
export function mcpOutsideAssignedTask() {
  return mcpToolError(
    "outside_assigned_task",
    "This string is not part of an open task of yours in this language",
  );
}

export function mcpLocaleReadForbidden() {
  return mcpToolError("locale_forbidden", "You cannot read translations in this language");
}
