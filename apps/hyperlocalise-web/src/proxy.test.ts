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
import { NextRequest, NextResponse } from "next/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { APP_LOCALE_COOKIE_NAME, APP_LOCALE_HEADER_NAME } from "@/lib/app-i18n/locales";
import { REQUEST_URL_HEADER } from "@/lib/workos/request-url-header";
import proxy, { config, ensureRequestUrlHeader, isUnsupportedLocalePath } from "./proxy";

const { authkitProxyMock } = vi.hoisted(() => ({
  authkitProxyMock: vi.fn(),
}));

vi.mock("@workos-inc/authkit-nextjs", () => ({
  authkitProxy: () => authkitProxyMock,
}));

function createRequest(pathname: string) {
  return new NextRequest(`https://www.hyperlocalise.com${pathname}`);
}

describe("isUnsupportedLocalePath", () => {
  it("flags bot scan paths that would match /[lang]", () => {
    expect(isUnsupportedLocalePath("/wp-links.php")).toBe(true);
    expect(isUnsupportedLocalePath("/xstelth.php")).toBe(true);
    expect(isUnsupportedLocalePath("/random-page")).toBe(true);
  });

  it("allows supported locale paths", () => {
    expect(isUnsupportedLocalePath("/en")).toBe(false);
    expect(isUnsupportedLocalePath("/en/blog")).toBe(false);
    expect(isUnsupportedLocalePath("/EN/product/localisation")).toBe(false);
    expect(isUnsupportedLocalePath("/zh-CN/blog")).toBe(false);
    expect(isUnsupportedLocalePath("/fr-FR/org/acme/dashboard")).toBe(false);
  });

  it("allows non-locale root routes", () => {
    expect(isUnsupportedLocalePath("/auth/sign-in")).toBe(false);
    expect(isUnsupportedLocalePath("/install")).toBe(false);
    expect(isUnsupportedLocalePath("/api/auth/callback")).toBe(false);
    expect(isUnsupportedLocalePath("/mcp")).toBe(false);
    expect(isUnsupportedLocalePath("/mcp/callback")).toBe(false);
    expect(isUnsupportedLocalePath("/mcp/consent")).toBe(false);
    expect(isUnsupportedLocalePath("/connect/figma/oauth/callback")).toBe(false);
  });

  it("allows opaque UUID roots used by BotID challenge scripts", () => {
    expect(
      isUnsupportedLocalePath(
        "/149e9513-01fa-4fb0-aad4-566afd725d1b/2d206a39-8ed7-437e-a3be-862e0f06eea3/a-4-a/c.js",
      ),
    ).toBe(false);
    expect(
      isUnsupportedLocalePath(
        "/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee/2d206a39-8ed7-437e-a3be-862e0f06eea3/p.js",
      ),
    ).toBe(false);
  });

  it("rejects removed fixture browser routes", () => {
    expect(isUnsupportedLocalePath("/e2e/login")).toBe(true);
  });

  it("allows localized marketing paths without a locale prefix", () => {
    expect(isUnsupportedLocalePath("/product/agents-automation")).toBe(false);
    expect(isUnsupportedLocalePath("/use-cases/saas")).toBe(false);
    expect(isUnsupportedLocalePath("/blog")).toBe(false);
    expect(isUnsupportedLocalePath("/privacy")).toBe(false);
    expect(isUnsupportedLocalePath("/pricing")).toBe(false);
    expect(isUnsupportedLocalePath("/company")).toBe(false);
    expect(isUnsupportedLocalePath("/contact")).toBe(false);
    expect(isUnsupportedLocalePath("/support")).toBe(false);
    expect(isUnsupportedLocalePath("/startups")).toBe(false);
    expect(isUnsupportedLocalePath("/iris")).toBe(false);
    expect(isUnsupportedLocalePath("/localisation-audit")).toBe(false);
    expect(isUnsupportedLocalePath("/localisation-audit/stripe-com")).toBe(false);
    expect(isUnsupportedLocalePath("/chat/acme/11111111-1111-4111-8111-111111111111")).toBe(false);
    expect(isUnsupportedLocalePath("/dashboard")).toBe(false);
    expect(isUnsupportedLocalePath("/claim-domain/stripe-com-abcdef")).toBe(false);
  });

  it("allows the site root", () => {
    expect(isUnsupportedLocalePath("/")).toBe(false);
  });
});

