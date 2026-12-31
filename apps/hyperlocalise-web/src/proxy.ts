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
import { authkitProxy } from "@workos-inc/authkit-nextjs";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";

import {
  APP_LOCALE_COOKIE_NAME,
  APP_LOCALE_HEADER_NAME,
  getAppLocaleFromRequest,
  normalizeAppLocale,
} from "@/lib/app-i18n/locales";
import { isPostHogConfigured, POSTHOG_INGEST_PATH } from "@/lib/analytics/posthog-config";
import { REQUEST_URL_HEADER } from "@/lib/workos/request-url-header";

const workosProxy = authkitProxy();
type WorkosProxyResult = Awaited<ReturnType<typeof workosProxy>>;

function nextWithRequestUrl(request: NextRequest): NextResponse {
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(REQUEST_URL_HEADER, request.url);
  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

/**
 * Guarantee `x-url` is forwarded as a request header so Server Components can
 * recover the original path for post-login returnTo. AuthKit usually sets this;
 * bare `NextResponse.next()` paths do not.
 */
export function ensureRequestUrlHeader(request: NextRequest, response: NextResponse): NextResponse {
  if (response.headers.has("location")) {
    return response;
  }

  const requestHeaderName = `x-middleware-request-${REQUEST_URL_HEADER}`;
  response.headers.set(requestHeaderName, request.url);

  const override = response.headers.get("x-middleware-override-headers");
  if (override == null || override === "") {
    const next = nextWithRequestUrl(request);
    response.headers.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (lower.startsWith("x-middleware-")) {
        return;
      }
      if (lower === "set-cookie") {
        next.headers.append(key, value);
        return;
      }
      next.headers.set(key, value);
    });
    return next;
  }

  const names = override
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
  if (!names.includes(REQUEST_URL_HEADER)) {
    response.headers.set("x-middleware-override-headers", [...names, REQUEST_URL_HEADER].join(","));
  }

  return response;
}

async function maybeWorkosProxy(request: NextRequest, event: NextFetchEvent) {
  const response = await workosProxy(request, event);
  if (!(response instanceof NextResponse)) {
    return response;
  }

  return ensureRequestUrlHeader(request, response);
}

const PUBLIC_LOCALIZED_PREFIXES = [
  "/product",
  "/use-cases",
  "/blog",
  "/localisation-audit",
  "/chat",
];
const PUBLIC_LOCALIZED_PATHS = new Set([
  "/",
  "/privacy",
  "/terms",
  "/trust-center",
  "/pricing",
  "/company",
  "/contact",
  "/support",
  "/startups",
  "/iris",
  "/localisation-audit",
]);
const PROTECTED_LOCALIZED_PREFIXES = ["/dashboard", "/org", "/claim-domain"];
const NON_LOCALE_ROOT_PREFIXES = ["/auth", "/install", "/api", "/mcp", "/connect"];
// BotID (and similar) use opaque UUID first segments; locales never do.
const UUID_PATH_SEGMENT_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function splitLocalePath(pathname: string): {
  locale: string | null;
  pathnameWithoutLocale: string;
} {
  const [, firstSegment, ...rest] = pathname.split("/");
  const locale = firstSegment ? normalizeAppLocale(firstSegment) : null;

  if (!locale) {
    return { locale: null, pathnameWithoutLocale: pathname };
  }

  const pathnameWithoutLocale = `/${rest.join("/")}`.replace(/\/+$/, "") || "/";
  return { locale, pathnameWithoutLocale };
}

