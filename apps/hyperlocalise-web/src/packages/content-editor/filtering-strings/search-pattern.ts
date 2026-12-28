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
 */
import { RE2JS } from "re2js";

/**
 * Whether go-svc takes the search as a regular expression. It has RE2 expressions, so this compiles
 * with re2js rather than `RegExp`, which accepts more.
 */
export function isSearchPattern(search: string): boolean {
  try {
    RE2JS.compile(search.trim());
    return true;
  } catch {
    return false;
  }
}
