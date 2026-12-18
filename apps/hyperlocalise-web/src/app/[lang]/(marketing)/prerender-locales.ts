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
import { type AppLocale, DEFAULT_APP_LOCALE, SUPPORTED_APP_LOCALES } from "@/lib/app-i18n/locales";

/**
 * Locales whose marketing pages `next build` renders ahead of time, for `generateStaticParams`.
 *
 * The e2e image (`E2E_IMAGE_BUILD`, set only by Dockerfile.e2e) renders only the default locale,
 * because rendering all of them adds minutes to its build. The other locales still work there:
 * Next.js renders them on their first request. Every other build renders all of them.
 */
export function marketingPrerenderLocales(): readonly AppLocale[] {
  return process.env.E2E_IMAGE_BUILD === "true" ? [DEFAULT_APP_LOCALE] : SUPPORTED_APP_LOCALES;
}