describe("ensureRequestUrlHeader", () => {
  it("adds x-url request overrides when AuthKit did not set them", () => {
    const request = createRequest("/en-US/org/acme/projects/proj_1");
    const response = ensureRequestUrlHeader(request, NextResponse.next());

    expect(response.headers.get(`x-middleware-request-${REQUEST_URL_HEADER}`)).toBe(request.url);
    expect(response.headers.get("x-middleware-override-headers")?.split(",")).toContain(
      REQUEST_URL_HEADER,
    );
  });

  it("preserves existing AuthKit overrides and still sets x-url", () => {
    const request = createRequest("/en-US/org/acme/projects/proj_1");
    const response = NextResponse.next();
    response.headers.set("x-middleware-override-headers", "x-workos-middleware,x-workos-session");
    response.headers.set("x-middleware-request-x-workos-middleware", "true");
    response.headers.set("x-middleware-request-x-workos-session", "sealed");

    const next = ensureRequestUrlHeader(request, response);

    expect(next.headers.get(`x-middleware-request-${REQUEST_URL_HEADER}`)).toBe(request.url);
    expect(next.headers.get("x-middleware-override-headers")).toContain(REQUEST_URL_HEADER);
    expect(next.headers.get("x-middleware-request-x-workos-session")).toBe("sealed");
  });
});

describe("proxy", () => {
  it("returns 404 for unsupported locale paths before AuthKit runs", async () => {
    authkitProxyMock.mockReset();
    const response = await proxy(createRequest("/wp-links.php"), {} as never);

    expect(response?.status).toBe(404);
    expect(authkitProxyMock).not.toHaveBeenCalled();
  });

  it("still delegates supported locale paths to AuthKit and forwards x-url", async () => {
    authkitProxyMock.mockReset();
    authkitProxyMock.mockResolvedValueOnce(NextResponse.next());

    const request = createRequest("/en/org/acme/projects/proj_1");
    const response = await proxy(request, {} as never);

    expect(authkitProxyMock).toHaveBeenCalledOnce();
    expect(response?.status).toBe(200);
    expect(response?.headers.get(`x-middleware-request-${REQUEST_URL_HEADER}`)).toBe(request.url);
    expect(response?.headers.get(`x-middleware-request-${APP_LOCALE_HEADER_NAME}`)).toBe("en");
    expect(response?.headers.get("x-middleware-override-headers")?.split(",")).toContain(
      APP_LOCALE_HEADER_NAME,
    );
  });

  it("sets the locale cookie on localized responses and keeps AuthKit's cookies", async () => {
    authkitProxyMock.mockReset();
    // AuthKit forwards request headers and appends its refreshed session cookie afterwards.
    const authkitResponse = NextResponse.next({ request: { headers: new Headers() } });
    authkitResponse.headers.append("set-cookie", "wos-session=sealed; Path=/; HttpOnly");
    authkitProxyMock.mockResolvedValueOnce(authkitResponse);

    const request = createRequest("/de-DE/org/acme/projects/proj_1");
    // Already set: the cookie is written again to renew it.
    request.cookies.set(APP_LOCALE_COOKIE_NAME, "de-DE");
    const response = await proxy(request, {} as never);

    const setCookies = response?.headers.getSetCookie() ?? [];
    expect(setCookies).toContain("wos-session=sealed; Path=/; HttpOnly");
    expect(setCookies.find((cookie) => cookie.startsWith(`${APP_LOCALE_COOKIE_NAME}=`))).toBe(
      `${APP_LOCALE_COOKIE_NAME}=de-DE; Path=/; Max-Age=31536000; SameSite=Lax`,
    );
    // Cookies passed this way would mark a server action response as changed data.
    expect(response?.headers.get("x-middleware-set-cookie")).toBeNull();
  });

  it.each([
    "/product/agents-automation",
    "/claim-domain/tourfinder-au-kidldm",
    "/blog",
    "/pricing",
    "/company",
    "/contact",
    "/iris",
  ])("redirects %s without a locale prefix", async (pathname) => {
    authkitProxyMock.mockReset();

    const response = await proxy(createRequest(pathname), {} as never);

    expect(response?.status).toBe(307);
    expect(response?.headers.get("location")).toBe(`https://www.hyperlocalise.com/en${pathname}`);
    expect(authkitProxyMock).not.toHaveBeenCalled();
  });

  it("delegates /api paths to AuthKit instead of returning 404", async () => {
    authkitProxyMock.mockReset();
    authkitProxyMock.mockResolvedValueOnce(NextResponse.next());

    const response = await proxy(createRequest("/api/auth/callback"), {} as never);

    expect(authkitProxyMock).toHaveBeenCalledOnce();
    expect(response?.status).toBe(200);
  });

  it("delegates /mcp OAuth callback and consent paths to AuthKit", async () => {
    authkitProxyMock.mockReset();
    authkitProxyMock.mockResolvedValue(NextResponse.next());

    for (const pathname of ["/mcp/callback", "/mcp/consent", "/mcp"]) {
      const response = await proxy(createRequest(pathname), {} as never);

      expect(response?.status, pathname).toBe(200);
      expect(authkitProxyMock).toHaveBeenCalled();
    }
  });

  it("does not 404 opaque UUID challenge paths as unsupported locale paths", async () => {
    authkitProxyMock.mockReset();
    authkitProxyMock.mockResolvedValueOnce(NextResponse.next());

    const response = await proxy(
      createRequest(
        "/149e9513-01fa-4fb0-aad4-566afd725d1b/2d206a39-8ed7-437e-a3be-862e0f06eea3/a-4-a/c.js",
      ),
      {} as never,
    );

    expect(response?.status).not.toBe(404);
    expect(authkitProxyMock).toHaveBeenCalledOnce();
  });
});

