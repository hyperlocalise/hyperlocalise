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
import { loadPipesApiKey } from "@/lib/pipes/accounts";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";

import { WEBFLOW_PIPES_SLUG } from "./constants";
import type { WebflowPipesError } from "./types";

const PIPES_UNAVAILABLE: WebflowPipesError = {
  code: "webflow_pipes_unavailable",
  message: "Webflow isn't available right now. Contact support if this continues.",
};

const WEBFLOW_NOT_CONNECTED: WebflowPipesError = {
  code: "webflow_not_connected",
  message: "Connect Webflow in Integrations before using it.",
};

const WEBFLOW_NEEDS_REAUTHORIZATION: WebflowPipesError = {
  code: "webflow_pipes_needs_reauthorization",
  message: "Reconnect Webflow in Integrations, then try again.",
};

function mapPipesError(code: string): WebflowPipesError {
  if (code === "pipes_not_connected") {
    return WEBFLOW_NOT_CONNECTED;
  }
  if (code === "pipes_needs_reauthorization") {
    return WEBFLOW_NEEDS_REAUTHORIZATION;
  }
  return PIPES_UNAVAILABLE;
}

export async function loadWebflowPipesAccessToken(input: {
  localOrganizationId: string;
  workosUserId: string;
}): Promise<Result<string, WebflowPipesError>> {
  const result = await loadPipesApiKey({
    provider: WEBFLOW_PIPES_SLUG,
    localOrganizationId: input.localOrganizationId,
    workosUserId: input.workosUserId,
  });
  if (isErr(result)) {
    return err(mapPipesError(result.error.code));
  }
  return ok(result.value);
}
