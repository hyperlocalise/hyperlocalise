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
/**
 * The email addresses in text that people typed or pasted: on lines, or between commas, semicolons
 * or spaces, also as "Mina Chen <mina@example.com>". What isn't an address is kept in `invalid`.
 */
export function parseEmails(text: string): { emails: string[]; invalid: string[] } {
  const parts = text
    .split(/[,;\n]+/)
    .flatMap((part) => /<([^<>]*)>/.exec(part)?.[1]?.trim() ?? part.trim().split(/\s+/))
    .filter((part) => part.length > 0);
  const emails = new Map<string, string>();
  const invalid = new Set<string>();
  for (const part of parts) {
    if (!/^[^\s@]+@[^\s@]+$/.test(part)) invalid.add(part);
    else if (!emails.has(part.toLowerCase())) emails.set(part.toLowerCase(), part);
  }
  return { emails: [...emails.values()], invalid: [...invalid] };
}
