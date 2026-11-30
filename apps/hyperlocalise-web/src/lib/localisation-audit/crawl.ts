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
import { createLogger, type Logger } from "@/lib/log";
import {
  MAX_PUBLIC_HTTP_RESPONSE_BYTES,
  readResponseBodyPrefix,
  withPublicHttpFetch,
} from "@/lib/security/public-http-fetch";

import { auditElapsedMs, auditErrorLogFields, auditStatusCounts } from "./audit-log";

import {
  auditBrowserLogFields,
  type CrawlLocalisationAuditSampleOptions,
  type HtmlPageRenderer,
  type RenderedHtmlPage,
} from "./crawl-renderer";
import { LOCALE_PREFIX, resolveFocusLocaleCode, urlRoutingLocale } from "./credits/shared";
import { detectLocalisationAuditCrawlBlock } from "./crawl-block";
import { crawledPageFromSignals, parsePageSignals } from "./html-parse";
import { AuditBrowserSetupError } from "./sandbox-browser-error";
import { LOCALISATION_AUDIT_USER_AGENT } from "./user-agent";
import type {
  LocalisationAuditCrawledPage,
  LocalisationAuditCrawlResult,
  LocalisationAuditSitemapSignal,
} from "./types";
import { EMPTY_SITEMAP_SIGNAL } from "./types";

export type {
  CrawlLocalisationAuditSampleOptions,
  HtmlPageRenderer,
  RenderedHtmlPage,
} from "./crawl-renderer";

const crawlLogger = createLogger("localisation-audit-crawl");

const MAX_PAGES = 15;
const FETCH_TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const FETCH_TEXT_HEADERS: Record<string, string> = {
  "User-Agent": LOCALISATION_AUDIT_USER_AGENT,
  Accept: "text/plain,application/xml,text/xml,application/xhtml+xml;q=0.9,*/*;q=0.1",
};

const MAX_SITEMAP_URLS = 50;
/**
 * Sitemaps may be up to 50 MB, but we keep at most a few dozen URLs, so the
 * first MAX_PUBLIC_HTTP_RESPONSE_BYTES of the body is enough. The socket limit
 * leaves headroom so an uncompressed body is cut by our reader, not the socket.
 */
const MAX_TEXT_FETCH_SOCKET_BYTES = 2 * MAX_PUBLIC_HTTP_RESPONSE_BYTES;
const MAX_NESTED_SITEMAPS = 3;