function isPublicLocalizedPath(pathname: string): boolean {
  if (PUBLIC_LOCALIZED_PATHS.has(pathname)) {
    return true;
  }

  return PUBLIC_LOCALIZED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function isProtectedLocalizedPath(pathname: string): boolean {
  return PROTECTED_LOCALIZED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function isLocalizedAppPath(pathname: string): boolean {
  return isPublicLocalizedPath(pathname) || isProtectedLocalizedPath(pathname);
}

function isNonLocaleRootPath(pathname: string): boolean {
  return NON_LOCALE_ROOT_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Paths like /wp-links.php are captured by the /[lang] segment even though the
 * first segment is not a supported locale. Reject them in proxy before rendering
 * so root layout withAuth() does not throw when AuthKit middleware was skipped.
 */
export function isUnsupportedLocalePath(pathname: string): boolean {
  if (isNonLocaleRootPath(pathname)) {
    return false;
  }

  const firstSegment = pathname.split("/").filter(Boolean)[0];
  if (!firstSegment) {
    return false;
  }

  if (normalizeAppLocale(firstSegment) !== null) {
    return false;
  }

  // Paths like /product or /blog without a locale prefix should redirect, not 404.
  if (isLocalizedAppPath(pathname)) {
    return false;
  }

  // Skip opaque UUID roots (BotID challenge scripts) — not /[lang] candidates.
  if (UUID_PATH_SEGMENT_RE.test(firstSegment)) {
    return false;
  }

  return true;
}

/** Browser analytics, which `next.config.ts` rewrites to PostHog. */
function isAnalyticsPath(pathname: string): boolean {
  return isPostHogConfigured() && pathname.startsWith(`${POSTHOG_INGEST_PATH}/`);
}

/**
 * Let an analytics request go on to PostHog without AuthKit. The rewrite forwards the request
 * headers, so the cookies are taken out: PostHog keeps its own IDs in the request body, and our
 * session must stay on our servers.
 */
function forwardAnalytics(request: NextRequest): NextResponse {
  const headers = new Headers(request.headers);
  headers.delete("cookie");
  headers.delete("authorization");
  return NextResponse.next({ request: { headers } });
}

const APP_LOCALE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

function applyLocaleToResponse(response: WorkosProxyResult, locale: string): WorkosProxyResult {
  if (!response) {
    return response;
  }

  if (response instanceof NextResponse) {
    // Appended as a raw header, as AuthKit appends its session cookie. `response.cookies.set`
    // would drop that session cookie, and Next.js would count it as changed data on a server
    // action response, dropping the client router cache and re-rendering the page.
    response.headers.append(
      "set-cookie",
      `${APP_LOCALE_COOKIE_NAME}=${locale}; Path=/; Max-Age=${APP_LOCALE_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax`,
    );

    return ensureRequestLocaleHeader(response, locale);
  }

  return response;
}

function ensureRequestLocaleHeader(response: NextResponse, locale: string): NextResponse {
  const requestHeaderName = `x-middleware-request-${APP_LOCALE_HEADER_NAME}`;
  response.headers.set(requestHeaderName, locale);

  const override = response.headers.get("x-middleware-override-headers");
  const names =
    override
      ?.split(",")
      .map((name) => name.trim())
      .filter(Boolean) ?? [];

  if (!names.includes(APP_LOCALE_HEADER_NAME)) {
    response.headers.set(
      "x-middleware-override-headers",
      [...names, APP_LOCALE_HEADER_NAME].join(","),
    );
  }

  return response;
}

export default async function proxy(request: NextRequest, event: NextFetchEvent) {
  const { pathname } = request.nextUrl;

  if (isAnalyticsPath(pathname)) {
    return forwardAnalytics(request);
  }

  if (isUnsupportedLocalePath(pathname)) {
    return new NextResponse(null, { status: 404 });
  }

  const { locale } = splitLocalePath(pathname);

  if (locale) {
    const response = await maybeWorkosProxy(request, event);
    return applyLocaleToResponse(response, locale);
  }

  if (!locale && isLocalizedAppPath(pathname)) {
    const nextLocale = getAppLocaleFromRequest(request);
    const nextUrl = request.nextUrl.clone();
    nextUrl.pathname = pathname === "/" ? `/${nextLocale}` : `/${nextLocale}${pathname}`;
    return NextResponse.redirect(nextUrl);
  }

  return maybeWorkosProxy(request, event);
}

export const config = {
  matcher: [
    // Each excluded address is matched whole: a folder on its own or followed by "/", a file only by
    // its exact name. Something that only starts the same, such as /api-docs or /sitemap.xml.gz,
    // must reach the proxy for its 404. Otherwise it reaches /[lang] or the not-found page, where
    // withAuth() throws without AuthKit and answers 500.
    // A missing address under an excluded folder needs its own 404 too: see the catch-all routes in
    // app/images and app/.well-known.
    //
    // Exclude opaque UUID roots (BotID challenge scripts) so locale proxy does not 404 them.
    // Exclude /auth.md so the AuthKit agent skill is not wrapped in a session proxy.
    // Exclude /llms.txt and /llms-full.txt so coding agents can read them without locale 404s.
    // Exclude /api and /mcp from the locale matcher; re-include them below so AuthKit
    // still runs. /mcp/callback and /mcp/consent call withAuth() and throw if skipped.
    // Exclude the flag font that globals.css loads. Only that file: a missing file under /fonts
    // would reach /[lang], where withAuth() throws without AuthKit.
    // favicon.ico skips AuthKit; serve it from public/favicon.ico so the request never
    // falls through to /[lang] and root layout withAuth() (AuthKit "not covered" error).
    "/((?!(?:_next/static|_next/image|images|api|mcp|\\.well-known|[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})(?:/|$)|(?:favicon\\.ico|fonts/twemoji-country-flags\\.woff2|auth\\.md|llms\\.txt|llms-full\\.txt|install|sitemap\\.xml|robots\\.txt)$).*)",
    "/api/:path*",
    "/mcp/:path*",
  ],
};
