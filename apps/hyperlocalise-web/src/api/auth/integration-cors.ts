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
export function isHyperlocaliseDevelopment(): boolean {
  return process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test";
}

/**
 * In local dev, reflect any cross-origin `Origin` when `*_CORS_ORIGINS` contains `*`
 * or when `HYPERLOCALISE_PUBLIC_APP_URL` points at an ngrok tunnel (Canva preview).
 */
export function isOpenIntegrationCorsInDevelopment(corsOriginsValue: string | undefined): boolean {
  // Keep Vitest predictable: open CORS applies only to local dev servers, not `NODE_ENV=test`.
  if (process.env.NODE_ENV !== "development") {
    return false;
  }

  const configured =
    corsOriginsValue
      ?.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean) ?? [];
  if (configured.includes("*")) {
    return true;
  }

  const publicAppUrl = process.env.HYPERLOCALISE_PUBLIC_APP_URL ?? "";
  return /\.ngrok(-free)?\.app/i.test(publicAppUrl) || publicAppUrl.includes("ngrok");
}

export function splitConfiguredCorsOrigins(value: string | undefined): {
  origins: string[];
  allowAnyInDevelopment: boolean;
} {
  const configured =
    value
      ?.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean) ?? [];
  const allowAnyInDevelopment = isOpenIntegrationCorsInDevelopment(value);

  return {
    origins: configured.filter((origin) => origin !== "*"),
    allowAnyInDevelopment,
  };
}

export function reflectCorsAllowOrigin(
  origin: string | undefined,
  allowAnyInDevelopment: boolean,
  isExplicitlyAllowed: (origin: string) => boolean,
  options?: { reflectAbsentOriginAsWildcard?: boolean },
): string | null {
  const reflectAbsent = options?.reflectAbsentOriginAsWildcard ?? false;

  if (allowAnyInDevelopment) {
    if (!origin || origin === "null") {
      return "*";
    }
    return origin;
  }

  if (!origin || origin === "null") {
    return reflectAbsent ? "*" : null;
  }

  if (isExplicitlyAllowed(origin)) {
    return origin;
  }

  return null;
}
