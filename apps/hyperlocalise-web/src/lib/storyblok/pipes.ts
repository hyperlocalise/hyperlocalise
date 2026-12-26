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

import { STORYBLOK_PIPES_SLUG } from "./constants";
import type { StoryblokPipesError } from "./types";

const PIPES_UNAVAILABLE: StoryblokPipesError = {
  code: "storyblok_pipes_unavailable",
  message: "Storyblok isn't available right now. Contact support if this continues.",
};

const STORYBLOK_NOT_CONNECTED: StoryblokPipesError = {
  code: "storyblok_not_connected",
  message: "Connect Storyblok in Integrations before using it.",
};

const STORYBLOK_NEEDS_REAUTHORIZATION: StoryblokPipesError = {
  code: "storyblok_pipes_needs_reauthorization",
  message: "Reconnect Storyblok in Integrations, then try again.",
};

function mapPipesError(code: string): StoryblokPipesError {
  if (code === "pipes_not_connected") {
    return STORYBLOK_NOT_CONNECTED;
  }
  if (code === "pipes_needs_reauthorization") {
    return STORYBLOK_NEEDS_REAUTHORIZATION;
  }
  return PIPES_UNAVAILABLE;
}

export async function loadStoryblokPipesAccessToken(input: {
  localOrganizationId: string;
  workosUserId: string;
}): Promise<Result<string, StoryblokPipesError>> {
  const result = await loadPipesApiKey({
    provider: STORYBLOK_PIPES_SLUG,
    localOrganizationId: input.localOrganizationId,
    workosUserId: input.workosUserId,
  });
  if (isErr(result)) {
    return err(mapPipesError(result.error.code));
  }
  return ok(result.value);
}
