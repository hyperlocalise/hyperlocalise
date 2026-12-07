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
import { notFoundResponse, type JsonContext } from "@/api/response.schema";

export function memoryNotFoundResponse(c: { json: JsonContext["json"] }) {
  return notFoundResponse(c, "memory_not_found", "Translation memory not found");
}
