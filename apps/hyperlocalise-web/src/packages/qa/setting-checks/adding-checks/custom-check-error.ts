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
import { RE2JS } from "re2js";

import type { QaCustomCheck } from "../qa-policy";

export type QaCustomCheckError = "pattern_invalid" | "pattern_matches_empty" | "source_invalid";

function compile(pattern: string) {
  try {
    return RE2JS.compile(pattern);
  } catch {
    return null;
  }
}

/**
 * Why go-svc would refuse a rule whose fields are filled in. Rules use RE2 expressions, so this
 * compiles with re2js rather than `RegExp`, which accepts more.
 */
export function qaCustomCheckError(
  rule: Pick<QaCustomCheck, "kind" | "pattern" | "sourcePattern" | "regex">,
): QaCustomCheckError | null {
  if (!rule.regex) return null;
  const pattern = compile(rule.pattern);
  if (!pattern) return "pattern_invalid";
  if (rule.kind === "forbidden" && pattern.matcher("").find()) return "pattern_matches_empty";
  if (rule.sourcePattern && !compile(rule.sourcePattern)) return "source_invalid";
  return null;
}
