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
import type { GoSvcRequestOptions } from "./go-svc-client.types";
import type { GoSvcRequest } from "./go-svc-request";

export class GoSvcPseudoApi {
  constructor(private readonly request: GoSvcRequest) {}

  /** Pseudo-translates strings of one source file; the answer keeps their order. */
  translate(
    input: {
      /** A pseudo-locale, whose region says how the text changes. */
      locale: string;
      /** Its extension decides which syntax is kept. */
      sourcePath: string;
      placeholderPatterns: readonly string[];
      texts: readonly string[];
    },
    options: GoSvcRequestOptions = {},
  ): Promise<{ texts: string[] }> {
    return this.request.json("/internal/pseudo-translate", {
      method: "POST",
      body: input,
      ...options,
    });
  }
}
