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

/** Mailchimp campaigns and templates have no locale. Use the native project source. */
export function resolveMailchimpSourceLocale(projectSourceLocale?: string | null): string {
  return projectSourceLocale?.trim() || "en";
}

export function mailchimpCopyName(sourceName: string, locale: string): string {
  const base = sourceName.trim() || "Content";
  return `${base} [${locale.trim() || "locale"}]`;
}

/**
 * Whether a name ends as `mailchimpCopyName` writes it. "Newsletter [March]" is a source of its own.
 * Matches bracketedLocaleCopyName in go-svc, which lists what people can choose.
 */
export function isMailchimpLocaleCopyName(name: string): boolean {
  return /\[[a-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})*\]$/.test(name.trim());
}
