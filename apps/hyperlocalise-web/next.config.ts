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

// Set only by Dockerfile.e2e. Replaces Vercel Sandbox with Vercel's in-memory mock, opens the pages
// that need a paid plan, and skips the type check, which CI runs.
const isE2eImage = process.env.E2E_IMAGE_BUILD === "true";

const nextConfig: NextConfig = {
  /* config options here */
  reactCompiler: true,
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
  ...(isE2eImage
    ? {
        turbopack: {
          resolveAlias: {
            "@vercel/sandbox": "./src/e2e/sandbox/vercel-sandbox.ts",
            "@/lib/billing/autumn-boolean-feature-access":
              "./src/e2e/billing/autumn-boolean-feature-access.ts",
            "@/lib/billing/ai-features": "./src/e2e/billing/ai-features.ts",
            "@/lib/billing/use-ai-features-access": "./src/e2e/billing/use-ai-features-access.ts",
          },
        },
        // Limits the memory the image build uses.
        experimental: { cpus: 2 },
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
