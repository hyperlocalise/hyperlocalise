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

export const LOCAL_HYPERLOCALISE_APP_URL = "http://localhost:3000";
// Apex hyperlocalise.com 307s to www, and CORS preflight requests do not follow redirects.
export const PRODUCTION_HYPERLOCALISE_APP_URL = "https://www.hyperlocalise.com";

/**
 * Hyperlocalise origin baked into the bundle as `BACKEND_HOST`.
 *
 * - Production bundles (`vp run bundle`, uploaded to the Developer Portal) embed the hosted app.
 *   `CANVA_BUNDLE_BACKEND_HOST` overrides it, for example for a staging bundle. The dev-only
 *   `CANVA_BACKEND_HOST` in `.env` is ignored so a local `.env` cannot leak into an upload.
 * - Development (`vp run start`) uses `CANVA_BACKEND_HOST`, falling back to localhost.
 */
export function backendHostForBuild(input: {
  mode: "development" | "production";
  devBackendHost?: string;
  bundleBackendHost?: string;
}): string {
  if (input.mode === "production") {
    return withoutTrailingSlash(input.bundleBackendHost) ?? PRODUCTION_HYPERLOCALISE_APP_URL;
  }
  return withoutTrailingSlash(input.devBackendHost) ?? LOCAL_HYPERLOCALISE_APP_URL;
}

function withoutTrailingSlash(value: string | undefined): string | undefined {
  const trimmed = value?.trim().replace(/\/+$/, "");
  return trimmed ? trimmed : undefined;
}
