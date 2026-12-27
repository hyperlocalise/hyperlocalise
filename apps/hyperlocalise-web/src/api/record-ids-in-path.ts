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
 * The shape of the IDs this platform makes: a UUID, with or without a prefix such as "project_".
 * Anything else in a path may be a name, a slug or another system's ID. go-svc has the same rule in
 * `internal/servicelog/path.go`.
 */
const RECORD_ID = /^(?:[a-z]+_)*[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** The record IDs in a request's path, under the names its route template gives them. */
export function recordIdsInPath(template: string, path: string): Record<string, string> {
  const values = path.split("/");
  const ids: Record<string, string> = {};
  for (const [index, segment] of template.split("/").entries()) {
    // From here on, one segment of the template can stand for several of the path.
    if (segment.includes("*") || segment.includes("{")) {
      break;
    }
    const value = values[index];
    if (segment.startsWith(":") && value && RECORD_ID.test(value)) {
      ids[segment.slice(1)] = value;
    }
  }
  return ids;
}
