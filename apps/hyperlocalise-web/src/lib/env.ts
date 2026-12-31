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
import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

import { assertWorkosApiHostnameSafe } from "@/lib/workos/api-hostname";

const isTestEnv = process.env.VITEST === "true" || process.env.NODE_ENV === "test";
const isCI = process.env.CI === "true";
const isDevelopmentEnv = process.env.NODE_ENV === "development";
const isProductionDeployment = process.env.VERCEL_ENV === "production";

/** Local dev: reflect any integration `Origin`; production requires an explicit allowlist. */
const defaultIntegrationCorsOriginsInDevelopment = isDevelopmentEnv ? "*" : undefined;

export const env = createEnv({
  skipValidation: isCI,
  server: {
    /** Runtime environment: development, test, or production. */
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

    /** Direct Postgres connection string. Drizzle Kit migrations always use it. */
    DATABASE_URL: z.string().min(1),

    /**
     * PgBouncer connection string (transaction pooling). When set, the app's queries use it
     * instead of DATABASE_URL; migrations keep DATABASE_URL.
     */
    DATABASE_POOLER_URL: z.string().min(1).optional(),

    /** SQS queue used for asynchronous organization activity-log events. */
    ACTIVITY_LOG_SQS_QUEUE_URL: z.url(),

    /** AWS region used to sign activity-log SQS requests. */
    AWS_REGION: z.string().min(1),

    /** IAM role assumed through Vercel OIDC for activity-log SQS requests. */
    AWS_ROLE_ARN: z.string().min(1).optional(),

    /** OpenAI API key used for CLI sandbox translation. Optional when AI Gateway or that feature is unused. */
    OPENAI_API_KEY: z.string().min(1).optional(),

    /** Vercel AI Gateway API key used for CLI sandbox translation. Optional when OpenAI is configured. */
    AI_GATEWAY_API_KEY: z.string().min(1).optional(),

    /** Optional Vercel AI Gateway base URL override for CLI sandbox translation. */
    AI_GATEWAY_BASE_URL: z.string().min(1).optional(),

    /**
     * Access key of Hyperlocalise's own Lara Translate account, used for managed Lara
     * translations. Optional: without both values, managed Lara is unavailable. Use separate keys
     * for production and staging.
     */
    LARA_ACCESS_KEY_ID: z.string().min(1).optional(),
    LARA_ACCESS_KEY_SECRET: z.string().min(1).optional(),

    /** Master encryption key for provider credentials. Must be a high-entropy 32-byte base64 value. */
    PROVIDER_CREDENTIALS_MASTER_KEY: z.string().min(1),

    /** GitHub App ID from the GitHub App settings page. Required for GitHub bot integration. */
    GITHUB_APP_ID: z.string().min(1).optional(),

    /** GitHub App slug used in the GitHub App installation URL. Required for GitHub bot integration. */
    GITHUB_APP_SLUG: z.string().min(1).optional(),

    /** GitHub App private key (PEM format). Required for GitHub bot integration. */
    GITHUB_APP_PRIVATE_KEY: z.string().min(1).optional(),

    /** Secret used by GitHub to sign webhook payloads. Required for secure webhook handling. */
    GITHUB_APP_WEBHOOK_SECRET: z.string().min(1).optional(),

    /** Server-generated secret for signing OAuth `state` parameters during GitHub App installation. */
    GITHUB_OAUTH_STATE_SECRET: z.string().min(1).optional(),

    /** Postgres URL dedicated to chat state persistence. Optional — falls back to in-memory adapters. */
    CHAT_STATE_DATABASE_URL: z.string().min(1).optional(),

    /** WorkOS API key for authentication and organization management. */
    WORKOS_API_KEY: z.string().min(1).optional(),

    /** WorkOS client ID for OAuth flows. */
    WORKOS_CLIENT_ID: z.string().min(1).optional(),

    /** Redirect URI registered in WorkOS for OAuth callbacks. */
    WORKOS_REDIRECT_URI: z.url().optional(),

    /** Password for encrypting WorkOS session cookies. Must be at least 32 characters. */
    WORKOS_COOKIE_PASSWORD: z.string().min(32).optional(),

    /** Secret used by WorkOS to sign webhook payloads. Required for secure WorkOS webhook handling. */
    WORKOS_WEBHOOK_SECRET: z.string().min(1).optional(),

    /**
     * Optional WorkOS API hostname override (e.g. `localhost` for workos-emulate).
     * AuthKit and `getWorkosServerClient` both honor this. Rejected in production.
     */
    WORKOS_API_HOSTNAME: z.string().min(1).optional(),

    /**
     * Whether the WorkOS API uses HTTPS. Set to `false` for workos-emulate.
     * Defaults to HTTPS when unset (AuthKit/SDK default).
     */
    WORKOS_API_HTTPS: z.enum(["true", "false"]).optional(),

    /** Optional WorkOS API port override (e.g. `4100` for workos-emulate). */
    WORKOS_API_PORT: z.coerce.number().int().positive().optional(),

    /**
     * How often the WorkOS feature-flag client downloads flags, in milliseconds. Unset keeps the
     * SDK's 30 seconds; the SDK will not poll more often than every 5 seconds. The e2e stack sets
     * it low so a test that turns a flag on waits seconds, not half a minute.
     */
    WORKOS_FEATURE_FLAGS_POLLING_INTERVAL_MS: z.coerce.number().int().positive().optional(),

    /**
     * How long the public audit leaderboard and ranks are kept, in seconds. Unset keeps them for 5
     * minutes. go-svc reads the same name. Only the e2e stack sets it, so a test that looks for a
     * new score waits seconds.
     */
    LOCALISATION_AUDIT_SCORES_CACHE_SECONDS: z.coerce.number().int().positive().optional(),

    /**
     * AuthKit domain for agent registration (host only, no scheme).
     * Used to reverse-proxy `/auth.md` and to verify agent access-token JWTs.
     * Example: `hyperlocalise.authkit.app`
     */
    WORKOS_AUTHKIT_DOMAIN: z
      .string()
      .regex(/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/i, "AuthKit domain must be a hostname")
      .optional(),

    /** Secret used by Flags SDK for toolbar overrides and encrypted flag values. */
    FLAGS_SECRET: z.string().min(32).optional(),

    /** Resend API key for sending and receiving emails. Required for email bot integration. */
    RESEND_API_KEY: z.string().min(1).optional(),

    /** Resend webhook secret for verifying inbound email webhooks. Required for secure email handling. */
    RESEND_WEBHOOK_SECRET: z.string().min(1).optional(),

    /** From address for outbound emails sent by the email bot. */
    RESEND_FROM_ADDRESS: z.email().optional(),

    /** Display name for outbound emails sent by the email bot. */
    RESEND_FROM_NAME: z.string().min(1).optional(),

    /** Slack OAuth client ID for multi-workspace adapter. Required for Slack bot integration. */
    SLACK_CLIENT_ID: z.string().min(1).optional(),

    /** Slack OAuth client secret for multi-workspace adapter. Required for Slack bot integration. */
    SLACK_CLIENT_SECRET: z.string().min(1).optional(),

    /** Slack signing secret for webhook verification. Required for secure Slack webhook handling. */
    SLACK_SIGNING_SECRET: z.string().min(1).optional(),

    /** Secret used to sign Slack OAuth state parameters. Required for Slack workspace installation. */
    SLACK_OAUTH_STATE_SECRET: z.string().min(1).optional(),

    /** Slack OAuth redirect URI. Optional — falls back to the current request origin. */
    SLACK_REDIRECT_URI: z.url().optional(),

    /**
     * Bot token for the Hyperlocalise Slack workspace. Used to create Slack
     * Connect channels and email client invites. Distinct from the per-org
     * Slack agent install.
     */
    SLACK_CONNECT_BOT_TOKEN: z.string().min(1).optional(),

    /**
     * Comma-separated Slack user IDs to add to each new Slack Connect channel
     * (Hyperlocalise CS / account owners).
     */
    SLACK_CONNECT_HOST_USER_IDS: z.string().min(1).optional(),

    /** Channel name prefix for Slack Connect client channels. Default `ext`. */
    SLACK_CONNECT_CHANNEL_PREFIX: z.string().min(1).max(20).optional(),

    /** Autumn secret key for server-side usage tracking. */
    AUTUMN_API_KEY: z.string().min(1).optional(),

    /** Signs what Autumn sends to `/api/webhooks/autumn`. Without it those deliveries are refused. */
    AUTUMN_WEBHOOK_SECRET: z.string().min(1).optional(),

    /** Optional Autumn API URL override, for a local stand-in. */
    AUTUMN_API_URL: z.url().optional(),

    /**
     * How long pages remember whether a plan has a feature. Defaults to a minute. The e2e stack
     * sets 0, so a test that changes the plan sees it on the next page.
     */
    AUTUMN_PLAN_CHECK_CACHE_MS: z.coerce.number().int().nonnegative().optional(),

    /** Autumn custom model ID used to price one generated image as one synthetic token. */
    AI_CREDIT_IMAGE_MODEL_ID: z.string().min(1).default("custom/hyperlocalise-gpt-image-2"),

    /** Autumn custom model ID used to price one generated video second as one synthetic token. */
    AI_CREDIT_VIDEO_MODEL_ID: z.string().min(1).default("custom/hyperlocalise-seedance-2-5"),

    /** Version recorded with each managed AI price calculation. */
    AI_CREDIT_PRICING_VERSION: z.string().min(1).default("2026-09-01"),

    /**
     * What a customer pays in USD for 1,000,000 source characters translated by Lara, shown as the
     * estimated cost before a job. It only informs: the billing service and Autumn set the charge,
     * so change this by hand whenever the rate or the markup there changes. Never commit a value,
     * because this repository is public. Without it, dialogs show the counts and no cost.
     */
    LARA_CUSTOMER_USD_PER_MILLION_CHARACTERS: z.coerce.number().positive().optional(),
    /** The same for Lara Think at low effort, which has its own price. Never commit a value. */
    LARA_THINK_LOW_CUSTOMER_USD_PER_MILLION_CHARACTERS: z.coerce.number().positive().optional(),

    /**
     * GA4 Measurement Protocol API secret. Optional — without it, server-side
     * custom events still go to Vercel Analytics but are skipped for Google.
     */
    GA_MEASUREMENT_PROTOCOL_API_SECRET: z.string().min(1).optional(),

    /** Enables MCP OAuth and transport endpoints. */
    MCP_AUTH_ENABLED: z
      .enum(["true", "false"])
      .default("true")
      .transform((value) => value === "true"),

    /** Allows public dynamic MCP OAuth client registration. Opt in for development. */
    MCP_ALLOW_DYNAMIC_REGISTRATION: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),

    /** Token OpenAI issues to verify our domain for the ChatGPT plugin directory. */
    OPENAI_APPS_CHALLENGE_TOKEN: z.string().trim().min(1).optional(),

    /** Adds the Zernio paid ads tools to the hosted MCP server. Automations do not need it. */
    MCP_ZERNIO_TOOLS_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),

    /** MCP opaque access token lifetime in minutes. */
    MCP_TOKEN_LIFETIME_MINUTES: z.coerce.number().int().positive().default(60),

    /** MCP refresh token lifetime in days. */
    MCP_REFRESH_TOKEN_LIFETIME_DAYS: z.coerce.number().int().positive().default(30),

    /** AES-256-GCM key for MCP token encryption at rest. */
    MCP_ENCRYPTION_KEY: z.string().min(1).optional(),

    /**
     * Public base URL for inbound TMS webhooks (e.g. https://app.hyperlocalise.com).
     * When set, hosted deployments attempt automatic provider webhook registration.
     */
    HYPERLOCALISE_PUBLIC_APP_URL: z.url().optional(),

    /**
     * Shared secret for Vercel Cron and manual cron invocations.
     * Vercel sends `Authorization: Bearer <CRON_SECRET>` when this env var is set.
     */
    CRON_SECRET: z.string().min(1).optional(),

    /** Maximum repositories processed per GitHub automation dispatch cron tick. */
    GITHUB_REPOSITORY_AUTOMATION_DISPATCH_MAX_REPOS_PER_TICK: z.coerce
      .number()
      .int()
      .positive()
      .default(100),

    /** Maximum sandboxes deleted per sandbox cleanup cron tick. */
    SANDBOX_CLEANUP_MAX_PER_TICK: z.coerce.number().int().positive().default(100),

    /** Maximum snapshots deleted per snapshot cleanup cron tick. */
    SNAPSHOT_CLEANUP_MAX_PER_TICK: z.coerce.number().int().positive().default(100),

    /** Maximum native projects scanned per translation QA cron tick. */
    TRANSLATION_QA_SCAN_MAX_PROJECTS_PER_TICK: z.coerce.number().int().positive().default(10),

    /**
     * OCI image ref for custom Vercel Sandboxes (VCR), e.g.
     * `vcr.vercel.com/<team>/<project>/hyperlocalise-sandbox:latest`.
     * Used when release flag `release-sandbox-vcr-image` or
     * `release-qa-sandbox-vcr-image` (QA only) is enabled.
     */
    VERCEL_SANDBOX_IMAGE: z.string().min(1).optional(),

    /**
     * Env-backed decide for release flag `release-sandbox-vcr-image`.
     * When true (and `VERCEL_SANDBOX_IMAGE` is set), sandboxes create from the
     * custom VCR image instead of the managed `vercel/sandbox/node:26` image.
     */
    RELEASE_SANDBOX_VCR_IMAGE: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),

    /**
     * Env-backed decide for release flag `release-qa-sandbox-vcr-image`.
     * When true (and `VERCEL_SANDBOX_IMAGE` is set), translation QA sandboxes
     * use the custom VCR image without enabling the global sandbox cutover.
     */
    RELEASE_QA_SANDBOX_VCR_IMAGE: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),

    /**
     * Tilion API key. When set, localisation audits render pages in Tilion cloud
     * browsers instead of Vercel Sandboxes, falling back to the sandbox on failure.
     */
    TILION_API_KEY: z.string().min(1).optional(),

    /** Canva app ID used to verify Canva JWTs for the integration API. */
    CANVA_APP_ID: z.string().min(1).optional(),

    /**
     * Comma-separated browser origins for the Canva integration API. Use `*` to reflect
     * any Origin in development. Defaults to `*` when `NODE_ENV` is `development`.
     */
    CANVA_CORS_ORIGINS: z.string().min(1).optional(),

    /** Canva app origin used for local development CORS. */
    CANVA_APP_ORIGIN: z.string().url().optional(),

    /** OAuth client id registered for the Canva app in the Developer Portal. */
    CANVA_OAUTH_CLIENT_ID: z.string().min(1).optional(),

    /** OAuth client secret registered for the Canva app in the Developer Portal. */
    CANVA_OAUTH_CLIENT_SECRET: z.string().min(1).optional(),

    /**
     * Comma-separated redirect URIs allowed for Canva OAuth. Defaults to
     * Canva's apps OAuth callback when unset.
     */
    CANVA_OAUTH_REDIRECT_URI: z.string().min(1).optional(),

    /**
     * Comma-separated browser origins for the Figma plugin API. Defaults to `*` in
     * development.
     */
    FIGMA_CORS_ORIGINS: z.string().min(1).optional(),

    /** Public OAuth client id for the Figma plugin (PKCE, no client secret). */
    FIGMA_OAUTH_CLIENT_ID: z.string().min(1).optional(),

    /** Comma-separated redirect URIs allowed for Figma plugin OAuth. */
    FIGMA_OAUTH_REDIRECT_URI: z.string().min(1).optional(),

    /** Base URL for browser e2e tests. Defaults to http://localhost:3000. */
    E2E_BASE_URL: z.url().optional(),

    /**
     * Name or ARN of the memory-match Lambda. When set, translation memory matching for file
     * jobs and Reports runs there (it reads the entries itself) instead of loading and indexing
     * them in this process, which stays the fallback when the Lambda fails. Defaults to the
     * production Lambda on the production deployment only, as it reads the production database.
     * Set it to an empty string there to match in this process.
     */
    MEMORY_MATCH_LAMBDA_FUNCTION: z.string().optional(),
    /**
     * Name or ARN of the qa-validate Lambda, which QA scans use for workspaces with
     * `workspace-qa-validate-lambda` on. Defaults to the production Lambda on the production
     * deployment only. Unset or empty, every scan uses the sandbox.
     */
    QA_VALIDATE_LAMBDA_FUNCTION: z.string().optional(),
    /**
     * SQS queue of the file-translation-prepare Lambda. When set, key-value file jobs on the
     * managed model in workspaces with `workspace-file-translation-pipeline` on run on the
     * queued Go pipeline. Unset, every file job uses the sandbox workflow.
     */
    FILE_TRANSLATION_PREPARE_QUEUE_URL: z.string().optional(),

    /** Private S3 bucket that stores hosted OTA objects. */
    OTA_S3_BUCKET: z.string().min(1).optional(),

    /** Region for the hosted OTA bucket. Defaults to AWS_REGION. */
    OTA_S3_REGION: z.string().min(1).optional(),

    /** Optional HTTPS endpoint override for S3-compatible hosted OTA storage. */
    OTA_S3_ENDPOINT: z.url().optional(),

    /** Force path-style addressing for the hosted OTA bucket. */
    OTA_S3_FORCE_PATH_STYLE: z.enum(["true", "false"]).optional(),

    /**
     * Public origin clients fetch. Defaults to
     * `https://public-api.hyperlocalise.com/ota`. Local development can point
     * this at the app origin plus `/api/ota`.
     */
    OTA_PUBLIC_BASE_URL: z.url().optional(),

    /** CloudFront distribution ID used to invalidate `/{hash}/*` after a release. */
    OTA_CLOUDFRONT_DISTRIBUTION_ID: z.string().min(1).optional(),
  },
  client: {
    /** Public runtime environment exposed to the browser. Mirrors NODE_ENV. */
    NEXT_PUBLIC_APP_ENV: z.enum(["development", "test", "production"]).default("development"),

    /**
     * Origin of go-svc, for calls from the browser and from the Next.js server. Optional: defaults
     * to `https://api.hyperlocalise.com`. Local dev uses `http://127.0.0.1:8080`.
     */
    NEXT_PUBLIC_API_BASE_URL: z.url().optional(),

    /**
     * Origin of Harmonia, the content editor's sync service, for calls from the browser. Optional:
     * defaults to `https://harmonia.hyperlocalise.com`. Local dev uses `http://localhost:8082`.
     */
    NEXT_PUBLIC_HARMONIA_BASE_URL: z.url().optional(),

    /** Public WorkOS OAuth redirect URI exposed to the browser. Optional — falls back to WORKOS_REDIRECT_URI. */
    NEXT_PUBLIC_WORKOS_REDIRECT_URI: z.url().optional(),

    /**
     * PostHog project token. Optional — without it, PostHog analytics and error
     * tracking no-op. The token is public by design (`phc_…`).
     */
    NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: z.string().min(1).optional(),

    /**
     * PostHog ingest host. Optional — defaults to US Cloud. Use
     * `https://eu.i.posthog.com` for EU Cloud.
     */
    NEXT_PUBLIC_POSTHOG_HOST: z.url().optional(),
  },
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
    NEXT_PUBLIC_API_BASE_URL:
      process.env.NEXT_PUBLIC_API_BASE_URL ?? (isTestEnv ? "http://127.0.0.1:8080" : undefined),
    NEXT_PUBLIC_HARMONIA_BASE_URL: process.env.NEXT_PUBLIC_HARMONIA_BASE_URL,
    DATABASE_URL: process.env.DATABASE_URL,
    DATABASE_POOLER_URL: process.env.DATABASE_POOLER_URL || undefined,
    ACTIVITY_LOG_SQS_QUEUE_URL:
      process.env.ACTIVITY_LOG_SQS_QUEUE_URL ??
      (isTestEnv ? "https://sqs.test.local/123456789012/activity-log" : undefined),
    AWS_REGION: process.env.AWS_REGION ?? (isTestEnv ? "us-east-1" : undefined),
    AWS_ROLE_ARN: process.env.AWS_ROLE_ARN,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY ?? (isTestEnv ? "test-openai-api-key" : undefined),
    AI_GATEWAY_API_KEY: process.env.AI_GATEWAY_API_KEY,
    AI_GATEWAY_BASE_URL: process.env.AI_GATEWAY_BASE_URL,
    LARA_ACCESS_KEY_ID: process.env.LARA_ACCESS_KEY_ID,
    LARA_ACCESS_KEY_SECRET: process.env.LARA_ACCESS_KEY_SECRET,
    PROVIDER_CREDENTIALS_MASTER_KEY:
      process.env.PROVIDER_CREDENTIALS_MASTER_KEY ??
      (isTestEnv ? "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=" : undefined),
    GITHUB_APP_ID: process.env.GITHUB_APP_ID ?? (isTestEnv ? "123" : undefined),
    GITHUB_APP_SLUG: process.env.GITHUB_APP_SLUG ?? (isTestEnv ? "hyperlocalise" : undefined),
    GITHUB_APP_PRIVATE_KEY:
      process.env.GITHUB_APP_PRIVATE_KEY ?? (isTestEnv ? "test-github-app-private-key" : undefined),
    GITHUB_APP_WEBHOOK_SECRET:
      process.env.GITHUB_APP_WEBHOOK_SECRET ??
      (isTestEnv ? "test-github-app-webhook-secret" : undefined),
    GITHUB_OAUTH_STATE_SECRET:
      process.env.GITHUB_OAUTH_STATE_SECRET ??
      (isTestEnv ? "test-github-oauth-state-secret" : undefined),
    CHAT_STATE_DATABASE_URL: process.env.CHAT_STATE_DATABASE_URL,
    WORKOS_API_KEY: process.env.WORKOS_API_KEY ?? (isTestEnv ? "test-workos-api-key" : undefined),
    WORKOS_CLIENT_ID: process.env.WORKOS_CLIENT_ID ?? (isTestEnv ? "client_test" : undefined),
    WORKOS_REDIRECT_URI:
      process.env.WORKOS_REDIRECT_URI ?? (isTestEnv ? "http://localhost:3000/callback" : undefined),
    WORKOS_COOKIE_PASSWORD:
      process.env.WORKOS_COOKIE_PASSWORD ??
      (isTestEnv ? "test-workos-cookie-password-at-least-32-chars" : undefined),
    WORKOS_WEBHOOK_SECRET:
      process.env.WORKOS_WEBHOOK_SECRET ?? (isTestEnv ? "test-workos-webhook-secret" : undefined),
    WORKOS_API_HOSTNAME: process.env.WORKOS_API_HOSTNAME,
    WORKOS_API_HTTPS: process.env.WORKOS_API_HTTPS as "true" | "false" | undefined,
    WORKOS_API_PORT: process.env.WORKOS_API_PORT,
    WORKOS_FEATURE_FLAGS_POLLING_INTERVAL_MS: process.env.WORKOS_FEATURE_FLAGS_POLLING_INTERVAL_MS,
    LOCALISATION_AUDIT_SCORES_CACHE_SECONDS: process.env.LOCALISATION_AUDIT_SCORES_CACHE_SECONDS,
    WORKOS_AUTHKIT_DOMAIN:
      process.env.WORKOS_AUTHKIT_DOMAIN ?? (isTestEnv ? "authkit.test" : undefined),
    FLAGS_SECRET:
      process.env.FLAGS_SECRET ??
      (isTestEnv ? "test-flags-secret-at-least-32-characters-long" : undefined),
    RESEND_API_KEY: process.env.RESEND_API_KEY ?? (isTestEnv ? "test-resend-api-key" : undefined),
    RESEND_WEBHOOK_SECRET:
      process.env.RESEND_WEBHOOK_SECRET ?? (isTestEnv ? "test-resend-webhook-secret" : undefined),
    RESEND_FROM_ADDRESS:
      process.env.RESEND_FROM_ADDRESS ?? (isTestEnv ? "bot@example.com" : undefined),
    RESEND_FROM_NAME: process.env.RESEND_FROM_NAME ?? (isTestEnv ? "Hyperlocalise Bot" : undefined),
    SLACK_CLIENT_ID:
      process.env.SLACK_CLIENT_ID ?? (isTestEnv ? "test-slack-client-id" : undefined),
    SLACK_CLIENT_SECRET:
      process.env.SLACK_CLIENT_SECRET ?? (isTestEnv ? "test-slack-client-secret" : undefined),
    SLACK_SIGNING_SECRET:
      process.env.SLACK_SIGNING_SECRET ?? (isTestEnv ? "test-slack-signing-secret" : undefined),
    SLACK_OAUTH_STATE_SECRET:
      process.env.SLACK_OAUTH_STATE_SECRET ??
      (isTestEnv ? "test-slack-oauth-state-secret" : undefined),
    SLACK_REDIRECT_URI: process.env.SLACK_REDIRECT_URI,
    SLACK_CONNECT_BOT_TOKEN: process.env.SLACK_CONNECT_BOT_TOKEN,
    SLACK_CONNECT_HOST_USER_IDS: process.env.SLACK_CONNECT_HOST_USER_IDS,
    SLACK_CONNECT_CHANNEL_PREFIX: process.env.SLACK_CONNECT_CHANNEL_PREFIX,
    AUTUMN_API_KEY: process.env.AUTUMN_API_KEY,
    AUTUMN_WEBHOOK_SECRET: process.env.AUTUMN_WEBHOOK_SECRET,
    AUTUMN_API_URL: process.env.AUTUMN_API_URL,
    AUTUMN_PLAN_CHECK_CACHE_MS: process.env.AUTUMN_PLAN_CHECK_CACHE_MS,
    AI_CREDIT_IMAGE_MODEL_ID:
      process.env.AI_CREDIT_IMAGE_MODEL_ID ?? "custom/hyperlocalise-gpt-image-2",
    AI_CREDIT_VIDEO_MODEL_ID:
      process.env.AI_CREDIT_VIDEO_MODEL_ID ?? "custom/hyperlocalise-seedance-2-5",
    AI_CREDIT_PRICING_VERSION: process.env.AI_CREDIT_PRICING_VERSION ?? "2026-09-01",
    LARA_CUSTOMER_USD_PER_MILLION_CHARACTERS:
      process.env.LARA_CUSTOMER_USD_PER_MILLION_CHARACTERS || undefined,
    LARA_THINK_LOW_CUSTOMER_USD_PER_MILLION_CHARACTERS:
      process.env.LARA_THINK_LOW_CUSTOMER_USD_PER_MILLION_CHARACTERS || undefined,
    GA_MEASUREMENT_PROTOCOL_API_SECRET: process.env.GA_MEASUREMENT_PROTOCOL_API_SECRET,
    MCP_AUTH_ENABLED: process.env.MCP_AUTH_ENABLED ?? "true",
    MCP_ALLOW_DYNAMIC_REGISTRATION:
      process.env.MCP_ALLOW_DYNAMIC_REGISTRATION ?? (isTestEnv ? "true" : "false"),
    OPENAI_APPS_CHALLENGE_TOKEN: process.env.OPENAI_APPS_CHALLENGE_TOKEN,
    MCP_ZERNIO_TOOLS_ENABLED: process.env.MCP_ZERNIO_TOOLS_ENABLED,
    MCP_TOKEN_LIFETIME_MINUTES: process.env.MCP_TOKEN_LIFETIME_MINUTES,
    MCP_REFRESH_TOKEN_LIFETIME_DAYS: process.env.MCP_REFRESH_TOKEN_LIFETIME_DAYS,
    MCP_ENCRYPTION_KEY:
      process.env.MCP_ENCRYPTION_KEY ??
      (isTestEnv ? "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=" : undefined),
    HYPERLOCALISE_PUBLIC_APP_URL:
      process.env.HYPERLOCALISE_PUBLIC_APP_URL ??
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined) ??
      (isTestEnv ? "https://app.example.test" : undefined),
    CRON_SECRET: process.env.CRON_SECRET ?? (isTestEnv ? "test-cron-secret" : undefined),
    GITHUB_REPOSITORY_AUTOMATION_DISPATCH_MAX_REPOS_PER_TICK:
      process.env.GITHUB_REPOSITORY_AUTOMATION_DISPATCH_MAX_REPOS_PER_TICK,
    SANDBOX_CLEANUP_MAX_PER_TICK: process.env.SANDBOX_CLEANUP_MAX_PER_TICK,
    SNAPSHOT_CLEANUP_MAX_PER_TICK: process.env.SNAPSHOT_CLEANUP_MAX_PER_TICK,
    TRANSLATION_QA_SCAN_MAX_PROJECTS_PER_TICK:
      process.env.TRANSLATION_QA_SCAN_MAX_PROJECTS_PER_TICK,
    VERCEL_SANDBOX_IMAGE: process.env.VERCEL_SANDBOX_IMAGE,
    RELEASE_SANDBOX_VCR_IMAGE: process.env.RELEASE_SANDBOX_VCR_IMAGE,
    RELEASE_QA_SANDBOX_VCR_IMAGE: process.env.RELEASE_QA_SANDBOX_VCR_IMAGE,
    TILION_API_KEY: process.env.TILION_API_KEY,
    CANVA_APP_ID: process.env.CANVA_APP_ID ?? (isTestEnv ? "test-canva-app-id" : undefined),
    CANVA_CORS_ORIGINS:
      process.env.CANVA_CORS_ORIGINS ?? defaultIntegrationCorsOriginsInDevelopment,
    CANVA_APP_ORIGIN: process.env.CANVA_APP_ORIGIN,
    CANVA_OAUTH_CLIENT_ID:
      process.env.CANVA_OAUTH_CLIENT_ID ?? (isTestEnv ? "test-canva-oauth-client" : undefined),
    CANVA_OAUTH_CLIENT_SECRET:
      process.env.CANVA_OAUTH_CLIENT_SECRET ?? (isTestEnv ? "test-canva-oauth-secret" : undefined),
    CANVA_OAUTH_REDIRECT_URI:
      process.env.CANVA_OAUTH_REDIRECT_URI ??
      (isTestEnv
        ? "https://www.canva.com/apps/oauth/authorized,https://canva.example.test/oauth/callback"
        : undefined),
    FIGMA_CORS_ORIGINS:
      process.env.FIGMA_CORS_ORIGINS ?? defaultIntegrationCorsOriginsInDevelopment,
    FIGMA_OAUTH_CLIENT_ID:
      process.env.FIGMA_OAUTH_CLIENT_ID ?? (isTestEnv ? "test-figma-oauth-client" : undefined),
    FIGMA_OAUTH_REDIRECT_URI:
      process.env.FIGMA_OAUTH_REDIRECT_URI ??
      (isTestEnv
        ? "https://www.figma.com/apps/oauth/authorized,http://localhost:3000/connect/figma/oauth/callback,figma://oauth/callback"
        : undefined),
    E2E_BASE_URL: process.env.E2E_BASE_URL,
    MEMORY_MATCH_LAMBDA_FUNCTION:
      process.env.MEMORY_MATCH_LAMBDA_FUNCTION ??
      (isProductionDeployment ? "hyperlocalise-prod-memory-match" : undefined),
    QA_VALIDATE_LAMBDA_FUNCTION:
      process.env.QA_VALIDATE_LAMBDA_FUNCTION ??
      (isProductionDeployment ? "hyperlocalise-prod-qa-validate" : undefined),
    FILE_TRANSLATION_PREPARE_QUEUE_URL: process.env.FILE_TRANSLATION_PREPARE_QUEUE_URL,
    OTA_S3_BUCKET: process.env.OTA_S3_BUCKET,
    OTA_S3_REGION: process.env.OTA_S3_REGION,
    OTA_S3_ENDPOINT: process.env.OTA_S3_ENDPOINT,
    OTA_S3_FORCE_PATH_STYLE: process.env.OTA_S3_FORCE_PATH_STYLE as "true" | "false" | undefined,
    OTA_PUBLIC_BASE_URL:
      process.env.OTA_PUBLIC_BASE_URL ?? (isTestEnv ? "https://ota.test" : undefined),
    OTA_CLOUDFRONT_DISTRIBUTION_ID: process.env.OTA_CLOUDFRONT_DISTRIBUTION_ID,
    NEXT_PUBLIC_WORKOS_REDIRECT_URI:
      process.env.NEXT_PUBLIC_WORKOS_REDIRECT_URI ??
      process.env.WORKOS_REDIRECT_URI ??
      (isTestEnv ? "http://localhost:3000/auth/callback" : undefined),
    NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN,
    NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
  },
});

// Fail fast if a production deployment points AuthKit at a non-WorkOS host.
assertWorkosApiHostnameSafe();
