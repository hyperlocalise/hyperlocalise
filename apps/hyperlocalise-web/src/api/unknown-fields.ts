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
import type { z } from "zod";

import { badRequestResponse, type JsonContext } from "@/api/response.schema";

/**
 * The fields a strict schema refused because it does not know them, as dotted paths such as
 * `customFields` or `fileInput.notes`. Public API bodies are strict so a misspelt or unsupported
 * field is refused instead of silently dropped.
 */
export function unknownFieldPaths(error: z.ZodError): string[] {
  const paths = new Set<string>();
  const visit = (issues: readonly z.core.$ZodIssue[]) => {
    for (const issue of issues) {
      if (issue.code === "unrecognized_keys") {
        const prefix = issue.path.map(String).join(".");
        for (const key of issue.keys) paths.add(prefix ? `${prefix}.${key}` : key);
      } else if (issue.code === "invalid_union") {
        for (const branch of issue.errors) visit(branch);
      }
    }
  };
  visit(error.issues);
  return [...paths];
}

/**
 * A 400 for an invalid public API body. When the body has fields the schema does not know, the
 * message names them and `details.unknownFields` lists them.
 */
export function invalidPublicBodyResponse(
  c: JsonContext,
  code: string,
  error: z.ZodError,
  message: string,
  details?: Record<string, unknown>,
) {
  const unknownFields = unknownFieldPaths(error);
  if (unknownFields.length === 0) {
    return badRequestResponse(c, code, message, details);
  }
  const label = unknownFields.length === 1 ? "Unknown field" : "Unknown fields";
  return badRequestResponse(c, code, `${label}: ${unknownFields.join(", ")}`, {
    ...details,
    unknownFields,
  });
}