describe("browser analytics", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    "/ingest/flags/?v=4",
    "/ingest/e/",
    "/ingest/array/phc_test/config",
    "/ingest/static/a.js",
  ])("lets %s through to the PostHog rewrite without AuthKit or our cookies", async (path) => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN", "phc_test");
    authkitProxyMock.mockReset();
    const request = createRequest(path);
    request.headers.set("cookie", "wos-session=sealed");
    request.headers.set("content-type", "text/plain");

    const response = await proxy(request, {} as never);

    expect(response?.status).toBe(200);
    expect(response?.headers.get("x-middleware-next")).toBe("1");
    expect(authkitProxyMock).not.toHaveBeenCalled();
    const forwarded = response?.headers.get("x-middleware-override-headers")?.split(",");
    expect(forwarded).toContain("content-type");
    expect(forwarded).not.toContain("cookie");
    expect(response?.headers.getSetCookie()).toEqual([]);
  });

  it("still returns 404 for them when PostHog is not set up, and for paths that only look alike", async () => {
    vi.stubEnv("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN", "");
    expect((await proxy(createRequest("/ingest/e/"), {} as never))?.status).toBe(404);

    vi.stubEnv("NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN", "phc_test");
    expect((await proxy(createRequest("/ingestion"), {} as never))?.status).toBe(404);
  });
});

describe("proxy matcher", () => {
  it("excludes the flag font, but no other path under /fonts", () => {
    const regex = new RegExp(`^${config.matcher[0]}$`);

    expect(regex.test("/fonts/twemoji-country-flags.woff2")).toBe(false);
    expect(regex.test("/fonts/twemoji-country-flags.woff2/x")).toBe(true);
    expect(regex.test("/fonts/missing.woff2")).toBe(true);
  });

  it.each([
    "/_next/static/chunks/main.js",
    "/_next/image",
    "/favicon.ico",
    "/images/founders/minh.png",
    "/images/docs/opengraph-image",
    "/api",
    "/api/auth/callback",
    "/.well-known/oauth-protected-resource",
    "/install",
    "/sitemap.xml",
    "/robots.txt",
    "/149e9513-01fa-4fb0-aad4-566afd725d1b/2d206a39-8ed7-437e-a3be-862e0f06eea3/a-4-a/c.js",
  ])("excludes %s from the locale matcher", (pathname) => {
    expect(new RegExp(`^${config.matcher[0]}$`).test(pathname)).toBe(false);
  });

  it.each([
    "/api-docs",
    "/api-docs/swagger.json",
    "/api_docs",
    "/apiclient/index.jsp",
    "/mcp_servers.json",
    "/images-old/logo.png",
    "/installer",
    "/sitemap.xml.gz",
    "/robots.txt.bak",
    "/llms-full.txt.",
    "/favicon.ico.bak",
    "/_next/image.git",
  ])(
    "sends %s, which only looks like an excluded address, to the proxy's 404",
    async (pathname) => {
      authkitProxyMock.mockReset();

      expect(new RegExp(`^${config.matcher[0]}$`).test(pathname)).toBe(true);
      expect((await proxy(createRequest(pathname), {} as never))?.status).toBe(404);
      expect(authkitProxyMock).not.toHaveBeenCalled();
    },
  );

  it("excludes /auth.md from the locale AuthKit matcher", () => {
    const [localeMatcher] = config.matcher;
    const regex = new RegExp(`^${localeMatcher}$`);

    expect(regex.test("/auth.md")).toBe(false);
    expect(regex.test("/llms.txt")).toBe(false);
    expect(regex.test("/llms-full.txt")).toBe(false);
    expect(regex.test("/en/org/acme/dashboard")).toBe(true);
  });

  it("re-includes /mcp paths via a dedicated AuthKit matcher", () => {
    const [localeMatcher] = config.matcher;
    const regex = new RegExp(`^${localeMatcher}$`);

    expect(regex.test("/mcp")).toBe(false);
    expect(regex.test("/mcp/callback")).toBe(false);
    expect(regex.test("/mcp/consent")).toBe(false);
    expect(config.matcher).toContain("/mcp/:path*");
  });
});
