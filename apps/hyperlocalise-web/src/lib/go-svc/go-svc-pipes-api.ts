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
import type { PipesProviderAvailability } from "@/lib/pipes/availability";
import type { PipesProviderSlug } from "@/lib/pipes/providers";
import type { PipesStatus } from "@/lib/pipes/types";

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

/** Workspace connections to providers that sign in or take an API key (`apps/go-svc/pipes.go`). */
export class GoSvcPipesApi {
  constructor(private readonly request: GoSvcRequest) {}

  get(organizationSlug: string, provider: PipesProviderSlug, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ pipe: PipesStatus }>(
      orgPath(organizationSlug, "pipes", provider),
      options,
    );
  }

  availability(
    organizationSlug: string,
    provider: PipesProviderSlug,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ availability: PipesProviderAvailability }>(
      orgPath(organizationSlug, "pipes", provider, "availability"),
      options,
    );
  }

  authorizeUrl(
    organizationSlug: string,
    provider: PipesProviderSlug,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ url: string }>(
      orgPath(organizationSlug, "pipes", provider, "authorize-url"),
      options,
    );
  }

  /** Saves the person's own API key. go-svc checks it with the provider first where it can. */
  saveApiKey(
    organizationSlug: string,
    provider: PipesProviderSlug,
    secret: string,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ pipe: PipesStatus }>(orgPath(organizationSlug, "pipes", provider), {
      method: "PUT",
      body: { secret },
      ...options,
    });
  }

  disconnect(
    organizationSlug: string,
    provider: PipesProviderSlug,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.empty(orgPath(organizationSlug, "pipes", provider), {
      method: "DELETE",
      ...options,
    });
  }
}
