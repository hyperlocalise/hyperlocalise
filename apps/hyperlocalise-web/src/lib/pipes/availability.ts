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

/*
 * How a workspace can connect a provider. go-svc reports it from
 * `GET /v1/orgs/{slug}/pipes/{provider}/availability` (`apps/go-svc/pipes.go`).
 */

export const PIPES_AUTH_METHOD_OAUTH = "oauth" as const;
export const PIPES_AUTH_METHOD_API_KEY = "api_key" as const;

export type PipesProviderAuthMethod =
  | typeof PIPES_AUTH_METHOD_OAUTH
  | typeof PIPES_AUTH_METHOD_API_KEY;

export type PipesProviderAvailability = {
  workosConfigured: boolean;
  providerConfigured: boolean;
  providerEnabled: boolean;
  supportedAuthMethods: PipesProviderAuthMethod[];
};

export function supportsPipesOAuth(availability: PipesProviderAvailability): boolean {
  return availability.supportedAuthMethods?.includes(PIPES_AUTH_METHOD_OAUTH) ?? false;
}

export function supportsPipesApiKey(availability: PipesProviderAvailability): boolean {
  const methods = availability.supportedAuthMethods;
  if (!methods?.length) {
    return true;
  }
  return methods.includes(PIPES_AUTH_METHOD_API_KEY);
}

export function isPipesProviderConnectable(availability: PipesProviderAvailability): boolean {
  return (
    availability.workosConfigured && availability.providerConfigured && availability.providerEnabled
  );
}
