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
 * Formats whose strings keep leading and trailing whitespace exactly as written: Apple
 * `.strings`, gettext PO/POT and Java `.properties`. A change to that whitespace alone is a
 * source change there, while other formats trim it on read.
 */
const EDGE_WHITESPACE_SIGNIFICANT_EXTENSIONS = new Set([".strings", ".po", ".pot", ".properties"]);

export function sourceEdgeWhitespaceSignificant(sourcePath: string): boolean {
  const name = sourcePath.toLowerCase();
  const dot = name.lastIndexOf(".");
  return dot >= 0 && EDGE_WHITESPACE_SIGNIFICANT_EXTENSIONS.has(name.slice(dot));
}
