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

const INVARIANT_PREFIX = /^translation invariant violation:\s*/i;
const DEBUG_MARKER = " | source=";
const PARITY_MISMATCH = /^(.+ parity mismatch) \((expected .+?, got .+)\)\s*$/i;
const DESCRIPTIVE_PARENTHETICAL = /\((.+?)\)\s*$/;

export function humanizeQaFindingMessage(message: string): string {
  if (!INVARIANT_PREFIX.test(message)) return message;

  const debugIndex = message.indexOf(DEBUG_MARKER);
  const withoutDebug = (debugIndex === -1 ? message : message.slice(0, debugIndex)).trim();
  const unprefixed = withoutDebug.replace(INVARIANT_PREFIX, "").trim();

  const parity = unprefixed.match(PARITY_MISMATCH);
  if (parity?.[1] && parity[2]) {
    return capitalize(`${parity[1]}: ${parity[2]}`);
  }

  const parenthetical = unprefixed.match(DESCRIPTIVE_PARENTHETICAL);
  const detail = parenthetical?.[1]?.trim() ?? "";
  const body = detail && !/^(expected|got)\b/i.test(detail) ? detail : unprefixed;
  if (!body) return unprefixed || message;
  return capitalize(body);
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

const WHITESPACE_PROFILE_MISMATCH = /whitespace profile mismatch \(([^)]*)\)/i;

/** Which parts of a whitespace check failed: the edges, or the non-breaking space count. */
export type WhitespaceMismatch = { leading: boolean; trailing: boolean; nbsp: boolean };

/** Reads a whitespace check's finding message; null when the finding is about something else. */
export function parseWhitespaceMismatch(message: string): WhitespaceMismatch | null {
  const detail = message.match(WHITESPACE_PROFILE_MISMATCH)?.[1];
  if (!detail) return null;
  const mismatch = {
    leading: /leading whitespace/i.test(detail),
    trailing: /trailing whitespace/i.test(detail),
    nbsp: /non-breaking space/i.test(detail),
  };
  return mismatch.leading || mismatch.trailing || mismatch.nbsp ? mismatch : null;
}

/** The `&nbsp;` spellings the Go whitespace check turns into U+00A0 before counting. */
const NBSP_ENTITY = /&(?:nbsp|NBSP|Nbsp);/g;

/**
 * Non-breaking spaces (U+00A0) in a text, counted as the whitespace check counts them:
 * `&nbsp;` entities count too (see normalizeProfileText in internal/i18n/segmentvalidate/profile.go).
 */
export function countNonBreakingSpaces(text: string): number {
  return text.replace(NBSP_ENTITY, "\u00a0").split("\u00a0").length - 1;
}
