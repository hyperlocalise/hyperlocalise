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
import { createHash } from "node:crypto";

import { normalizeSourcePath } from "@/lib/file-storage/records";

import type { LoopsResourceKind } from "./constants";

export function hashLoopsContent(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function slugifyLoopsPathSegment(value: string, fallback: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || fallback.trim() || "item";
}

function loopsSourcePathToken(id: string): string {
  return createHash("sha256").update(id).digest("hex").slice(0, 8);
}

export function buildLoopsEmailSourcePath(input: {
  kind: LoopsResourceKind;
  id: string;
  name?: string | null;
  parentSlug?: string | null;
}): string {
  const slug = slugifyLoopsPathSegment(input.name ?? "", input.id);
  const token = loopsSourcePathToken(`${input.kind}:${input.id}`);
  if (input.kind === "transactional") {
    return normalizeSourcePath(`loops/transactional/${slug}-${token}.html`);
  }
  if (input.kind === "campaign") {
    return normalizeSourcePath(`loops/campaigns/${slug}-${token}.html`);
  }
  const parent = slugifyLoopsPathSegment(input.parentSlug ?? "", "workflow");
  return normalizeSourcePath(`loops/workflows/${parent}/${slug}-${token}.html`);
}

/** Locale copies are named `{source} [{locale}]`, matching the Loops dashboard convention. */
export function loopsEmailCopyName(sourceName: string, locale: string): string {
  const base = sourceName.trim() || "Email";
  return `${base} [${locale.trim() || "locale"}]`;
}

const languageNames = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });

/** Whether a name ends with a language, as those of our copies do. "Promo [Q4]" does not. */
export function isLoopsLocaleCopyName(name: string): boolean {
  const locale = /\[([a-z]{2,3}(?:[-_][A-Za-z0-9]+)*)\]$/.exec(name.trim())?.[1];
  if (!locale) {
    return false;
  }
  const language = locale.split(/[-_]/)[0] ?? "";
  return languageNames.of(language) !== undefined;
}

/**
 * Loops only accepts an ISO 639-1 `languageCode` (`en`, `fr`), so project
 * locales map via the primary subtag (`fr-FR` writes `fr`). The full tag
 * still names the locale copy (`{source} [{locale}]`). A language that has only
 * a three-letter code, such as `fil`, has none.
 */
export function toLoopsLanguageCode(locale: string): string | null {
  const primary = locale.trim().split(/[-_]/)[0]?.toLowerCase() ?? "";
  return /^[a-z]{2}$/.test(primary) ? primary : null;
}

/**
 * Compare the `languageCode` stored on a Loops email message against the
 * requested code. Loops returns the label verbatim when it sticks; a missing
 * or different value (e.g. `en` after pushing `zh`) means the copy landed
 * without its language label and the dashboard picker falls back to EN.
 */
export function isLoopsLanguageCodeMismatch(
  stored: string | null | undefined,
  requested: string,
): boolean {
  const normalizedStored = stored?.trim().toLowerCase();
  const normalizedRequested = requested.trim().toLowerCase();
  if (!normalizedRequested) {
    return false;
  }
  if (!normalizedStored) {
    return true;
  }
  return normalizedStored !== normalizedRequested;
}
