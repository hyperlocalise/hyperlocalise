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
import type { NextConfig } from "next";
import { withBotId } from "botid/next/config";
import { withDatadogTurbopack } from "dd-trace/next";
import { withWorkflow } from "workflow/next";

import { AGENT_MARKDOWN_TRACE_GLOB } from "./src/agents/_runtime/paths";
import { posthogNextRewrites } from "./src/lib/analytics/posthog-config";
import {
  PLAYWRIGHT_CORE_TRACE_GLOBS,
  PLAYWRIGHT_CORE_TRACE_ROUTE,
} from "./src/lib/localisation-audit/playwright-trace";

// Set only by Dockerfile.e2e. Replaces Vercel Sandbox with Vercel's in-memory mock, keeps test
// IDs, and skips the type check, which CI runs. src/app/[lang]/(marketing)/prerender-locales.ts
// also reads it, to pre-render marketing pages in the default locale only.
const isE2eImage = process.env.E2E_IMAGE_BUILD === "true";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
  compiler: {
    // Only the e2e tests need test IDs in a Next.js build.
    reactRemoveProperties: isE2eImage ? false : { properties: ["^data-testid$"] },
  },
  // Keep the tracer and the dependencies whose load hooks provide the spans we
  // rely on as native Node.js modules. playwright-core stays external so
  // coreBundle.js keeps its package __dirname and can read browsers.json.
  serverExternalPackages: [
    "dd-trace",
    "pg",
    "posthog-node",
    "undici",
    "playwright-core",
    // Keeps its sandboxes in module state, so every route must share one copy.
    ...(isE2eImage ? ["@vercel/sandbox-mock"] : []),
  ],
  experimental: {
    // Without it, opening a page offline leaves the app for the browser's own error page, and text
    // that is not saved is lost. With it, Next.js waits and opens the page once we answer.
    useOffline: true,
    // Above this size Next.js cuts a request off before our API reads it, and by default that is
    // 10 MB. Our own largest limit is 25 MB (maxProjectFileUploadBytes), so a larger upload still
    // reaches the check that says it is too large.
    proxyClientMaxBodySize: "30mb",
    // Seconds that the browser keeps a page: `dynamic` after it was opened, `static` after
    // `OrgNavLink` fetched it ahead (5 minutes by default). Within them the page opens at once,
    // without its `loading.tsx`. Our pages hold who may do what, and read their data in the browser.
    // For a page that reads data on the server, see `isReadOnServer`.
    staleTimes: { dynamic: 60, static: 60 },
    ...(isE2eImage
      ? {
          // Limits the memory the image build uses.
          cpus: 4,
          // The e2e image has no use for server source maps: about 2,500 files and 275 MB, and
          // build time and memory to write them.
          serverSourceMaps: false,
          turbopackSourceMaps: false,
        }
      : {}),
  },
  ...(isE2eImage
    ? {
        turbopack: {
          resolveAlias: {
            "@vercel/sandbox": "./src/e2e/sandbox/vercel-sandbox.ts",
          },
        },
      }
    : {}),
  typescript: {
    // Exclude tests and typed-app.ts so next build does not instantiate AppType (TS2589).
    tsconfigPath: "tsconfig.build.json",
    ignoreBuildErrors: isE2eImage,
  },
  // PostHog ingest paths end with a slash; skip the Next.js trailing-slash
  // redirect so `/ingest` rewrites reach PostHog instead of bouncing first.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    const authkitDomain = process.env.WORKOS_AUTHKIT_DOMAIN;
    const rewrites = [
      ...posthogNextRewrites(),
      // Markdown copies of blog posts for agents and answer engines. Array rewrites run
      // before dynamic routes, so this wins over `[lang]/blog/[slug]`.
      {
        source: "/:lang/blog/:slug([a-z0-9-]+)\\.md",
        destination: "/blog-markdown/:lang/:slug",
      },
    ];
    if (authkitDomain) {
      rewrites.push({
        source: "/auth.md",
        destination: `https://${authkitDomain}/agent/auth.md`,
      });
    }

    return rewrites;
  },
  // View transitions work without config in Next.js 16.3+ (experimental.viewTransition removed).
  // Agent prompts load from src/agents/**/*.md at runtime via process.cwd() (see paths.ts).
  outputFileTracingIncludes: {
    "/*": [AGENT_MARKDOWN_TRACE_GLOB, "_posts/**/*.md", "datadog-init.mjs"],
    // Computed require of browsers.json is invisible to file tracing. Steps run
    // on this route; the retired step route is not generated.
    [PLAYWRIGHT_CORE_TRACE_ROUTE]: [...PLAYWRIGHT_CORE_TRACE_GLOBS],
  },
};

// BotID Deep Analysis must also be enabled in the Vercel Firewall dashboard.
// withWorkflow returns a Next.js plugin function; cast for BotID's NextConfigOrFunction.
// Datadog stays outermost so its Turbopack rules apply to the composed config.
export default withDatadogTurbopack(withBotId(withWorkflow(nextConfig) as unknown as NextConfig));