export function toAbsoluteUrl(base: string, href: string): string | null {
  try {
    const url = new URL(href, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

function sameHost(originHost: string, url: string): boolean {
  try {
    return new URL(url).hostname.replace(/^www\./, "") === originHost.replace(/^www\./, "");
  } catch {
    return false;
  }
}

type SafeFetchOutcome<T> =
  | { kind: "ok"; value: T }
  | { kind: "redirect"; nextUrl: string }
  | { kind: "fail" };

type SafeFetchResult<T> = { ok: true; value: T } | { ok: false };

/**
 * Follow redirects manually so each hop is re-validated by withPublicHttpFetch.
 * Used for robots.txt and sitemaps only when the renderer cannot fetch them —
 * HTML pages render in Playwright.
 */
async function fetchPublicWithSafeRedirects<T>(
  startUrl: string,
  handler: (response: Response, finalUrl: string) => Promise<T>,
  headers: Record<string, string> = FETCH_TEXT_HEADERS,
): Promise<SafeFetchResult<T>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    let currentUrl = startUrl;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (controller.signal.aborted) {
        return { ok: false };
      }
      try {
        const outcome = await withPublicHttpFetch(
          currentUrl,
          {
            method: "GET",
            redirect: "manual",
            signal: controller.signal,
            headers,
          },
          async (response): Promise<SafeFetchOutcome<T>> => {
            if (REDIRECT_STATUSES.has(response.status)) {
              const location = response.headers.get("location");
              if (!location) return { kind: "fail" };
              const nextUrl = toAbsoluteUrl(currentUrl, location);
              if (!nextUrl) return { kind: "fail" };
              return { kind: "redirect", nextUrl };
            }
            return {
              kind: "ok",
              value: await handler(response, currentUrl),
            };
          },
          { maxResponseSize: MAX_TEXT_FETCH_SOCKET_BYTES },
        );
        if (outcome.kind === "redirect") {
          currentUrl = outcome.nextUrl;
          continue;
        }
        if (outcome.kind === "ok") {
          return { ok: true, value: outcome.value };
        }
        return { ok: false };
      } catch {
        return { ok: false };
      }
    }
    return { ok: false };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchTextDirect(url: string): Promise<string | null> {
  const result = await fetchPublicWithSafeRedirects(url, async (response) => {
    if (response.status < 200 || response.status >= 400) {
      return null;
    }
    // Keep a prefix of oversized bodies: a truncated sitemap still lists usable <loc> entries.
    const { body } = await readResponseBodyPrefix(response);
    return new TextDecoder("utf-8", { fatal: false }).decode(body);
  });
  return result.ok ? result.value : null;
}

function parseSitemapLocs(xml: string): string[] {
  return [...xml.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)]
    .map((match) => match[1]?.trim() ?? "")
    .filter(Boolean);
}

/** hrefs from `<xhtml:link rel="alternate" hreflang="…" href="…">` sitemap alternates. */
function parseSitemapAlternateHrefs(xml: string): string[] {
  return [...xml.matchAll(/<xhtml:link\b[^>]*>/gi)].flatMap((match) => {
    const tag = match[0];
    if (!/hreflang\s*=/i.test(tag)) return [];
    const href = tag.match(/href\s*=\s*["']([^"']+)["']/i)?.[1]?.trim();
    return href ? [href] : [];
  });
}

/** Same site, including locale subdomains such as fr.example.com for example.com. */
export function sameSiteOrLocaleSubdomain(originHost: string, url: string): boolean {
  if (sameHost(originHost, url)) return true;
  try {
    const base = originHost.replace(/^www\./, "");
    const host = new URL(url).hostname;
    return host.endsWith(`.${base}`) && urlRoutingLocale(url) != null;
  } catch {
    return false;
  }
}

function parseRobotsSitemaps(robots: string): string[] {
  const urls: string[] = [];
  for (const line of robots.split(/\r?\n/)) {
    const match = line.match(/^\s*sitemap\s*:\s*(\S+)/i);
    if (match?.[1]) {
      urls.push(match[1]);
    }
  }
  return urls;
}

export type TextFetcher = (url: string) => Promise<string | null>;

async function fetchSitemapSignals(
  origin: string,
  fetcher?: TextFetcher,
): Promise<LocalisationAuditSitemapSignal> {
  return (await collectSitemap(origin, PUBLIC_SITEMAP_LIMITS, { fetchText: fetcher })).signal;
}

export type SitemapCollectionLimits = {
  /** Cap on localized URLs kept in the sitemap signal. */
  maxLocalizedUrls: number;
  maxNestedSitemaps: number;
  /** Cap on all same-site page URLs returned for page discovery. 0 skips collection. */
  maxSiteUrls: number;
};

const PUBLIC_SITEMAP_LIMITS: SitemapCollectionLimits = {
  maxLocalizedUrls: MAX_SITEMAP_URLS,
  maxNestedSitemaps: MAX_NESTED_SITEMAPS,
  maxSiteUrls: 0,
};

/**
 * Read robots.txt and sitemaps (including indexes and xhtml:link alternates).
 * Returns the sitemap signal used by the sitemap check, plus same-site page
 * URLs (locale subdomains included) for callers that discover pages.
 */
export async function collectSitemap(
  origin: string,
  limits: SitemapCollectionLimits = PUBLIC_SITEMAP_LIMITS,
  options?: { fetchText?: TextFetcher },
): Promise<{ signal: LocalisationAuditSitemapSignal; siteUrls: string[] }> {
  const fetchText = options?.fetchText ?? fetchTextDirect;
  const originHost = new URL(origin).hostname;
  const siteUrls = new Set<string>();
  const robotsUrl = new URL("/robots.txt", origin).toString();
  const robots = await fetchText(robotsUrl);
  const robotsFound = robots != null;
  const sitemapUrls = new Set<string>();
  const robotsSitemapDirectives: string[] = [];
  let robotsHasRelativeSitemapDirective = false;
  if (robots) {
    for (const raw of parseRobotsSitemaps(robots)) {
      if (!/^https?:\/\//i.test(raw.trim())) {
        robotsHasRelativeSitemapDirective = true;
      }
      const absolute = toAbsoluteUrl(origin, raw);
      if (absolute) {
        robotsSitemapDirectives.push(absolute);
        sitemapUrls.add(absolute);
      }
    }
  }
  sitemapUrls.add(new URL("/sitemap.xml", origin).toString());

  const localizedUrls: string[] = [];
  const nestedQueue = [...sitemapUrls];
  const fetchedSitemaps = new Set<string>();
  while (nestedQueue.length > 0 && fetchedSitemaps.size < limits.maxNestedSitemaps) {
    const sitemapUrl = nestedQueue.shift();
    if (!sitemapUrl || fetchedSitemaps.has(sitemapUrl)) {
      continue;
    }
    fetchedSitemaps.add(sitemapUrl);
    const xml = await fetchText(sitemapUrl);
    if (!xml || !xml.includes("<loc")) {
      sitemapUrls.delete(sitemapUrl);
      continue;
    }
    const looksLikeIndex = /<sitemapindex/i.test(xml);
    const entries = looksLikeIndex
      ? parseSitemapLocs(xml)
      : [...parseSitemapLocs(xml), ...parseSitemapAlternateHrefs(xml)];
    for (const loc of entries) {
      const absolute = toAbsoluteUrl(sitemapUrl, loc);
      if (!absolute) {
        continue;
      }
      if (looksLikeIndex) {
        if (
          sameHost(originHost, absolute) &&
          nestedQueue.length + fetchedSitemaps.size < limits.maxNestedSitemaps
        ) {
          nestedQueue.push(absolute);
          sitemapUrls.add(absolute);
        }
        continue;
      }
      if (!sameSiteOrLocaleSubdomain(originHost, absolute)) {
        continue;
      }
      if (siteUrls.size < limits.maxSiteUrls) {
        siteUrls.add(absolute);
      }
      if (
        urlRoutingLocale(absolute) &&
        !localizedUrls.includes(absolute) &&
        localizedUrls.length < limits.maxLocalizedUrls
      ) {
        localizedUrls.push(absolute);
      }
    }
  }

  return {
    signal: {
      robotsFound,
      robotsSitemapDirectives,
      robotsHasRelativeSitemapDirective,
      sitemapUrls: [...sitemapUrls],
      localizedUrls,
    },
    siteUrls: [...siteUrls],
  };
}

function seedFocusLocaleRoots(origin: string, focusLocales: string[]): string[] {
  const urls: string[] = [];
  for (const raw of focusLocales) {
    const locale = resolveFocusLocaleCode(raw);
    if (!locale) continue;
    try {
      urls.push(new URL(`/${locale}`, origin).toString());
    } catch {
      // ignore malformed origin or locale path
    }
  }
  return urls;
}

function scoreCandidate(url: string, origin: string): number {
  try {
    const parsed = new URL(url);
    const originHost = new URL(origin).hostname;
    if (!sameHost(originHost, url)) {
      return -1;
    }
    const path = parsed.pathname.replace(/\/+$/, "") || "/";
    if (path === "/") return 100;
    if (LOCALE_PREFIX.test(path) && path.split("/").filter(Boolean).length <= 1) return 90;
    if (LOCALE_PREFIX.test(path)) return 60;
    if (path.split("/").filter(Boolean).length <= 2) return 40;
    return 10;
  } catch {
    return -1;
  }
}

export function pageFromRendered(rendered: RenderedHtmlPage): LocalisationAuditCrawledPage {
  return {
    ...crawledPageFromSignals({
      url: rendered.url,
      status: rendered.status,
      signals: parsePageSignals(rendered.html),
    }),
    layout: rendered.layout ?? null,
  };
}

async function defaultCreateRenderer(): Promise<HtmlPageRenderer> {
  const { createAuditPageRenderer } = await import("./audit-page-renderer");
  return createAuditPageRenderer();
}

export async function crawlLocalisationAuditSample(
  input: {
    origin: string;
    sourceUrl: string;
    focusLocales?: string[];
  },
  options?: CrawlLocalisationAuditSampleOptions,
): Promise<LocalisationAuditCrawlResult> {
  const logger = crawlLogger.child(options?.logBindings ?? {});
  const startedAt = performance.now();
  try {
    return await crawlLocalisationAuditSampleInner(input, options, logger);
  } catch (error) {
    logger.error("localisation audit crawl threw", {
      ...auditErrorLogFields(error),
      setupError: error instanceof AuditBrowserSetupError,
      durationMs: auditElapsedMs(startedAt),
    });
    if (error instanceof AuditBrowserSetupError) {
      throw error;
    }
    return { pages: [], sitemap: EMPTY_SITEMAP_SIGNAL };
  }
}

async function crawlLocalisationAuditSampleInner(
  input: {
    origin: string;
    sourceUrl: string;
    focusLocales?: string[];
  },
  options: CrawlLocalisationAuditSampleOptions | undefined,
  logger: Logger,
): Promise<LocalisationAuditCrawlResult> {
  const createRenderer = options?.createRenderer ?? defaultCreateRenderer;
  const startedAt = performance.now();
  const renderer = await createRenderer();
  logger.info("localisation audit crawl renderer ready", {
    ...auditBrowserLogFields(renderer),
    durationMs: auditElapsedMs(startedAt),
  });
  try {
    const homeStartedAt = performance.now();
    const homeRendered = (await renderer.render([input.sourceUrl]))[0];
    if (!homeRendered) {
      logger.warn("localisation audit homepage did not render", {
        ...auditBrowserLogFields(renderer),
        durationMs: auditElapsedMs(homeStartedAt),
      });
      return { pages: [], sitemap: EMPTY_SITEMAP_SIGNAL };
    }

    const homeBlockedReason = detectLocalisationAuditCrawlBlock(
      homeRendered.status,
      homeRendered.html,
    );
    logger.info("localisation audit homepage rendered", {
      ...auditBrowserLogFields(renderer),
      status: homeRendered.status,
      blockedReason: homeBlockedReason,
      redirected: homeRendered.url !== homeRendered.requestedUrl,
      htmlBytes: homeRendered.html.length,
      durationMs: auditElapsedMs(homeStartedAt),
    });
    if (homeBlockedReason) {
      logger.warn("localisation audit homepage blocked", {
        ...auditBrowserLogFields(renderer),
        status: homeRendered.status,
        blockedReason: homeBlockedReason,
      });
      return {
        pages: [],
        sitemap: EMPTY_SITEMAP_SIGNAL,
        blockedReason: homeBlockedReason,
      };
    }

    const homePage = pageFromRendered(homeRendered);
    const signals = parsePageSignals(homeRendered.html);
    const originHost = new URL(input.origin).hostname;
    const seeded = new Set<string>([homePage.url]);
    const candidateUrls = [
      ...signals.hreflang
        .map((entry) => toAbsoluteUrl(homeRendered.url, entry.href))
        .filter(Boolean),
      ...signals.anchors
        .map((anchor) => toAbsoluteUrl(homeRendered.url, anchor.href))
        .filter(Boolean),
    ] as string[];
    for (const candidate of candidateUrls) {
      if (sameHost(originHost, candidate)) {
        seeded.add(candidate.split("#")[0]!);
      }
    }
    for (const seed of seedFocusLocaleRoots(input.origin, input.focusLocales ?? [])) {
      if (sameHost(originHost, seed)) {
        seeded.add(seed);
      }
    }

    const ranked = [...seeded]
      .map((url) => ({ url, score: scoreCandidate(url, input.origin) }))
      .filter((entry) => entry.score >= 0)
      .toSorted((a, b) => b.score - a.score)
      .slice(0, MAX_PAGES);

    const fetchText = renderer.fetchText?.bind(renderer);
    const otherUrls = ranked
      .filter((entry) => entry.url !== homePage.url)
      .map((entry) => entry.url);
    const [otherRendered, sitemap] = await Promise.all([
      otherUrls.length > 0 ? renderer.render(otherUrls) : Promise.resolve([]),
      fetchSitemapSignals(input.origin, fetchText),
    ]);

    // Terminal blocked status is homepage-only (see ADR 2026-08-17 blocked-domain).
    // A 403/challenge on a seeded secondary URL must not discard a successful home
    // crawl or hide a prior report after reclaim — skip those pages instead.
    const pagesByUrl = new Map<string, LocalisationAuditCrawledPage>();
    pagesByUrl.set(homePage.url, homePage);
    let skippedBlocked = 0;
    for (const rendered of otherRendered) {
      if (detectLocalisationAuditCrawlBlock(rendered.status, rendered.html)) {
        skippedBlocked += 1;
        continue;
      }
      const page = pageFromRendered(rendered);
      // Ranked seeds use pre-render URLs; Playwright may land on a redirected final URL.
      pagesByUrl.set(rendered.requestedUrl, page);
      pagesByUrl.set(rendered.url, page);
    }

    const pages = ranked
      .map((entry) => pagesByUrl.get(entry.url))
      .filter((page): page is LocalisationAuditCrawledPage => page != null);
    logger.info("localisation audit crawl finished", {
      ...auditBrowserLogFields(renderer),
      seededCount: seeded.size,
      requestedCount: otherUrls.length,
      renderedCount: otherRendered.length,
      notRenderedCount: otherUrls.length - otherRendered.length,
      skippedBlockedCount: skippedBlocked,
      pageCount: pages.length,
      statusCounts: auditStatusCounts(pages),
      sitemapFetchedViaBrowser: fetchText != null,
      robotsFound: sitemap.robotsFound,
      sitemapCount: sitemap.sitemapUrls.length,
      localizedUrlCount: sitemap.localizedUrls.length,
      durationMs: auditElapsedMs(startedAt),
    });
    return { pages, sitemap };
  } finally {
    await renderer.close().catch(() => undefined);
  }
}
