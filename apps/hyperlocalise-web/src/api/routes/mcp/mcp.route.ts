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
import { requestLog } from "@/api/request-log";
import { mcpActivityActor } from "@/api/routes/mcp/mcp-activity-actor";
import { createHash, randomUUID } from "node:crypto";

import { and, desc, eq, gt, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { evlog } from "evlog/hono";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { createMiddleware } from "hono/factory";
import { validator } from "hono/validator";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import {
  organizationIssuesQuerySchema,
  type OrganizationIssuesQuery,
} from "@/api/routes/issues/issues.schema";
import { PROJECT_ARCHIVED_ERROR } from "@/lib/projects/archived-project";
import {
  organizationIssueService,
  type OrganizationIssueListItem,
} from "@/lib/projects/issue-sheet/organization-issue-service";
import { issueIdSchema } from "@/lib/projects/issue-identifier/project-issue-identifier";
import { z } from "zod";

import { registerZernioMcpTools } from "@/api/routes/mcp/zernio-tools";
import { registerTranslatorMcpTools } from "@/api/routes/mcp/translator-tools";
import { registerProjectManagerMcpTools } from "@/api/routes/mcp/project-manager-tools";
import { registerWorkspaceMcpTools } from "@/api/routes/mcp/workspace-tools/register-workspace-tools";
import {
  MCP_CREATE_TOOL,
  MCP_READ_ONLY_TOOL,
  mcpToolError,
} from "@/api/routes/mcp/mcp-tool-result";
import { apiAuthContextFromMcpAuth } from "@/api/auth/mcp-access";
import { normalizedGlossaryTermStatusFromStatus } from "@/lib/providers/contracts/glossary-term-status";
import { projectIdSchema } from "@/lib/projects/identity/project-id";
import {
  buildAccessibleProjectsWhere,
  buildProjectLinkedGlossaryWhere,
  canAccessGlossary,
  canAccessProject,
  glossaryReadsLocaleWhere,
  ownedProjectWhere,
  resolveCallerProjectAccessLevel,
} from "@/api/auth/team-access";
import {
  accessAllowsIssueEdit,
  accessAllowsLocale,
  accessAllowsProjectManagement,
  mcpLocaleForbidden,
  mcpOutsideAssignedTask,
  mcpLocaleReadForbidden,
  projectAllowsLocale,
} from "@/api/routes/mcp/mcp-locale-access";
import { jobIdParamsSchema } from "@/api/routes/public-jobs/public-jobs.schema";
import {
  findAccessiblePublicJob,
  listAccessiblePublicJobs,
  toMcpJobEnvelope,
} from "@/api/routes/public-jobs/public-jobs.read";
import {
  createAuthorizationCode,
  createMcpAuthorizationRequest,
  createMcpConsentGrant,
  generateMcpToken,
  getMcpTokenExpiry,
  hashMcpToken,
  markAuthorizationCodeUsed,
  createMcpBearerAuthMiddleware,
  MCP_AUTH_REQUEST_COOKIE,
  MCP_CONSENT_COOKIE,
  parseAuthorizationCode,
  parseMcpAuthorizationRequest,
  parseMcpConsentGrant,
  resolveAuthoritativeMcpSessionAuth,
  verifyPkceChallenge,
  type McpAuthVariables,
  type McpAuthorizationRequestPayload,
} from "@/api/auth/mcp";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { hasCapability } from "@/api/auth/policy";
import { VendorAccessDeniedError } from "@/api/auth/vendor-access";
import { resolveApiAuthContextFromSession } from "@/api/auth/workos-session";
import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import { canonicalMcpResource, isCanonicalMcpResource } from "@/api/auth/mcp-resource";
import {
  isHttpLoopbackUrl,
  isRegisteredRedirectUri,
  resolveMcpClientMetadata,
} from "@/api/auth/mcp-client-metadata";
import { assertNever } from "@/lib/primitives/assert-never/assert-never";
import { isErr } from "@/lib/primitives/result/results";
import {
  issueSheetCreateIssueBodySchema,
  issueSheetFeedQuerySchema,
  issueSheetUpdateIssueBodySchema,
} from "@/api/routes/project/issue-sheet.schema";
import { enqueueQueryCreatedActivity } from "@/lib/activity-log/query-events";
import {
  IssueSheetService,
  type IssueSheetIssue,
} from "@/lib/projects/issue-sheet/issue-sheet-service";
import {
  isJobCreateAllowed,
  isProjectWriteAllowed,
  isWriteBackApproveAllowed,
  isWriteBackTranslationAllowed,
} from "@/api/auth/capability-guards";
import {
  projectFileCatTranslationBodySchema,
  type ProjectFileRecord,
} from "@/api/routes/project/project.schema";
import { projectFileCatQueueSortSchema } from "@/lib/projects/content-editor/queue-filter-schema";
import {
  filterProjectFiles,
  listProjectFilesForProject,
} from "@/lib/projects/files/project-file-service";
import { loadMcpProjectStatus } from "@/api/routes/mcp/mcp-project-status";
import {
  IssueSheetCommentService,
  type IssueSheetComment,
} from "@/lib/projects/issue-sheet/issue-sheet-comment-service";
import { issueSheetCommentCreateBodySchema } from "@/api/routes/project/issue-sheet-comments.schema";
import {
  loadMcpListTranslations,
  mcpListTranslationsQueueFilters,
} from "@/api/routes/mcp/mcp-list-translations";
import { glossaryIdParamsSchema } from "@/lib/glossary/glossary-api.schema";
import type { ApiAuthContext } from "@/api/auth/workos";
import {
  isQueryableNativeGlossaryId,
  queryGlossaryTerms,
  queryTranslationMemoryMatches,
  type QueryGlossaryHit,
} from "@/lib/tools/asset-tools";
import { loadMcpTranslation } from "@/api/routes/mcp/mcp-get-translation";
import { resolveProjectResourceTarget } from "@/api/routes/project/project.shared";
import type { ToolContext } from "@/lib/tools/types";
import { PRODUCT_USAGE_ANALYTICS_EVENTS } from "@/lib/analytics/events";
import { serverAnalytics } from "@/lib/analytics/server";
import {
  maxPublicUploadBytes,
  uploadBodySchema,
} from "@/api/routes/public-files/public-files.schema";
import { sourceContentType, sourceFilename } from "@/lib/file-storage/source-file-metadata";
import { uploadSourceFile } from "@/lib/projects/files/source-file-upload-service";
import { ensureOrganizationProjectRecord } from "@/lib/projects/organization/organization-project-service";
import { inferSupportedSourceUploadFormat } from "@/lib/translation/file-formats";
import { updateMcpTranslation } from "./mcp-update-translation";
import { downloadMcpTranslations } from "./mcp-download-translations";
import { mcpDownloadTranslationsInputSchema } from "./mcp-download-translations.schema";
import { mcpRunWorkflowInputSchema } from "./mcp-run-workflow.schema";
import { validateJobLocalesAgainstProject } from "@/lib/i18n/project-job-locales";
import {
  getLatestRepositorySourceFileVersion,
  getStoredFileForJobScope,
} from "@/lib/file-storage/records";
import { inferSupportedFileTranslationFileFormat } from "@/lib/translation/file-formats";
import { createTranslationJob } from "@/lib/agent-runtime/tools/translation-tools";
import { AI_DISABLED_CODE, aiDisabledMessage, readAiDisabledBy } from "@/lib/ai/ai-policy";
import { ensureAiFeaturesAllowed } from "@/lib/billing/ai-features";
import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { isAutumnBooleanFeatureEnabled } from "@/lib/billing/autumn-boolean-feature-access";
import { getOwnedGlossary, isGlossaryManageAllowed } from "@/lib/glossary/glossary-access";
import { getGlossaryProduct } from "@/lib/glossary/glossary-provider";
import { GlossaryValidationError } from "@/lib/glossary/glossary";
import {
  toolCanReadGlossaryLocale,
  toolCanAccessMemory,
  toolCanReadMemoryLocale,
  toolCanAccessProject,
} from "@/lib/tools/tool-access";
import { mcpCreateGlossaryConceptInputSchema } from "./mcp-create-glossary-concept.schema";
import { mcpQueryTranslationMemoryInputSchema } from "./mcp-query-translation-memory.schema";
import { mcpGetKnowledgeMemoryInputSchema } from "@/api/routes/mcp/mcp-get-knowledge-memory.schema";
import { mcpCheckGuidelinesInputSchema } from "@/api/routes/mcp/mcp-check-guidelines.schema";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { loadUploadedGuidelinesContext } from "@/lib/knowledge-memory/uploaded-guidelines-context";
import { resolveWorkspaceKnowledgeFlag } from "@/lib/flags/workspace-flags";

// upload_sources accepts up to maxPublicUploadBytes, possibly base64-encoded,
// so the transport body cap must leave room for that plus the JSON-RPC envelope.
const MCP_REQUEST_BODY_ENVELOPE_BYTES = 1024 * 1024;
const MAX_MCP_REQUEST_BODY_BYTES =
  Math.ceil((maxPublicUploadBytes * 4) / 3) + MCP_REQUEST_BODY_ENVELOPE_BYTES;

const SUPPORTED_MCP_SCOPES = ["mcp"];

const authorizationQuerySchema = z.object({
  response_type: z.literal("code"),
  client_id: z.string().min(1).max(2048),
  redirect_uri: z.url().max(2048),
  code_challenge: z.string().min(32).max(128),
  code_challenge_method: z.literal("S256"),
  scope: z.string().max(128).optional().default("mcp"),
  resource: z.string().max(2048).optional(),
  state: z.string().max(128).optional(),
  organizationSlug: z.string().max(128).optional(),
});

const tokenRequestSchema = z.discriminatedUnion("grant_type", [
  z.object({
    grant_type: z.literal("authorization_code"),
    code: z.string().min(1).max(8192),
    redirect_uri: z.url().max(2048),
    client_id: z.string().min(1).max(2048),
    code_verifier: z.string().min(43).max(128),
    resource: z.string().max(2048).optional(),
  }),
  z.object({
    grant_type: z.literal("refresh_token"),
    refresh_token: z.string().min(1).max(8192),
    client_id: z.string().min(1).max(2048).optional(),
    resource: z.string().max(2048).optional(),
  }),
]);

const registerClientSchema = z.object({
  client_name: z.string().min(1).max(128).optional(),
  redirect_uris: z.array(z.url().max(2048)).min(1).max(10),
  grant_types: z.array(z.string().max(32)).optional(),
  response_types: z.array(z.string().max(32)).optional(),
  scope: z.string().max(128).optional(),
});

function isAllowedRedirectUri(redirectUri: string): boolean {
  const url = new URL(redirectUri);

  return url.protocol === "https:" || isHttpLoopbackUrl(url);
}

async function findMcpClient(clientId: string, redirectUri: string) {
  const [registeredClient] = await db
    .select({
      clientId: schema.mcpOAuthClients.clientId,
      clientName: schema.mcpOAuthClients.clientName,
      redirectUris: schema.mcpOAuthClients.redirectUris,
    })
    .from(schema.mcpOAuthClients)
    .where(eq(schema.mcpOAuthClients.clientId, clientId))
    .limit(1);

  if (registeredClient && isRegisteredRedirectUri(registeredClient.redirectUris, redirectUri)) {
    return registeredClient;
  }

  if (!clientId.startsWith("https://")) {
    return null;
  }

  const metadataResult = await resolveMcpClientMetadata({
    clientId,
    redirectUri,
  });

  if (isErr(metadataResult)) {
    return null;
  }

  return metadataResult.value;
}

function endpointOrigin(c: { req: { url: string } }) {
  return new URL(c.req.url).origin;
}

function secureCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: "Lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

const MAX_MCP_AUTH_REQUEST_COOKIE_VALUE_LENGTH = 3_500;

function storeMcpAuthRequestCookie(c: Parameters<typeof setCookie>[0], token: string): boolean {
  if (token.length > MAX_MCP_AUTH_REQUEST_COOKIE_VALUE_LENGTH) {
    return false;
  }

  setCookie(c, MCP_AUTH_REQUEST_COOKIE, token, secureCookieOptions(15 * 60));

  return true;
}

function storeMcpConsentCookie(c: Parameters<typeof setCookie>[0], token: string) {
  setCookie(c, MCP_CONSENT_COOKIE, token, secureCookieOptions(5 * 60));
}

function clearMcpOAuthCookies(c: Parameters<typeof deleteCookie>[0]) {
  deleteCookie(c, MCP_AUTH_REQUEST_COOKIE, { path: "/" });
  deleteCookie(c, MCP_CONSENT_COOKIE, { path: "/" });
}

type SignedAuthRequest = Omit<McpAuthorizationRequestPayload, "expiresAt" | "nonce">;

/** The query that carries a signed request between the sign-in, consent and callback pages. */
function signedRequestQuery(
  request: SignedAuthRequest,
): Record<keyof z.infer<typeof authorizationQuerySchema>, string | undefined> {
  return {
    response_type: "code",
    client_id: request.clientId,
    redirect_uri: request.redirectUri,
    code_challenge: request.codeChallenge,
    code_challenge_method: request.codeChallengeMethod,
    scope: request.scope,
    resource: request.resource,
    state: request.state,
    organizationSlug: request.organizationSlug,
  };
}

function signedRequestUrl(path: string, origin: string, request: SignedAuthRequest) {
  const url = new URL(path, origin);
  for (const [key, value] of Object.entries(signedRequestQuery(request))) {
    if (value !== undefined) {
      url.searchParams.set(key, value);
    }
  }
  return url;
}

/**
 * The request the person started, from its signed cookie. Null when the cookie is missing or
 * expired, or when any field in the URL differs from it. Callers must use the returned values and
 * never the URL's.
 */
function readSignedAuthRequest(
  c: Parameters<typeof getCookie>[0],
  query: z.infer<typeof authorizationQuerySchema>,
) {
  const token = getCookie(c, MCP_AUTH_REQUEST_COOKIE);
  const request = token ? parseMcpAuthorizationRequest(token) : null;
  if (!request) {
    return null;
  }

  const signed = signedRequestQuery(request);
  const matches = (Object.keys(signed) as (keyof typeof signed)[]).every(
    (key) => signed[key] === query[key],
  );
  return matches ? request : null;
}

/** The scope to grant, or null when the client asks for one this server does not have. */
function parseRequestedScope(scope: string): string | null {
  const requested = scope.split(" ").filter(Boolean);
  if (requested.some((value) => !SUPPORTED_MCP_SCOPES.includes(value))) {
    return null;
  }
  return SUPPORTED_MCP_SCOPES.join(" ");
}

function renderMcpConsentPage(input: {
  clientName: string | null;
  redirectUri: string;
  organizationId: string;
  organizationName: string;
  scope: string;
  approveAction: string;
}) {
  const clientLabel = input.clientName?.trim() || "Unnamed MCP client";
  const escaped = (value: string) =>
    value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Authorize MCP access</title>
  </head>
  <body>
    <main>
      <h1>Authorize MCP access</h1>
      <p><strong>${escaped(clientLabel)}</strong> is requesting access to your Hyperlocalise workspace.</p>
      <ul>
        <li>Organization: ${escaped(input.organizationName)}</li>
        <li>Redirect URI: ${escaped(input.redirectUri)}</li>
        <li>Scope: ${escaped(input.scope)}</li>
      </ul>
      <form method="post" action="${escaped(input.approveAction)}">
        <input type="hidden" name="organizationId" value="${escaped(input.organizationId)}" />
        <button type="submit">Allow access</button>
      </form>
      <p><a href="/">Cancel</a></p>
    </main>
  </body>
</html>`;
}

async function issueAuthorizationCodeRedirect(
  c: { redirect: (location: string, status: 302) => Response },
  request: McpAuthorizationRequestPayload,
  auth: NonNullable<Awaited<ReturnType<typeof resolveApiAuthContextFromSession>>>,
  server: { issuer: string; resource: string },
) {
  const code = createAuthorizationCode({
    clientId: request.clientId,
    redirectUri: request.redirectUri,
    codeChallenge: request.codeChallenge,
    codeChallengeMethod: request.codeChallengeMethod,
    scope: request.scope,
    resource: request.resource ?? server.resource,
    state: request.state,
    userId: auth.user.localUserId,
    organizationId: auth.organization.localOrganizationId,
  });

  const redirectUrl = new URL(request.redirectUri);
  redirectUrl.searchParams.set("code", code);
  // RFC 9207. Without it, ChatGPT asks for a per-app redirect URI that its client document omits.
  redirectUrl.searchParams.set("iss", server.issuer);
  if (request.state !== undefined) {
    redirectUrl.searchParams.set("state", request.state);
  }

  return c.redirect(redirectUrl.toString(), 302);
}

function getMcpBasePath(apiBasePath: string) {
  return `${apiBasePath}/mcp`;
}

export function getMcpAuthorizationServerMetadata(origin: string, apiBasePath = "/api") {
  const mcpBasePath = getMcpBasePath(apiBasePath);

  return {
    issuer: origin,
    authorization_endpoint: `${origin}${mcpBasePath}/authorize`,
    token_endpoint: `${origin}${mcpBasePath}/token`,
    ...(env.MCP_ALLOW_DYNAMIC_REGISTRATION
      ? { registration_endpoint: `${origin}${mcpBasePath}/register` }
      : {}),
    scopes_supported: SUPPORTED_MCP_SCOPES,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    authorization_response_iss_parameter_supported: true,
    service_documentation: "https://hyperlocalise.dev/platform/mcp",
    client_id_metadata_document_supported: true,
  };
}

export function getMcpProtectedResourceMetadata(origin: string, apiBasePath = "/api") {
  return {
    resource: canonicalMcpResource(origin, apiBasePath),
    authorization_servers: [origin],
    scopes_supported: SUPPORTED_MCP_SCOPES,
    bearer_methods_supported: ["header"],
  };
}

async function isMcpKnowledgeMemoryFeatureEnabled(apiAuth: ApiAuthContext) {
  return resolveWorkspaceKnowledgeFlag({
    organizationId: apiAuth.organization.localOrganizationId,
  });
}

async function readTokenRequestBody(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    try {
      return await request.json();
    } catch {
      return {};
    }
  }

  try {
    const formData = await request.formData();
    return Object.fromEntries(formData.entries());
  } catch {
    return {};
  }
}

function tokenResponse(input: {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  scope: string;
}) {
  return {
    access_token: input.accessToken,
    refresh_token: input.refreshToken,
    token_type: "Bearer",
    expires_in: input.expiresIn,
    scope: input.scope,
  };
}

const mcpAuthEnabledMiddleware = createMiddleware(async (c, next) => {
  if (!env.MCP_AUTH_ENABLED) {
    return c.json({ error: "mcp_auth_disabled" }, 503);
  }

  await next();
});

const invalidIssueQuery = Symbol("invalid_issue_query");
const issueQueryShape = organizationIssuesQuerySchema.shape;

const mcpListIssuesInputSchema = z
  .object({
    view: issueQueryShape.view.catch(invalidIssueQuery as never).meta({ default: undefined }),
    status: issueQueryShape.status.catch(invalidIssueQuery as never).meta({ default: undefined }),
    issueType: issueQueryShape.issueType
      .catch(invalidIssueQuery as never)
      .meta({ default: undefined }),
    priority: issueQueryShape.priority
      .catch(invalidIssueQuery as never)
      .meta({ default: undefined }),
    locale: issueQueryShape.locale.catch(invalidIssueQuery as never).meta({ default: undefined }),
    assignee: issueQueryShape.assignee
      .catch(invalidIssueQuery as never)
      .meta({ default: undefined }),
    projectId: issueQueryShape.projectId
      .catch(invalidIssueQuery as never)
      .meta({ default: undefined }),
    search: issueQueryShape.search.catch(invalidIssueQuery as never).meta({ default: undefined }),
    sort: issueQueryShape.sort.catch(invalidIssueQuery as never).meta({ default: "status" }),
    sortDir: issueQueryShape.sortDir.catch(invalidIssueQuery as never).meta({ default: undefined }),
    limit: issueQueryShape.limit.catch(invalidIssueQuery as never).meta({ default: 50 }),
    offset: issueQueryShape.offset.catch(invalidIssueQuery as never).meta({ default: 0 }),
  })
  .check((context) => {
    if (Object.values(context.value).some((value) => (value as unknown) === invalidIssueQuery)) {
      context.issues.push({
        code: "custom",
        input: context.value,
        message: "invalid_issue_query",
        path: [],
      });
    }
  });

const mcpListFilesInputSchema = z.object({
  projectId: projectIdSchema.describe(
    "ID of the accessible Hyperlocalise project whose source files to list.",
  ),
  limit: z.number().int().min(1).max(50).default(20).describe("Maximum number of files to return."),
  offset: z
    .number()
    .int()
    .min(0)
    .default(0)
    .describe("Number of files to skip before returning results."),
  search: z
    .string()
    .trim()
    .max(256)
    .optional()
    .describe("Optional case-insensitive filter on source path or filename."),
});

const mcpListTranslationsInputSchema = z.object({
  projectId: projectIdSchema.describe(
    "ID of the accessible Hyperlocalise project whose translation keys to list.",
  ),
  sourcePath: z
    .string()
    .trim()
    .min(1)
    .max(2048)
    .optional()
    .describe(
      "Optional source file path. Use * for every file. When omitted, lists keys across the project.",
    ),
  targetLocale: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .optional()
    .describe("Optional target locale. When omitted, returns one row per project target locale."),
  search: z
    .string()
    .trim()
    .max(256)
    .optional()
    .describe("Optional case-insensitive match on key, source text, context, or target text."),
  queueFilter: z
    .enum(mcpListTranslationsQueueFilters)
    .optional()
    .describe(
      "CAT queue filter: all, untranslated, needs_review, approved (same as reviewed), has_issues, hidden, not_hidden, or other Content Editor filters.",
    ),
  queueSort: projectFileCatQueueSortSchema
    .optional()
    .describe(
      "CAT queue sort: file_order (default), file_order_desc, untranslated_first, key_asc, key_desc, source_length_asc, source_length_desc, source_text_asc, source_text_desc, target_text_asc, target_text_desc, target_length_asc, target_length_desc, inline_tags_desc, inline_tags_asc, updated_desc, updated_asc, created_desc, created_asc, or qa_issues_desc.",
    ),
  limit: z
    .number()
    .int()
    .min(1)
    .max(50)
    .default(20)
    .describe("Maximum number of translation rows to return."),
  offset: z
    .number()
    .int()
    .min(0)
    .default(0)
    .describe("Number of translation rows to skip before returning results."),
});

const mcpGetIssueInputSchema = z.object({
  projectId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .describe("ID of the accessible Hyperlocalise project containing the issue."),
  issueId: issueIdSchema.describe(
    "Canonical issue identifier such as HL-123, or a legacy issue UUID.",
  ),
});

const issueSheetFeedQueryShape = issueSheetFeedQuerySchema.shape;

const invalidCommentCursor = Symbol("invalid_comment_cursor");

const mcpListIssueCommentsInputSchema = z.object({
  projectId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .describe("ID of the accessible project containing the issue."),
  issueId: issueIdSchema.describe(
    "Canonical issue identifier such as HL-123, or a legacy issue UUID.",
  ),
  limit: issueSheetFeedQueryShape.limit.describe(
    "Maximum number of comment threads to return, from 1 to 100.",
  ),
  cursor: issueSheetFeedQueryShape.cursor
    .catch(invalidCommentCursor as never)
    .meta({ default: undefined })
    .describe("Opaque cursor returned by a previous list_issue_comments call."),
});

const issueSheetService = new IssueSheetService();
const issueSheetCommentService = new IssueSheetCommentService();
const createIssueShape = issueSheetCreateIssueBodySchema.shape;
const updateIssueShape = issueSheetUpdateIssueBodySchema.shape;
const invalidIssueUpdate = Symbol("invalid_issue_update");

const mcpUpdateIssueInputSchema = z
  .object({
    projectId: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .catch(invalidIssueUpdate as never)
      .describe("ID of the accessible Hyperlocalise project containing the issue."),
    issueId: issueIdSchema
      .catch(invalidIssueUpdate as never)
      .describe("Canonical issue identifier such as HL-123, or a legacy issue UUID."),
    title: updateIssueShape.title
      .catch(invalidIssueUpdate as never)
      .describe("Replacement issue title."),
    description: updateIssueShape.description
      .catch(invalidIssueUpdate as never)
      .describe("Replacement issue description."),
    issueType: updateIssueShape.issueType
      .catch(invalidIssueUpdate as never)
      .describe("Replacement issue classification."),
    status: updateIssueShape.status
      .catch(invalidIssueUpdate as never)
      .describe("Replacement issue status."),
    targetLocale: updateIssueShape.targetLocale
      .catch(invalidIssueUpdate as never)
      .describe("Replacement target locale, or null to clear it."),
    sourcePath: updateIssueShape.sourcePath
      .catch(invalidIssueUpdate as never)
      .describe("Replacement source path, or null to clear it."),
    segmentId: updateIssueShape.segmentId
      .catch(invalidIssueUpdate as never)
      .describe("Replacement segment identifier, or null to clear it."),
    translationKeyId: updateIssueShape.translationKeyId
      .catch(invalidIssueUpdate as never)
      .describe("Replacement translation key UUID, or null to clear it."),
    assigneeUserId: updateIssueShape.assigneeUserId
      .catch(invalidIssueUpdate as never)
      .describe("Replacement assignee UUID, or null to unassign."),
    priority: createIssueShape.priority
      .catch(invalidIssueUpdate as never)
      .describe("Replacement priority: P0, P1, or P2."),
  })
  .check((context) => {
    const { projectId: _projectId, issueId: _issueId, ...updates } = context.value;
    const hasInvalidValue = Object.values(context.value).some(
      (value) => (value as unknown) === invalidIssueUpdate,
    );
    const hasUpdate = Object.values(updates).some((value) => value !== undefined);

    if (hasInvalidValue || !hasUpdate) {
      context.issues.push({
        code: "custom",
        input: context.value,
        message: "invalid_issue_update",
        path: [],
      });
    }
  });

const mcpCreateIssueInputSchema = z.object({
  projectId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .describe("ID of the accessible Hyperlocalise project in which to create the issue."),
  title: createIssueShape.title.describe(
    "Short issue title describing the problem or requested work.",
  ),
  description: createIssueShape.description.describe("Optional detailed issue description."),
  issueType: createIssueShape.issueType.describe(
    "Optional issue classification. Defaults to general_question.",
  ),
  status: createIssueShape.status.describe("Optional initial issue status. Defaults to open."),
  targetLocale: createIssueShape.targetLocale.describe(
    "Optional target locale associated with the issue.",
  ),
  sourcePath: createIssueShape.sourcePath.describe(
    "Optional source file or content path associated with the issue.",
  ),
  segmentId: createIssueShape.segmentId.describe(
    "Optional source segment identifier associated with the issue.",
  ),
  translationKeyId: createIssueShape.translationKeyId.describe(
    "Optional UUID of a translation key in the target project.",
  ),
  assigneeUserId: createIssueShape.assigneeUserId.describe(
    "Optional UUID of an assignable project member.",
  ),
  priority: createIssueShape.priority.describe("Optional issue priority: P0, P1, or P2."),
  idempotencyKey: z
    .string()
    .trim()
    .min(1)
    .max(512)
    .optional()
    .describe(
      "Caller-generated retry key. Reusing it with an equivalent payload returns the existing issue.",
    ),
});

const createCommentShape = issueSheetCommentCreateBodySchema.shape;

const mcpCreateIssueCommentInputSchema = z.object({
  projectId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .describe("ID of the accessible project containing the issue."),

  issueId: issueIdSchema.describe(
    "Canonical issue identifier such as HL-123, or a legacy issue UUID.",
  ),

  body: createCommentShape.body.describe(
    "Markdown content for the comment, from 1 to 32,000 characters.",
  ),

  parentId: createCommentShape.parentId.describe(
    "UUID of the parent comment when creating a reply.",
  ),

  mentionedUserIds: createCommentShape.mentionedUserIds.describe(
    "UUIDs of organization users mentioned in the comment.",
  ),

  mentionedIssueIds: createCommentShape.mentionedIssueIds.describe(
    "UUIDs of accessible issues mentioned in the comment.",
  ),
});

const mcpListJobsInputSchema = z.object({
  projectId: projectIdSchema
    .optional()
    .describe("Optional ID of an accessible Hyperlocalise project to list jobs for."),
  sourcePath: z
    .string()
    .trim()
    .min(1)
    .max(2048)
    .optional()
    .describe(
      "Optional source file path. When set, returns the latest file translation jobs for that path, matching GET /v1/jobs/latest.",
    ),
  status: z
    .enum(schema.jobStatusEnum.enumValues)
    .optional()
    .describe("Optional job status filter such as queued, running, succeeded, or failed."),
  limit: z.number().int().min(1).max(50).default(20).describe("Maximum number of jobs to return."),
  offset: z
    .number()
    .int()
    .min(0)
    .default(0)
    .describe("Number of jobs to skip before returning results."),
});

const MCP_GLOSSARY_DESCRIPTION_MAX_LENGTH = 500;

const mcpQueryGlossaryInputSchema = z.object({
  sourceText: z.string().describe("Source string to look up in accessible glossaries."),
  sourceLocale: z.string().min(1).max(50).describe("BCP-47 source locale tag."),
  targetLocale: z.string().min(1).max(50).describe("BCP-47 target locale tag."),
  projectId: projectIdSchema
    .optional()
    .describe("Optional project ID. When set, search only glossaries linked to that project."),
  glossaryId: glossaryIdParamsSchema.shape.glossaryId
    .optional()
    .describe("Optional glossary ID. Inaccessible glossaries return glossary_not_found."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(20)
    .default(10)
    .describe("Maximum number of ranked hits to return."),
});

const catTranslationShape = projectFileCatTranslationBodySchema.shape;

const mcpUpdateTranslationInputSchema = z.object({
  projectId: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .describe("ID of the accessible Hyperlocalise project."),

  translationKeyId: z.uuid().describe("UUID returned as id by list_translations."),

  targetLocale: catTranslationShape.targetLocale.describe(
    "Target locale whose translation should be updated.",
  ),

  targetText: catTranslationShape.text.describe("New translated text to save."),

  approve: catTranslationShape.approve.describe(
    "Approve the translation after saving it. Defaults to false.",
  ),
});

const mcpGetTranslationInputSchema = z.object({
  projectId: projectIdSchema.describe("ID of the accessible Hyperlocalise project."),

  translationKeyId: z.uuid().describe("UUID returned as id by list_translations."),

  targetLocale: z.string().min(1).max(50).describe("BCP-47 target locale tag."),
});

const sourceUploadShape = uploadBodySchema.shape;

const mcpUploadSourcesInputSchema = z.object({
  projectId: sourceUploadShape.projectId.describe("ID of the accessible Hyperlocalise project."),

  sourcePath: sourceUploadShape.sourcePath.describe("Repository-relative path of the source file."),

  content: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Source file bytes represented as UTF-8 text. Provide exactly one of content or contentBase64.",
    ),

  contentBase64: z
    .string()
    .min(1)
    .optional()
    .describe(
      "Source file bytes encoded as base64. Provide exactly one of content or contentBase64.",
    ),

  sourceLocale: sourceUploadShape.sourceLocale.describe("Optional source locale."),

  format: sourceUploadShape.format.describe("Optional explicit source file format."),

  branch: sourceUploadShape.branch.describe("Optional repository branch."),

  sourceHash: sourceUploadShape.sourceHash.describe("Optional caller-provided source hash."),

  commitSha: sourceUploadShape.commitSha.describe("Optional repository commit SHA."),

  workflowRunId: sourceUploadShape.workflowRunId.describe("Optional workflow run identifier."),
});

function decodeMcpBase64(value: string): Uint8Array | null {
  const normalized = value.trim();

  if (
    normalized.length === 0 ||
    normalized.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(normalized)
  ) {
    return null;
  }

  const decoded = Buffer.from(normalized, "base64");

  if (decoded.toString("base64") !== normalized) {
    return null;
  }

  return new Uint8Array(decoded);
}

const MAX_MCP_TRANSLATION_MEMORY_SEGMENT_LENGTH = 4_000;

function truncateMcpTranslationMemorySegment(value: string) {
  const codePoints = Array.from(value);

  if (codePoints.length <= MAX_MCP_TRANSLATION_MEMORY_SEGMENT_LENGTH) {
    return value;
  }

  return `${codePoints.slice(0, MAX_MCP_TRANSLATION_MEMORY_SEGMENT_LENGTH - 1).join("")}…`;
}

function compactMcpTranslationMemoryMatch(match: {
  memoryId: string;
  sourceText: string;
  targetText: string;
  targetLocale: string;
  rank?: number;
}) {
  return {
    memoryId: match.memoryId,
    sourceText: truncateMcpTranslationMemorySegment(match.sourceText),
    targetText: truncateMcpTranslationMemorySegment(match.targetText),
    locale: match.targetLocale,
    ...(match.rank === undefined
      ? {}
      : {
          similarity: match.rank,
        }),
  };
}

function isQueryableTranslationMemoryId(value: string) {
  return z.uuid().safeParse(value).success;
}

function mcpToolContext(apiAuth: ApiAuthContext): ToolContext {
  return {
    conversationId: "mcp",
    organizationId: apiAuth.organization.localOrganizationId,
    localUserId: apiAuth.user.localUserId,
    membershipRole: apiAuth.membership.role,
    projectId: null,
    includeProjectGrants: true,
    db,
  };
}

/** For a project the person can open: whether this language of it is closed to them. */
async function cannotReadProjectLocale(ctx: ToolContext, projectId: string, locale: string) {
  return !(await toolCanAccessProject({ ...ctx, projectGrantLocale: locale }, projectId));
}

function mcpIdempotentJobId(organizationId: string, projectId: string, idempotencyKey: string) {
  const digest = createHash("sha256")
    .update(organizationId)
    .update("\0")
    .update(projectId)
    .update("\0")
    .update(idempotencyKey)
    .digest("hex");

  return `job_${digest}`;
}

function truncateMcpGlossaryDescription(description: string) {
  if (description.length <= MCP_GLOSSARY_DESCRIPTION_MAX_LENGTH) {
    return description;
  }

  return description.slice(0, MCP_GLOSSARY_DESCRIPTION_MAX_LENGTH);
}

function compactMcpGlossaryHit(hit: QueryGlossaryHit) {
  return {
    glossaryId: hit.glossaryId,
    conceptId: hit.conceptId,
    sourceTerm: hit.sourceTerm,
    targetTerm: hit.targetTerm,
    forbidden: hit.forbidden,
    status: hit.status,
    partOfSpeech: hit.partOfSpeech,
    caseSensitive: hit.caseSensitive,
    description: truncateMcpGlossaryDescription(hit.description),
  };
}

const mcpGetJobInputSchema = z.object({
  jobId: jobIdParamsSchema.shape.jobId.describe(
    "ID of the translation or workflow job to inspect, typically returned by run_workflow.",
  ),
});

type McpCreateIssueInput = z.infer<typeof mcpCreateIssueInputSchema>;

const MCP_CREATE_ISSUE_FINGERPRINT_KEY = "mcpCreateIssueFingerprint";

function mcpCreateIssueFingerprint(
  input: Omit<McpCreateIssueInput, "projectId" | "idempotencyKey">,
) {
  const canonicalPayload = {
    title: input.title,
    description: input.description ?? "",
    issueType: input.issueType ?? "general_question",
    status: input.status ?? "open",
    targetLocale: input.targetLocale ?? null,
    sourcePath: input.sourcePath ?? null,
    segmentId: input.segmentId ?? null,
    translationKeyId: input.translationKeyId ?? null,
    assigneeUserId: input.assigneeUserId ?? null,
    priority: input.priority ?? null,
  };

  return createHash("sha256").update(JSON.stringify(canonicalPayload)).digest("hex");
}

const QUERIES_BOARD_UNAVAILABLE_MESSAGE = "Queries is not included in your current plan.";

async function requireMcpQueriesBoard(apiAuth: ApiAuthContext) {
  const enabled = await isAutumnBooleanFeatureEnabled({
    organizationId: apiAuth.organization.localOrganizationId,
    featureId: autumnFeatureIds.queriesBoard,
  });
  if (!enabled) {
    return mcpToolError("feature_unavailable", QUERIES_BOARD_UNAVAILABLE_MESSAGE);
  }
  return null;
}

function detailedMcpIssue(issue: IssueSheetIssue) {
  const { key, sourceText, ...issueDetails } = issue;

  return {
    ...issueDetails,
    linkedTranslationKey: issue.translationKeyId
      ? {
          id: issue.translationKeyId,
          key,
          sourceText,
        }
      : null,
  };
}

function compactMcpFile(input: {
  file: ProjectFileRecord;
  stored: { contentType: string; updatedAt: Date } | undefined;
  sourceLocale: string | null;
}) {
  return {
    id: input.file.storedFileId ?? input.file.provider?.externalResourceId ?? input.file.sourcePath,
    sourcePath: input.file.sourcePath,
    filename: input.file.filename,
    contentType: input.stored?.contentType ?? null,
    byteSize: input.file.byteSize,
    updatedAt: input.stored?.updatedAt.toISOString() ?? input.file.uploadedAt,
    sourceLocale: input.file.provider?.sourceLocale ?? input.sourceLocale,
  };
}

function compactMcpIssue(issue: OrganizationIssueListItem) {
  return {
    id: issue.id,
    identifier: issue.identifier,
    projectId: issue.projectId,
    projectName: issue.projectName,
    title: issue.title,
    description: issue.description.slice(0, 500),
    issueType: issue.issueType,
    status: issue.status,
    priority: issue.priority,
    targetLocale: issue.targetLocale,
    assignee: issue.assignee,
    assigneeUserId: issue.assigneeUserId,
    sourcePath: issue.sourcePath,
    segmentId: issue.segmentId,
    linkKind: issue.linkKind,
    linkLabel: issue.linkLabel,
    linkUrl: issue.linkUrl,
    templateKey: issue.templateKey,
    key: issue.key,
    sourceText: issue.sourceText,
    createdAt: issue.createdAt,
    updatedAt: issue.updatedAt,
    resolvedAt: issue.resolvedAt,
  };
}

function mcpIssueComment(comment: IssueSheetComment) {
  return {
    id: comment.id,
    body: comment.body,
    author: comment.author,
    parentId: comment.parentId,
    mentionedUserIds: comment.mentionedUserIds,
    mentionedIssueIds: comment.mentionedIssueIds,
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
  };
}

async function createMcpServerForRequest(
  auth: McpAuthVariables["mcpAuth"],
  options: { deferAfterResponse?: (task: () => Promise<unknown>) => void } = {},
) {
  const apiAuth = apiAuthContextFromMcpAuth(auth);
  const server = new McpServer({
    name: "hyperlocalise",
    version: "0.1.0",
  });

  server.registerTool(
    "list_projects",
    {
      title: "List projects",
      annotations: MCP_READ_ONLY_TOOL,
      description: "List Hyperlocalise projects for the authenticated organization.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(50).default(20),
      }),
    },
    async ({ limit }) => {
      const projects = await db
        .select({
          id: schema.projects.id,
          name: schema.projects.name,
          description: schema.projects.description,
          translationContext: schema.projects.translationContext,
          createdAt: schema.projects.createdAt,
          updatedAt: schema.projects.updatedAt,
        })
        .from(schema.projects)
        .where(await buildAccessibleProjectsWhere(apiAuth, { includeGrants: true }))
        .orderBy(desc(schema.projects.createdAt))
        .limit(limit);

      return {
        content: [{ type: "text", text: JSON.stringify({ projects }, null, 2) }],
      };
    },
  );

  server.registerTool(
    "get_project",
    {
      title: "Get project",
      annotations: MCP_READ_ONLY_TOOL,
      description: "Get Hyperlocalise project details by ID.",
      inputSchema: z.object({
        projectId: projectIdSchema.describe("ID of the accessible Hyperlocalise project."),
      }),
    },
    async ({ projectId }) => {
      const [project] = await db
        .select({
          id: schema.projects.id,
          name: schema.projects.name,
          description: schema.projects.description,
          translationContext: schema.projects.translationContext,
          createdAt: schema.projects.createdAt,
          updatedAt: schema.projects.updatedAt,
        })
        .from(schema.projects)
        .where(await ownedProjectWhere(apiAuth, projectId, { includeGrants: true }))
        .limit(1);

      return {
        content: [{ type: "text", text: JSON.stringify({ project: project ?? null }, null, 2) }],
      };
    },
  );

  server.registerTool(
    "list_files",
    {
      title: "List source files",
      annotations: MCP_READ_ONLY_TOOL,
      description:
        "List source files in an accessible Hyperlocalise project. Returns metadata only. Use sourcePath values for upload, download, or run_workflow.",
      inputSchema: mcpListFilesInputSchema,
    },
    async ({ projectId, limit, offset, search }) => {
      const [project] = await db
        .select({
          id: schema.projects.id,
          sourceLocale: schema.projects.sourceLocale,
        })
        .from(schema.projects)
        .where(await ownedProjectWhere(apiAuth, projectId, { includeGrants: true }))
        .limit(1);

      if (!project) {
        return mcpToolError("project_not_found", "Project not found or inaccessible");
      }

      const listed = await listProjectFilesForProject({
        organizationId: apiAuth.organization.localOrganizationId,
        projectId: project.id,
        providerFilters: search ? { search } : undefined,
      });
      const filtered = filterProjectFiles(listed, { search });
      const page = filtered.slice(offset, offset + limit);
      const nextOffset = offset + page.length;
      const hasMore = nextOffset < filtered.length;

      const storedFileIds = page.flatMap((file) => (file.storedFileId ? [file.storedFileId] : []));
      const storedRows =
        storedFileIds.length > 0
          ? await db
              .select({
                id: schema.storedFiles.id,
                contentType: schema.storedFiles.contentType,
                updatedAt: schema.storedFiles.updatedAt,
              })
              .from(schema.storedFiles)
              .where(
                and(
                  eq(schema.storedFiles.organizationId, apiAuth.organization.localOrganizationId),
                  inArray(schema.storedFiles.id, storedFileIds),
                ),
              )
          : [];
      const storedById = new Map(storedRows.map((row) => [row.id, row]));

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              total: filtered.length,
              pagination: {
                limit,
                offset,
                hasMore,
                nextOffset: hasMore ? nextOffset : null,
              },
              files: page.map((file) =>
                compactMcpFile({
                  file,
                  stored: file.storedFileId ? storedById.get(file.storedFileId) : undefined,
                  sourceLocale: project.sourceLocale,
                }),
              ),
            }),
          },
        ],
      };
    },
  );

  server.registerTool(
    "list_translations",
    {
      title: "List translations",
      annotations: MCP_READ_ONLY_TOOL,
      description:
        "List translation keys in an accessible Hyperlocalise project. Returns compact CAT queue rows (id, key, sourcePath, sourceText, targetLocale, targetText, status, maxLength, isHidden) with total and pagination. Filters match the Content Editor queue. Read-only roles may list. Results use the native key overlay; live TMS provider listing is out of scope.",
      inputSchema: mcpListTranslationsInputSchema,
    },
    async ({
      projectId,
      sourcePath,
      targetLocale,
      search,
      queueFilter,
      queueSort,
      limit,
      offset,
    }) => {
      const [project] = await db
        .select({
          id: schema.projects.id,
          targetLocales: schema.projects.targetLocales,
        })
        .from(schema.projects)
        .where(await ownedProjectWhere(apiAuth, projectId, { includeGrants: true }))
        .limit(1);

      if (!project) {
        return mcpToolError("project_not_found", "Project not found or inaccessible");
      }

      // Leave out the languages the caller cannot read (project access grants and the owning
      // team's languages).
      const access = await resolveCallerProjectAccessLevel(apiAuth, project.id);
      const readableLocales = project.targetLocales.filter((locale) =>
        accessAllowsLocale(access, "read", locale),
      );
      if (targetLocale && !accessAllowsLocale(access, "read", targetLocale)) {
        return mcpLocaleReadForbidden();
      }
      if (!targetLocale && access.kind !== "full" && readableLocales.length === 0) {
        return mcpLocaleReadForbidden();
      }

      const result = await loadMcpListTranslations({
        organizationId: apiAuth.organization.localOrganizationId,
        projectId: project.id,
        projectTargetLocales: readableLocales,
        sourcePath,
        targetLocale,
        search,
        queueFilter,
        queueSort,
        limit,
        offset,
      });

      return {
        content: [{ type: "text", text: JSON.stringify(result) }],
      };
    },
  );

  server.registerTool(
    "get_project_status",
    {
      title: "Get project status",
      annotations: MCP_READ_ONLY_TOOL,
      description:
        "Get locale coverage counts for an accessible Hyperlocalise project. Returns CAT queue totals per target locale without source or target text. Counts use the native key overlay (the same filters as the Content Editor). Live TMS provider statistics are out of scope.",
      inputSchema: z.object({
        projectId: projectIdSchema.describe("ID of the accessible Hyperlocalise project."),
        sourcePath: z
          .string()
          .trim()
          .min(1)
          .max(2048)
          .optional()
          .describe("Optional source file path. When set, also returns counts for that file only."),
      }),
    },
    async ({ projectId, sourcePath }) => {
      const [project] = await db
        .select({
          id: schema.projects.id,
          sourceLocale: schema.projects.sourceLocale,
          targetLocales: schema.projects.targetLocales,
        })
        .from(schema.projects)
        .where(await ownedProjectWhere(apiAuth, projectId, { includeGrants: true }))
        .limit(1);

      if (!project) {
        return mcpToolError("project_not_found", "Project not found or inaccessible");
      }

      // Count only the languages the caller may read, as list_translations does.
      const access = await resolveCallerProjectAccessLevel(apiAuth, project.id);
      const readableLocales = project.targetLocales.filter((locale) =>
        accessAllowsLocale(access, "read", locale),
      );

      const status = await loadMcpProjectStatus({
        organizationId: apiAuth.organization.localOrganizationId,
        projectId: project.id,
        sourceLocale: project.sourceLocale,
        targetLocales: readableLocales,
        sourcePath,
      });

      return {
        content: [{ type: "text", text: JSON.stringify(status, null, 2) }],
      };
    },
  );

  server.registerTool(
    "list_issues",
    {
      title: "List issues",
      annotations: MCP_READ_ONLY_TOOL,
      description:
        "List issues visible to the authenticated organization with filtering, sorting, and pagination.",
      inputSchema: mcpListIssuesInputSchema,
    },
    async (query: OrganizationIssuesQuery) => {
      const unavailable = await requireMcpQueriesBoard(apiAuth);
      if (unavailable) {
        return unavailable;
      }

      const result = await organizationIssueService.list(apiAuth, query);
      const nextOffset = query.offset + result.issues.length;
      const hasMore = nextOffset < result.total;

      const output = {
        total: result.total,
        summary: result.summary,
        pagination: {
          limit: query.limit,
          offset: query.offset,
          hasMore,
          nextOffset: hasMore ? nextOffset : null,
        },
        issues: result.issues.map(compactMcpIssue),
      };

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(output),
          },
        ],
      };
    },
  );

  server.registerTool(
    "list_issue_comments",
    {
      title: "List issue comments",
      annotations: MCP_READ_ONLY_TOOL,
      description:
        "List comment threads for one accessible Hyperlocalise issue with cursor pagination. Root comments are ordered chronologically, with each root followed by its replies in chronological order.",
      inputSchema: mcpListIssueCommentsInputSchema,
    },
    async ({ projectId, issueId, limit, cursor }) => {
      const unavailable = await requireMcpQueriesBoard(apiAuth);
      if (unavailable) {
        return unavailable;
      }

      if ((cursor as unknown) === invalidCommentCursor) {
        return mcpToolError("invalid_comment_cursor", "Invalid comment cursor");
      }

      const [project] = await db
        .select({ id: schema.projects.id })
        .from(schema.projects)
        .where(await ownedProjectWhere(apiAuth, projectId, { includeGrants: true }))
        .limit(1);

      if (!project) {
        return mcpToolError("issue_not_found", "Issue not found");
      }

      try {
        const feed = await issueSheetService.listFeed({
          organizationId: apiAuth.organization.localOrganizationId,
          projectId: project.id,
          issueId,
          actorUserId: apiAuth.user.localUserId,
          role: apiAuth.membership.role,
          limit,
          cursor,
          mode: "comments",
        });

        const comments = feed.items.flatMap((item) => {
          if (item.kind !== "comment_thread") {
            return [];
          }

          return [mcpIssueComment(item.root), ...item.replies.map(mcpIssueComment)];
        });

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                comments,
                nextCursor: feed.nextCursor,
              }),
            },
          ],
        };
      } catch (error) {
        if (error instanceof Error && error.message === "issue_sheet_issue_not_found") {
          return mcpToolError("issue_not_found", "Issue not found");
        }

        if (error instanceof Error && error.message === "invalid_issue_sheet_feed_cursor") {
          return mcpToolError("invalid_comment_cursor", "Invalid comment cursor");
        }

        throw error;
      }
    },
  );

  server.registerTool(
    "create_issue_comment",
    {
      title: "Comment on issue",
      annotations: MCP_CREATE_TOOL,
      description: "Create a Markdown comment or reply on an accessible Hyperlocalise issue.",
      inputSchema: mcpCreateIssueCommentInputSchema,
    },
    async ({ projectId, issueId, ...commentBody }) => {
      const unavailable = await requireMcpQueriesBoard(apiAuth);
      if (unavailable) {
        return unavailable;
      }

      const [project] = await db
        .select({ id: schema.projects.id })
        .from(schema.projects)
        .where(await ownedProjectWhere(apiAuth, projectId, { includeGrants: true }))
        .limit(1);

      if (!project) {
        return mcpToolError("issue_not_found", "Issue not found");
      }

      const result = await issueSheetCommentService.create({
        organizationId: apiAuth.organization.localOrganizationId,
        projectId: project.id,
        issueId,
        actorUserId: apiAuth.user.localUserId,
        role: apiAuth.membership.role,
        auth: apiAuth,
        body: commentBody,
      });

      if (!result.ok) {
        switch (result.error.code) {
          case "issue_not_found":
            return mcpToolError("issue_not_found", "Issue not found");

          case "parent_not_found":
            return mcpToolError("parent_not_found", "Parent comment not found");

          case "invalid_mentioned_users":
            return mcpToolError(
              "invalid_mentioned_users",
              "One or more mentioned users are invalid",
            );

          case "invalid_mentioned_issues":
            return mcpToolError(
              "invalid_mentioned_issues",
              "One or more mentioned issues are invalid",
            );

          case "forbidden":
          case "comment_not_found":
            return mcpToolError("comment_not_allowed", "Comment creation is not allowed");
        }

        return mcpToolError("comment_not_allowed", "Comment creation is not allowed");
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(mcpIssueComment(result.value)),
          },
        ],
      };
    },
  );

  server.registerTool(
    "get_issue",
    {
      title: "Get issue",
      annotations: MCP_READ_ONLY_TOOL,
      description: "Get the complete details of one accessible Hyperlocalise issue.",
      inputSchema: mcpGetIssueInputSchema,
    },
    async ({ projectId, issueId }) => {
      const unavailable = await requireMcpQueriesBoard(apiAuth);
      if (unavailable) {
        return unavailable;
      }

      const [project] = await db
        .select({ id: schema.projects.id })
        .from(schema.projects)
        .where(await ownedProjectWhere(apiAuth, projectId, { includeGrants: true }))
        .limit(1);

      if (!project) {
        return mcpToolError("issue_not_found", "Issue not found");
      }

      const issue = await issueSheetService.getIssue({
        organizationId: apiAuth.organization.localOrganizationId,
        projectId: project.id,
        issueId,
        actorUserId: apiAuth.user.localUserId,
      });

      if (!issue) {
        return mcpToolError("issue_not_found", "Issue not found");
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              issue: detailedMcpIssue(issue),
            }),
          },
        ],
      };
    },
  );

  server.registerTool(
    "update_issue",
    {
      title: "Update issue",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
      description: "Update mutable fields on one accessible Hyperlocalise issue.",
      inputSchema: mcpUpdateIssueInputSchema,
    },
    async ({ projectId, issueId, priority, ...updates }) => {
      const unavailable = await requireMcpQueriesBoard(apiAuth);
      if (unavailable) {
        return unavailable;
      }

      if (!isWriteBackTranslationAllowed(apiAuth.membership.role)) {
        return mcpToolError("forbidden", "Insufficient permissions to update issues");
      }

      const [project] = await db
        .select({ id: schema.projects.id })
        .from(schema.projects)
        .where(await ownedProjectWhere(apiAuth, projectId, { includeGrants: true }))
        .limit(1);

      if (!project) {
        return mcpToolError("issue_not_found", "Issue not found");
      }

      const access = await resolveCallerProjectAccessLevel(apiAuth, project.id);

      try {
        const result = await issueSheetService.updateIssue({
          organizationId: apiAuth.organization.localOrganizationId,
          projectId: project.id,
          issueId,
          actorUserId: apiAuth.user.localUserId,
          body: updates,
          priority,
          returnOutcome: true,
          allowsLocale: (locale) => accessAllowsIssueEdit(access, locale),
        });

        if (!result) {
          return mcpToolError("issue_not_found", "Issue not found");
        }

        if (!("outcome" in result)) {
          throw new Error("expected issue update outcome");
        }

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                outcome: result.outcome,
                issue: detailedMcpIssue(result.issue),
              }),
            },
          ],
        };
      } catch (error) {
        if (error instanceof Error) {
          if (error.message === "issue_locale_forbidden") {
            return mcpToolError("locale_forbidden", "You cannot change issues in this language");
          }

          if (error.message === "assignee_not_assignable") {
            return mcpToolError(
              "assignee_not_assignable",
              "Assignee is not assignable to this project",
            );
          }

          if (error.message === "translation_key_not_found") {
            return mcpToolError(
              "translation_key_not_found",
              "Translation key was not found in this project",
            );
          }

          if (error.message === "invalid_issue_transition") {
            return mcpToolError(
              "invalid_issue_transition",
              "The requested issue status transition is invalid",
            );
          }

          if (
            error.message === "invalid_issue_sheet_select_value" ||
            error.message === "issue_sheet_column_not_found"
          ) {
            return mcpToolError("invalid_issue_update", "The requested issue update is invalid");
          }
        }

        throw error;
      }
    },
  );

  server.registerTool(
    "create_issue",
    {
      title: "Create issue",
      annotations: MCP_CREATE_TOOL,
      description: "Create one issue in an accessible Hyperlocalise project.",
      inputSchema: mcpCreateIssueInputSchema,
    },
    async ({ projectId, idempotencyKey, ...body }) => {
      const unavailable = await requireMcpQueriesBoard(apiAuth);
      if (unavailable) {
        return unavailable;
      }

      if (!isWriteBackTranslationAllowed(apiAuth.membership.role)) {
        return mcpToolError("forbidden", "Insufficient permissions to create issues");
      }

      const [project] = await db
        .select({ id: schema.projects.id })
        .from(schema.projects)
        .where(await ownedProjectWhere(apiAuth, projectId, { includeGrants: true }))
        .limit(1);

      if (!project) {
        return mcpToolError("project_not_found", "Project not found or inaccessible");
      }

      const access = await resolveCallerProjectAccessLevel(apiAuth, project.id);
      if (!accessAllowsIssueEdit(access, body.targetLocale)) {
        return mcpToolError("locale_forbidden", "You cannot create issues in this language");
      }

      let issue: Awaited<ReturnType<IssueSheetService["createIssue"]>> | null = null;
      let createdIssue = false;
      const externalRef = idempotencyKey ? `mcp:${idempotencyKey}` : undefined;
      const fingerprint = idempotencyKey ? mcpCreateIssueFingerprint(body) : undefined;

      if (externalRef && fingerprint) {
        const [existing] = await db
          .select({
            id: schema.issueSheetIssues.id,
            metadata: schema.issueSheetIssues.metadata,
          })
          .from(schema.issueSheetIssues)
          .where(
            and(
              eq(schema.issueSheetIssues.organizationId, apiAuth.organization.localOrganizationId),
              eq(schema.issueSheetIssues.projectId, projectId),
              eq(schema.issueSheetIssues.externalRef, externalRef),
            ),
          )
          .limit(1);

        if (existing) {
          if (existing.metadata[MCP_CREATE_ISSUE_FINGERPRINT_KEY] !== fingerprint) {
            return mcpToolError(
              "issue_already_exists",
              "The idempotency key is already associated with a different issue payload",
            );
          }

          issue = await issueSheetService.getIssue({
            organizationId: apiAuth.organization.localOrganizationId,
            projectId,
            issueId: existing.id,
            actorUserId: apiAuth.user.localUserId,
          });
        }
      }

      if (!issue) {
        try {
          issue = await issueSheetService.createIssue({
            organizationId: apiAuth.organization.localOrganizationId,
            projectId,
            actorUserId: apiAuth.user.localUserId,
            deduplicateLinkedIssues: false,
            ...(fingerprint
              ? { metadata: { [MCP_CREATE_ISSUE_FINGERPRINT_KEY]: fingerprint } }
              : {}),
            body: {
              ...body,
              linkKind: "manual",
              linkLabel: "MCP",
              ...(externalRef ? { externalRef } : {}),
            },
          });
          createdIssue = true;
        } catch (error) {
          if (error instanceof Error) {
            if (error.message === "assignee_not_assignable") {
              return mcpToolError(
                "assignee_not_assignable",
                "Assignee is not assignable to this project",
              );
            }

            if (error.message === "translation_key_not_found") {
              return mcpToolError(
                "translation_key_not_found",
                "Translation key was not found in this project",
              );
            }

            if (error.message.includes("duplicate")) {
              return mcpToolError(
                "issue_already_exists",
                "An issue already exists for this reference",
              );
            }
          }

          throw error;
        }
      }

      if (!issue) {
        throw new Error("issue_sheet_issue_load_failed");
      }

      if (createdIssue) {
        await enqueueQueryCreatedActivity({
          ...mcpActivityActor(apiAuth.user.localUserId),
          identifier: issue.identifier,
          organizationId: apiAuth.organization.localOrganizationId,
          projectId,
          queryId: issue.id,
          source: "mcp",
        });
      }

      if (fingerprint) {
        const [persisted] = await db
          .select({ metadata: schema.issueSheetIssues.metadata })
          .from(schema.issueSheetIssues)
          .where(eq(schema.issueSheetIssues.id, issue.id))
          .limit(1);

        if (persisted && persisted.metadata[MCP_CREATE_ISSUE_FINGERPRINT_KEY] !== fingerprint) {
          return mcpToolError(
            "issue_already_exists",
            "The idempotency key is already associated with a different issue payload",
          );
        }
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              id: issue.id,
              projectId,
              identifier: issue.identifier,
              title: issue.title,
              description: issue.description,
              issueType: issue.issueType,
              status: issue.status,
              priority: typeof issue.values.priority === "string" ? issue.values.priority : null,
              targetLocale: issue.targetLocale,
              sourcePath: issue.sourcePath,
              segmentId: issue.segmentId,
              translationKeyId: issue.translationKeyId,
              assignee: issue.assignee,
              assigneeUserId: issue.assigneeUserId,
              createdAt: issue.createdAt,
              updatedAt: issue.updatedAt,
            }),
          },
        ],
      };
    },
  );

  server.registerTool(
    "list_glossaries",
    {
      title: "List glossaries",
      annotations: MCP_READ_ONLY_TOOL,
      description: "List glossaries for the authenticated organization.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(50).default(20),
      }),
    },
    async ({ limit }) => {
      const glossaries = await db
        .select({
          id: schema.glossaries.id,
          name: schema.glossaries.name,
          description: schema.glossaries.description,
          sourceLocale: schema.glossaries.sourceLocale,
          targetLocale: schema.glossaries.targetLocale,
          status: schema.glossaries.status,
        })
        .from(schema.glossaries)
        .where(await buildProjectLinkedGlossaryWhere(apiAuth, { includeGrants: true }))
        .orderBy(desc(schema.glossaries.createdAt))
        .limit(limit);

      return {
        content: [{ type: "text", text: JSON.stringify({ glossaries }, null, 2) }],
      };
    },
  );

  server.registerTool(
    "list_jobs",
    {
      title: "List translation jobs",
      annotations: MCP_READ_ONLY_TOOL,
      description:
        "List recent translation jobs visible to the caller. Use this to find a job id, then call get_job. Defaults to translation jobs. Optional sourcePath uses the latest-job-for-path lookup.",
      inputSchema: mcpListJobsInputSchema,
    },
    async ({ projectId, sourcePath, status, limit, offset }) => {
      const result = await listAccessiblePublicJobs(apiAuth, {
        projectId,
        sourcePath,
        status,
        limit,
        offset,
      });

      if (isErr(result)) {
        return mcpToolError("project_not_found", "Project not found or inaccessible");
      }

      const nextOffset = offset + result.value.jobs.length;
      const hasMore = nextOffset < result.value.total;

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              total: result.value.total,
              pagination: {
                limit,
                offset,
                hasMore,
                nextOffset: hasMore ? nextOffset : null,
              },
              jobs: result.value.jobs,
            }),
          },
        ],
      };
    },
  );

  server.registerTool(
    "get_job",
    {
      title: "Get translation job",
      annotations: MCP_READ_ONLY_TOOL,
      description:
        "Get status and results for one accessible Hyperlocalise job. Poll after run_workflow until the job reaches a terminal status.",
      inputSchema: mcpGetJobInputSchema,
    },
    async ({ jobId }) => {
      const job = await findAccessiblePublicJob(apiAuth, jobId);

      if (!job) {
        return mcpToolError("job_not_found", "Job not found");
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              job: toMcpJobEnvelope(job),
            }),
          },
        ],
      };
    },
  );

  server.registerTool(
    "get_glossary_entries",
    {
      title: "Get glossary entries",
      annotations: MCP_READ_ONLY_TOOL,
      description: "Get glossary entries for a glossary in the authenticated organization.",
      inputSchema: z.object({
        glossaryId: z.string().uuid(),
        limit: z.number().int().min(1).max(100).default(50),
      }),
    },
    async ({ glossaryId, limit }) => {
      const glossary = await canAccessGlossary(apiAuth, glossaryId, { includeGrants: true });

      if (!glossary) {
        return {
          content: [{ type: "text", text: JSON.stringify({ entries: [] }, null, 2) }],
        };
      }

      const rows = await db
        .select({
          id: schema.glossaryTerms.id,
          conceptId: schema.glossaryTerms.conceptId,
          locale: schema.glossaryTerms.locale,
          term: schema.glossaryTerms.term,
          description: schema.glossaryTerms.description,
          partOfSpeech: schema.glossaryTerms.partOfSpeech,
          status: schema.glossaryTerms.status,
          forbidden: schema.glossaryTerms.forbidden,
        })
        .from(schema.glossaryTerms)
        .innerJoin(schema.glossaries, eq(schema.glossaries.id, schema.glossaryTerms.glossaryId))
        .where(
          and(
            eq(schema.glossaryTerms.glossaryId, glossaryId),
            isNotNull(schema.glossaryTerms.conceptId),
            isNotNull(schema.glossaryTerms.term),
            // A proposal is not part of the glossary until it is approved.
            or(
              eq(schema.glossaryTerms.reviewStatus, "approved"),
              isNull(schema.glossaryTerms.proposalSource),
            ),
            isNull(schema.glossaryTerms.archivedAt),
            or(
              eq(schema.glossaryTerms.locale, schema.glossaries.sourceLocale),
              glossaryReadsLocaleWhere(apiAuth, schema.glossaryTerms.locale),
            ),
          ),
        )
        .orderBy(schema.glossaryTerms.term)
        .limit(limit);

      const entries = rows.map((row) => ({
        id: row.id,
        conceptId: row.conceptId,
        locale: row.locale,
        term: row.term,
        description: row.description,
        partOfSpeech: row.partOfSpeech,
        status: row.status,
        forbidden: row.forbidden || normalizedGlossaryTermStatusFromStatus(row.status).forbidden,
      }));

      return {
        content: [{ type: "text", text: JSON.stringify({ entries }, null, 2) }],
      };
    },
  );

  server.registerTool(
    "query_glossary",
    {
      title: "Search glossary",
      annotations: MCP_READ_ONLY_TOOL,
      description:
        "Search concept-linked glossary terms for a source string and locale pair. Prefer this over get_glossary_entries when you need a hit while translating. Forbidden terms are marked so agents can avoid them.",
      inputSchema: mcpQueryGlossaryInputSchema,
    },
    async ({ sourceText, sourceLocale, targetLocale, projectId, glossaryId, limit }) => {
      const ctx = mcpToolContext(apiAuth);
      if (glossaryId) {
        if (!isQueryableNativeGlossaryId(glossaryId)) {
          return mcpToolError("glossary_not_found", "Glossary not found or inaccessible");
        }

        const glossary = await canAccessGlossary(apiAuth, glossaryId, { includeGrants: true });

        if (!glossary) {
          return mcpToolError("glossary_not_found", "Glossary not found or inaccessible");
        }
        if (!(await toolCanReadGlossaryLocale(ctx, glossaryId, targetLocale))) {
          return mcpLocaleReadForbidden();
        }
      }

      const result = await queryGlossaryTerms(ctx, {
        sourceText,
        sourceLocale,
        targetLocale,
        projectId,
        glossaryId,
        limit,
      });
      if (
        projectId &&
        result.terms.length === 0 &&
        (await toolCanAccessProject(ctx, projectId)) &&
        (await cannotReadProjectLocale(ctx, projectId, targetLocale))
      ) {
        return mcpLocaleReadForbidden();
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ terms: result.terms.map(compactMcpGlossaryHit) }),
          },
        ],
      };
    },
  );

  server.registerTool(
    "create_glossary_concept",
    {
      title: "Add glossary term",
      annotations: MCP_CREATE_TOOL,
      description: "Create a source and target terminology concept in a native glossary.",
      inputSchema: mcpCreateGlossaryConceptInputSchema,
    },
    async ({
      glossaryId,
      sourceLocale,
      sourceTerm,
      targetLocale,
      targetTerm,
      description,
      partOfSpeech,
      forbidden,
    }) => {
      if (!isGlossaryManageAllowed(apiAuth.membership.role)) {
        return mcpToolError("forbidden", "Insufficient permissions to manage glossaries");
      }

      if (!isQueryableNativeGlossaryId(glossaryId)) {
        return mcpToolError("glossary_not_found", "Glossary not found or inaccessible");
      }

      const glossary = await getOwnedGlossary(apiAuth, glossaryId);

      if (!glossary) {
        return mcpToolError("glossary_not_found", "Glossary not found or inaccessible");
      }

      if (glossary.source !== "native") {
        return mcpToolError("glossary_read_only", "Provider-synced glossaries are read-only");
      }

      if (sourceLocale !== glossary.sourceLocale) {
        return mcpToolError(
          "invalid_glossary_payload",
          "Source locale must match the glossary source locale",
          {
            expectedSourceLocale: glossary.sourceLocale,
          },
        );
      }

      const product = getGlossaryProduct({
        auth: apiAuth,
        glossary,
        actorUserId: apiAuth.user.localUserId,
      });

      if (!product) {
        return mcpToolError("glossary_read_only", "Provider-synced glossaries are read-only");
      }

      try {
        const created = await product.createConcept({
          primaryTerm: sourceTerm,
          sourceLocale,
          definition: description,
          terms: [
            {
              locale: sourceLocale,
              term: sourceTerm,
              partOfSpeech,
              status: "preferred",
            },
            {
              locale: targetLocale,
              term: targetTerm,
              partOfSpeech,
              status: forbidden ? "not_recommended" : "preferred",
              forbidden,
            },
          ],
        });

        if (!created) {
          return mcpToolError(
            "duplicate_glossary_concept_term",
            "A glossary concept with one of these terms already exists",
          );
        }

        const conceptId = created.externalKey ?? String(created.conceptId ?? "");

        const source = created.terms.find(
          (term) =>
            term.locale === sourceLocale &&
            term.text.toLocaleLowerCase() === sourceTerm.toLocaleLowerCase(),
        );

        const target = created.terms.find(
          (term) =>
            term.locale === targetLocale &&
            term.text.toLocaleLowerCase() === targetTerm.toLocaleLowerCase(),
        );

        if (!conceptId || source?.id == null || target?.id == null) {
          throw new Error("Created glossary concept did not return its linked term IDs");
        }

        serverAnalytics.track(PRODUCT_USAGE_ANALYTICS_EVENTS.glossaryTermCreated, {
          status: "created",
          source: "mcp_glossary_concept",
        });

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                conceptId,
                sourceTermId: String(source.id),
                targetTermId: String(target.id),
              }),
            },
          ],
        };
      } catch (error) {
        if (error instanceof GlossaryValidationError) {
          return mcpToolError("invalid_glossary_payload", error.message, {
            reason: error.code,
          });
        }

        throw error;
      }
    },
  );

  server.registerTool(
    "run_workflow",
    {
      title: "Start translation job",
      // A job replaces unapproved translations that already exist for its strings.
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
      description:
        "Create and enqueue a string or file translation job in an accessible Hyperlocalise project.",
      inputSchema: mcpRunWorkflowInputSchema,
    },
    async (input) => {
      if (!isJobCreateAllowed(apiAuth.membership.role)) {
        return mcpToolError("forbidden", "Insufficient permissions to create translation jobs");
      }

      const [project] = await db
        .select({
          id: schema.projects.id,
          source: schema.projects.source,
          sourceLocale: schema.projects.sourceLocale,
          targetLocales: schema.projects.targetLocales,
        })
        .from(schema.projects)
        .where(await ownedProjectWhere(apiAuth, input.projectId, { includeGrants: true }))
        .limit(1);

      if (!project) {
        return mcpToolError("project_not_found", "Project not found or inaccessible");
      }

      const access = await resolveCallerProjectAccessLevel(apiAuth, project.id);
      if (!accessAllowsProjectManagement(access)) {
        return mcpToolError(
          "forbidden",
          "Your access to this project does not include creating translation jobs",
        );
      }

      const localeValidation = validateJobLocalesAgainstProject(project, {
        sourceLocale: input.sourceLocale,
        targetLocales: input.targetLocales,
      });

      if (isErr(localeValidation)) {
        return mcpToolError("invalid_job_payload", localeValidation.error.message, {
          reason: localeValidation.error.code,
        });
      }

      const aiFeatures = await ensureAiFeaturesAllowed({
        organizationId: apiAuth.organization.localOrganizationId,
        projectId: project.id,
        capability: "translation",
      });

      if (isErr(aiFeatures)) {
        return mcpToolError(aiFeatures.error.code, aiFeatures.error.message);
      }

      let resolvedSourceFileId: string | undefined;

      if (input.type === "file") {
        if (input.sourceFileId) {
          resolvedSourceFileId = input.sourceFileId;
        } else if (input.sourcePath) {
          const latestVersion = await getLatestRepositorySourceFileVersion({
            organizationId: apiAuth.organization.localOrganizationId,
            projectId: project.id,
            sourcePath: input.sourcePath,
          });

          resolvedSourceFileId = latestVersion?.storedFileId;
        }

        if (!resolvedSourceFileId) {
          return mcpToolError("file_not_found", "Source file not found or inaccessible");
        }

        const sourceFile = await getStoredFileForJobScope({
          organizationId: apiAuth.organization.localOrganizationId,
          projectId: project.id,
          fileId: resolvedSourceFileId,
        });

        if (!sourceFile) {
          return mcpToolError("file_not_found", "Source file not found or inaccessible");
        }

        const inferredFileFormat = inferSupportedFileTranslationFileFormat(sourceFile.filename);

        if (!inferredFileFormat) {
          return mcpToolError(
            "unsupported_source_file_format",
            "Source file format is not supported for translation jobs",
          );
        }

        if (inferredFileFormat !== input.fileFormat) {
          return mcpToolError(
            "source_file_format_mismatch",
            "Source file format does not match the requested format",
            {
              expectedFileFormat: inferredFileFormat,
            },
          );
        }
      }

      const jobResult = await createTranslationJob(
        {
          ...mcpToolContext(apiAuth),
          projectId: project.id,
        },
        {
          type: input.type,
          sourceText: input.sourceText,
          sourceFileId: resolvedSourceFileId,
          fileFormat: input.fileFormat,
          sourceLocale: input.sourceLocale,
          targetLocales: input.targetLocales,
          context: input.context,
          metadata: input.metadata,
          maxLength: input.maxLength,
        },
        {
          jobId: input.idempotencyKey
            ? mcpIdempotentJobId(
                apiAuth.organization.localOrganizationId,
                project.id,
                input.idempotencyKey,
              )
            : undefined,
          interactionId: null,
        },
      );

      if (isErr(jobResult)) {
        const jobError = jobResult.error;
        const errorCode = jobError.code;

        switch (errorCode) {
          case "translation_job_permission_denied":
          case "job_permission_denied":
            return mcpToolError("forbidden", jobError.message);

          case "translation_job_project_missing":
          case "translation_job_project_inaccessible":
            return mcpToolError("project_not_found", jobError.message);

          case "translation_job_project_archived":
            return mcpToolError(PROJECT_ARCHIVED_ERROR.code, jobError.message);

          case "translation_job_source_file_missing":
            return mcpToolError("file_not_found", jobError.message);

          case "translation_job_invalid_input":
          case "translation_job_source_file_format_unsupported":
            return mcpToolError("invalid_job_payload", jobError.message);

          case "organization_job_budget_exceeded":
          case "usage_event_reservation_failed":
          case "source_review_pending":
            return mcpToolError(errorCode, jobError.message);

          case "translation_job_queue_unavailable":
            return mcpToolError("job_queue_unavailable", jobError.message);

          case "job_insert_failed":
            return mcpToolError("job_create_failed", jobError.message);

          case "job_idempotency_conflict":
            return mcpToolError("idempotency_conflict", jobError.message);

          default:
            return assertNever(errorCode);
        }
      }
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(jobResult.value),
          },
        ],
      };
    },
  );

  server.registerTool(
    "get_translation",
    {
      title: "Get translation",
      annotations: MCP_READ_ONLY_TOOL,
      description:
        "Get complete CAT detail for one translation returned by list_translations, including the placeholders and ICU plural/select blocks the target must preserve.",
      inputSchema: mcpGetTranslationInputSchema,
    },
    async ({ projectId, translationKeyId, targetLocale }) => {
      const target = await resolveProjectResourceTarget(apiAuth, projectId);

      if (target.kind !== "native") {
        return mcpToolError(
          "provider_cat_unsupported",
          "Provider-only CAT translations are not supported",
        );
      }

      const [project] = await db
        .select({
          id: schema.projects.id,
          sourceLocale: schema.projects.sourceLocale,
          targetLocales: schema.projects.targetLocales,
        })
        .from(schema.projects)
        .where(await ownedProjectWhere(apiAuth, target.projectId, { includeGrants: true }))
        .limit(1);

      if (
        !project ||
        !projectAllowsLocale(
          {
            targetLocales: project.targetLocales,
            access: await resolveCallerProjectAccessLevel(apiAuth, project.id),
          },
          "read",
          targetLocale,
        )
      ) {
        return mcpToolError("translation_not_found", "Translation not found");
      }

      const translation = await loadMcpTranslation({
        organizationId: apiAuth.organization.localOrganizationId,
        projectId: project.id,
        translationKeyId,
        sourceLocale: project.sourceLocale,
        targetLocale,
      });

      if (!translation) {
        return mcpToolError("translation_not_found", "Translation not found");
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(translation),
          },
        ],
      };
    },
  );

  server.registerTool(
    "update_translation",
    {
      title: "Update translation",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false,
      },
      description:
        "Save and optionally approve a target translation in an accessible Hyperlocalise project.",
      inputSchema: mcpUpdateTranslationInputSchema,
    },
    async ({ projectId, translationKeyId, targetLocale, targetText, approve }) => {
      if (!isWriteBackTranslationAllowed(apiAuth.membership.role)) {
        return mcpToolError("forbidden", "Insufficient permissions to update translations");
      }

      if (approve && !isWriteBackApproveAllowed(apiAuth.membership.role)) {
        return mcpToolError("forbidden", "Insufficient permissions to approve translations");
      }

      const target = await resolveProjectResourceTarget(apiAuth, projectId);

      if (target.kind !== "native") {
        return mcpToolError(
          "provider_cat_unsupported",
          "Provider-only CAT translations are not supported",
        );
      }

      const [project] = await db
        .select({
          id: schema.projects.id,
          targetLocales: schema.projects.targetLocales,
        })
        .from(schema.projects)
        .where(await ownedProjectWhere(apiAuth, target.projectId, { includeGrants: true }))
        .limit(1);

      if (!project || !project.targetLocales.includes(targetLocale)) {
        return mcpToolError("translation_not_found", "Translation not found");
      }

      const access = await resolveCallerProjectAccessLevel(apiAuth, project.id);
      if (
        !accessAllowsLocale(access, "edit", targetLocale) ||
        (approve && !accessAllowsLocale(access, "approve", targetLocale))
      ) {
        return mcpLocaleForbidden();
      }

      const result = await updateMcpTranslation({
        organizationId: apiAuth.organization.localOrganizationId,
        projectId: project.id,
        translationKeyId,
        targetLocale,
        targetText,
        approve,
        actorUserId: apiAuth.user.localUserId,
        actorRole: apiAuth.membership.role,
      });

      if (!result.ok) {
        switch (result.error) {
          case "translation_not_found":
            return mcpToolError("translation_not_found", "Translation not found");

          case "translation_locked":
            return mcpToolError("translation_locked", "This translation is locked");

          case "outside_assigned_task":
            return mcpOutsideAssignedTask();

          case "invalid_translation":
            return mcpToolError(
              "invalid_translation",
              "Translation has invalid placeholders or ICU syntax",
              { issues: result.issues },
            );

          case "qa_must_fix_failed":
          case "qa_check_unavailable":
          case "source_review_pending":
            return mcpToolError(result.error, result.message);
        }
      }

      serverAnalytics.track(
        approve
          ? PRODUCT_USAGE_ANALYTICS_EVENTS.contentEditorSegmentApproved
          : PRODUCT_USAGE_ANALYTICS_EVENTS.contentEditorSegmentDraftSaved,
        {
          source: "native",
          status: result.value.status,
        },
      );

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result.value),
          },
        ],
      };
    },
  );

  server.registerTool(
    "upload_sources",
    {
      title: "Upload source file",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      },
      description: "Upload one source file to an accessible Hyperlocalise project.",
      inputSchema: mcpUploadSourcesInputSchema,
    },
    async ({
      projectId,
      sourcePath,
      content,
      contentBase64,
      sourceLocale,
      format,
      branch,
      sourceHash,
      commitSha,
      workflowRunId,
    }) => {
      if (!isProjectWriteAllowed(apiAuth.membership.role)) {
        return mcpToolError("forbidden", "Insufficient permissions to upload source files");
      }

      const hasTextContent = content !== undefined;
      const hasBase64Content = contentBase64 !== undefined;

      if (hasTextContent === hasBase64Content) {
        return mcpToolError(
          "invalid_file_payload",
          "Provide exactly one of content or contentBase64",
        );
      }

      let fileBytes: Uint8Array;

      if (content !== undefined) {
        fileBytes = new TextEncoder().encode(content);
      } else {
        if (contentBase64 === undefined) {
          return mcpToolError(
            "invalid_file_payload",
            "Provide exactly one of content or contentBase64",
          );
        }

        const decoded = decodeMcpBase64(contentBase64);

        if (!decoded) {
          return mcpToolError("invalid_file_payload", "contentBase64 must contain valid base64");
        }

        fileBytes = decoded;
      }

      if (fileBytes.byteLength > maxPublicUploadBytes) {
        return mcpToolError("invalid_file_payload", "Source file exceeds the 25 MiB upload limit");
      }

      if (!inferSupportedSourceUploadFormat(sourcePath)) {
        return mcpToolError("unsupported_file", "Source file format is not supported");
      }

      const target = await resolveProjectResourceTarget(apiAuth, projectId);

      if (target.kind === "provider_unavailable") {
        return mcpToolError("project_not_found", "Project not found or inaccessible");
      }

      let resolvedProjectId = target.kind === "native" ? target.projectId : projectId;

      if (target.kind === "provider") {
        const ensuredProject = await ensureOrganizationProjectRecord({
          organizationId: apiAuth.organization.localOrganizationId,
          projectId,
          userId: apiAuth.user.localUserId,
        });

        if (isErr(ensuredProject)) {
          return mcpToolError("project_not_found", "Project not found or inaccessible");
        }

        resolvedProjectId = ensuredProject.value;
      }

      // Always enforce project access after materialization. Org-only lookups on
      // provider targets skipped team ACL and live TMS membership for already-
      // materialized `ext:` rows (ensureOrganizationProjectRecord early-returns).
      const teamProject = await canAccessProject(apiAuth, resolvedProjectId);
      const accessibleProject =
        teamProject ??
        (await canAccessProject(apiAuth, resolvedProjectId, { includeGrants: true }));
      if (!accessibleProject) {
        return mcpToolError("project_not_found", "Project not found or inaccessible");
      }
      // Someone who has only a share needs one that lets them manage the project.
      if (
        !teamProject &&
        !accessAllowsProjectManagement(
          await resolveCallerProjectAccessLevel(apiAuth, accessibleProject.id),
        )
      ) {
        return mcpToolError(
          "forbidden",
          "Your access to this project does not include uploading source files",
        );
      }

      const [project] = await db
        .select()
        .from(schema.projects)
        .where(
          and(
            eq(schema.projects.organizationId, apiAuth.organization.localOrganizationId),
            eq(schema.projects.id, accessibleProject.id),
          ),
        )
        .limit(1);

      if (!project) {
        return mcpToolError("project_not_found", "Project not found or inaccessible");
      }

      const result = await uploadSourceFile({
        organizationId: apiAuth.organization.localOrganizationId,
        project,
        file: {
          filename: sourceFilename(sourcePath),
          contentType: sourceContentType(sourcePath),
          content: fileBytes,
        },
        sourcePath,
        sourceHash,
        commitSha,
        workflowRunId,
        sourceLocale,
        format,
        branch,
        uploadSurface: "mcp",
        uploadedByUserId: apiAuth.user.localUserId,
        actorUserId: apiAuth.user.localUserId,
        // Keep ingest enqueue alive after the MCP response (same as /api/v1/files).
        deferAfterResponse: options.deferAfterResponse,
      });

      if (isErr(result)) {
        switch (result.error.code) {
          case "external_tms_project_not_found":
            return mcpToolError("project_not_found", "Project not found or inaccessible");

          case "source_upload_failed":
            return mcpToolError("source_upload_failed", "Source file upload failed");

          case "protected_branch":
            return mcpToolError("protected_branch", "This branch is protected");

          case PROJECT_ARCHIVED_ERROR.code:
            return mcpToolError(PROJECT_ARCHIVED_ERROR.code, PROJECT_ARCHIVED_ERROR.message);

          case "branch_not_found":
            return mcpToolError("branch_not_found", "Branch not found");

          case "provider_credential_not_found":
          case "invalid_crowdin_project_id":
          case "crowdin_branch_not_found":
          case "phrase_source_locale_not_found":
          case "phrase_source_file_format_required":
          case "lokalise_source_locale_required":
          case "lokalise_source_file_format_required":
          case "smartling_source_file_type_required":
            return mcpToolError("invalid_file_payload", "Source file payload is invalid");
        }
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              file: {
                ...result.value.file,
                destination: result.value.destination,
              },
            }),
          },
        ],
      };
    },
  );

  server.registerTool(
    "download_translations",
    {
      title: "Download translated file",
      annotations: MCP_READ_ONLY_TOOL,
      description:
        "Download a reconstructed target translation file from an accessible Hyperlocalise project. JSON-compatible sources and HTML return UTF-8 text. dotLottie, Office, and PDF sources return base64-encoded bytes in `content` with `contentEncoding` set to `base64`. PDF responses may include `overflowKeys` when block text could not fit after wrapping.",
      inputSchema: mcpDownloadTranslationsInputSchema,
    },
    async ({ projectId, sourcePath, locale }) => {
      const [project] = await db
        .select({
          id: schema.projects.id,
        })
        .from(schema.projects)
        .where(await ownedProjectWhere(apiAuth, projectId, { includeGrants: true }))
        .limit(1);

      if (!project) {
        return mcpToolError("project_not_found", "Project not found or inaccessible");
      }

      const access = await resolveCallerProjectAccessLevel(apiAuth, project.id);
      if (!accessAllowsLocale(access, "read", locale)) {
        return mcpLocaleReadForbidden();
      }

      const result = await downloadMcpTranslations({
        organizationId: apiAuth.organization.localOrganizationId,
        projectId: project.id,
        sourcePath,
        locale,
      });

      if (!result.ok) {
        const downloadError = result.error;

        switch (downloadError) {
          case "source_file_not_found":
            return mcpToolError("source_file_not_found", "Source file not found");

          case "translations_not_found":
            return mcpToolError(
              "translations_not_found",
              "No translations are available for this source file and locale",
            );

          case "source_file_too_large":
            return mcpToolError(
              "source_file_too_large",
              `Translation export exceeds the ${result.maxKeyCount} key limit`,
            );

          case "unsupported_binary_download":
            return mcpToolError(
              "unsupported_binary_download",
              "The reconstructed translation file is not supported as UTF-8 text",
            );

          case "html_export_failed":
            return mcpToolError(
              "html_export_failed",
              "Could not write translations into the HTML file",
            );

          case "lottie_export_failed":
            return mcpToolError(
              "lottie_export_failed",
              "Could not write translations into the Lottie animation",
            );

          case "xlsx_export_failed":
            return mcpToolError(
              "xlsx_export_failed",
              "Could not write translations into the Excel workbook",
            );

          case "office_export_failed":
            return mcpToolError(
              "office_export_failed",
              "Could not write translations into the Office file",
            );

          case "pdf_export_failed":
            return mcpToolError("pdf_export_failed", "Could not write translations into the PDF");

          case "pdf_script_unsupported":
            return mcpToolError(
              "pdf_script_unsupported",
              "The target text uses a script this PDF export does not support",
            );

          default:
            return assertNever(downloadError);
        }
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(result.value),
          },
        ],
      };
    },
  );

  if (env.MCP_ZERNIO_TOOLS_ENABLED) {
    registerZernioMcpTools(server, apiAuth);
  }
  registerTranslatorMcpTools(server, apiAuth);
  registerProjectManagerMcpTools(server, apiAuth);
  registerWorkspaceMcpTools(server, apiAuth);

  server.registerTool(
    "query_translation_memory",
    {
      title: "Search translation memory",
      annotations: MCP_READ_ONLY_TOOL,
      description: "Find exact and similar translation memory matches for a source segment.",
      inputSchema: mcpQueryTranslationMemoryInputSchema,
    },
    async ({ sourceText, sourceLocale, targetLocale, projectId, memoryId, limit }) => {
      const ctx = mcpToolContext(apiAuth);

      if (projectId && !(await toolCanAccessProject(ctx, projectId))) {
        return mcpToolError("project_not_found", "Project not found or inaccessible");
      }

      if (memoryId) {
        if (
          !isQueryableTranslationMemoryId(memoryId) ||
          !(await toolCanAccessMemory(ctx, memoryId))
        ) {
          return mcpToolError("memory_not_found", "Translation memory not found or inaccessible");
        }
        if (!(await toolCanReadMemoryLocale(ctx, memoryId, targetLocale))) {
          return mcpLocaleReadForbidden();
        }
      }

      if (projectId && memoryId) {
        const [attachment] = await db
          .select({ id: schema.projectMemories.id })
          .from(schema.projectMemories)
          .where(
            and(
              eq(schema.projectMemories.organizationId, apiAuth.organization.localOrganizationId),
              eq(schema.projectMemories.projectId, projectId),
              eq(schema.projectMemories.memoryId, memoryId),
            ),
          )
          .limit(1);

        if (!attachment) {
          return mcpToolError("memory_not_found", "Translation memory not found or inaccessible");
        }
      }

      const result = await queryTranslationMemoryMatches(ctx, {
        sourceText,
        sourceLocale,
        targetLocale,
        projectId,
        memoryId,
        limit,
      });
      if (
        projectId &&
        result.matches.length === 0 &&
        (await cannotReadProjectLocale(ctx, projectId, targetLocale))
      ) {
        return mcpLocaleReadForbidden();
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              matches: result.matches.map(compactMcpTranslationMemoryMatch),
            }),
          },
        ],
      };
    },
  );

  server.registerTool(
    "get_knowledge_memory",
    {
      title: "Search guidelines",
      annotations: MCP_READ_ONLY_TOOL,
      description:
        "Search workspace and project guideline documents for passages relevant to a question. Only admins and localization managers can use it; others use check_guidelines. Returns nothing found if no document matches.",
      inputSchema: mcpGetKnowledgeMemoryInputSchema,
    },
    async ({ query, scope, projectId, targetLocale }) => {
      if (!(await isMcpKnowledgeMemoryFeatureEnabled(apiAuth))) {
        return mcpToolError(
          "knowledge_memory_unavailable",
          "Workspace Knowledge is not enabled for this organization",
        );
      }

      // The passages are guideline text, which only the people who manage guidelines may read.
      // Everyone else checks their text with check_guidelines.
      if (!hasCapability(apiAuth.membership.role, "workspace:update")) {
        return mcpToolError(
          "forbidden",
          "Only workspace admins and localization managers can read guidelines. Use check_guidelines to check text against them.",
        );
      }

      if (scope === "project") {
        if (!projectId) {
          return mcpToolError(
            "invalid_knowledge_memory_request",
            "projectId is required when scope is project",
          );
        }

        const ctx = mcpToolContext(apiAuth);

        if (!(await toolCanAccessProject(ctx, projectId))) {
          return mcpToolError("project_not_found", "Project not found or inaccessible");
        }
      }

      const guidelines = await loadUploadedGuidelinesContext({
        organizationId: apiAuth.organization.localOrganizationId,
        projectId: scope === "project" ? projectId : undefined,
        targetLocales: targetLocale ? [targetLocale] : [],
        sourceText: query,
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              scope,
              ...(scope === "project" ? { projectId } : {}),
              found: guidelines.text.length > 0,
              text: guidelines.text,
              documents: guidelines.documents,
            }),
          },
        ],
      };
    },
  );

  server.registerTool(
    "check_guidelines",
    {
      title: "Check text against guidelines",
      annotations: MCP_READ_ONLY_TOOL,
      description:
        "Check source or translated segments against workspace and project guidelines. Returns findings with UTF-16 offsets, messages, optional suggestions, and the guideline passages they cite. Flagged segments are explained automatically.",
      inputSchema: mcpCheckGuidelinesInputSchema,
    },
    async ({ projectId, sourceLocale, targetLocale, segments, checks }) => {
      if (!(await isMcpKnowledgeMemoryFeatureEnabled(apiAuth))) {
        return mcpToolError(
          "knowledge_memory_unavailable",
          "Workspace Knowledge is not enabled for this organization",
        );
      }

      const ctx = mcpToolContext(apiAuth);
      if (projectId && !(await toolCanAccessProject(ctx, projectId))) {
        return mcpToolError("project_not_found", "Project not found or inaccessible");
      }
      // The findings cite guidelines of the language.
      if (
        projectId &&
        targetLocale &&
        (await cannotReadProjectLocale(ctx, projectId, targetLocale))
      ) {
        return mcpLocaleReadForbidden();
      }

      try {
        const result = await createGoSvcServerClient().guidelines.internalCheck(
          apiAuth.organization.localOrganizationId,
          { projectId, sourceLocale, targetLocale, segments, checks },
        );
        return { content: [{ type: "text", text: JSON.stringify(result) }] };
      } catch (error) {
        if (error instanceof GoSvcClientError) {
          return mcpToolError(error.code, error.message);
        }
        throw error;
      }
    },
  );

  return server;
}

async function handleMcpTransport(
  request: Request,
  auth: McpAuthVariables["mcpAuth"],
  options: { deferAfterResponse?: (task: () => Promise<unknown>) => void } = {},
) {
  if (request.method !== "POST") {
    return new Response(null, {
      status: 405,
      headers: {
        Allow: "POST",
      },
    });
  }

  // The client is a model, so it gets nothing at all while AI is off for the whole workspace.
  const disabledBy = await readAiDisabledBy({
    organizationId: auth.organization.localOrganizationId,
    projectId: null,
  });
  if (disabledBy) {
    return Response.json(
      { error: AI_DISABLED_CODE, message: aiDisabledMessage(disabledBy) },
      { status: 403 },
    );
  }

  const server = await createMcpServerForRequest(auth, options);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: MAX_MCP_REQUEST_BODY_BYTES,
  });

  try {
    await server.connect(transport);
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}

const validateAuthorizationQuery = validator("query", (value, c) => {
  const parsed = authorizationQuerySchema.safeParse(value);

  if (!parsed.success) {
    return c.json({ error: "invalid_request" }, 400);
  }

  return parsed.data;
});

const validateRegisterBody = validator("json", (value, c) => {
  const parsed = registerClientSchema.safeParse(value);

  if (!parsed.success) {
    return c.json({ error: "invalid_client_metadata" }, 400);
  }

  return parsed.data;
});

// MCP never acts for a vendor (`api/auth/vendor-access.ts`). The session function refuses one by
// throwing, and these routes have no error handler of their own, so the refusal is answered here.
const VENDOR_REFUSED = Symbol("vendor_refused");
async function resolveSignInAuth(organizationSlug: string | undefined) {
  try {
    return await resolveApiAuthContextFromSession({ organizationSlug });
  } catch (error) {
    if (error instanceof VendorAccessDeniedError) {
      return VENDOR_REFUSED;
    }
    throw error;
  }
}

export function createMcpRoutes(
  options: {
    apiBasePath?: string;
    deferAfterResponse?: (task: () => Promise<unknown>) => void;
  } = {},
) {
  const apiBasePath = options.apiBasePath ?? "/api";
  const deferAfterResponse = options.deferAfterResponse;

  // `/mcp` is the canonical Streamable HTTP endpoint advertised by
  // protected-resource metadata. `/mcp/sse` and `/mcp/message` remain
  // compatibility aliases.
  //
  // These routes are served outside the API app, so they set up the request logger themselves.
  return new Hono<{ Variables: McpAuthVariables }>()
    .use("*", evlog())
    .use("*", requestLog())
    .get("/.well-known/oauth-authorization-server", (c) =>
      c.json(getMcpAuthorizationServerMetadata(endpointOrigin(c), apiBasePath), 200),
    )
    .get("/.well-known/oauth-protected-resource", (c) =>
      c.json(getMcpProtectedResourceMetadata(endpointOrigin(c), apiBasePath), 200),
    )
    .use("/mcp", mcpAuthEnabledMiddleware)
    .use("/mcp/*", mcpAuthEnabledMiddleware)
    .post(
      "/mcp/register",
      bodyLimit({
        maxSize: 256 * 1024, // 256KB
        onError: (c) => c.json({ error: "payload_too_large" }, 413),
      }),
      validateRegisterBody,
      async (c) => {
        if (!env.MCP_ALLOW_DYNAMIC_REGISTRATION) {
          return c.json({ error: "registration_disabled" }, 403);
        }

        const payload = c.req.valid("json");
        const unsupportedRedirectUri = payload.redirect_uris.find(
          (uri) => !isAllowedRedirectUri(uri),
        );

        if (unsupportedRedirectUri) {
          return c.json({ error: "invalid_redirect_uri" }, 400);
        }

        const clientId = `mcp_${randomUUID()}`;
        const grantTypes = ["authorization_code", "refresh_token"];
        const responseTypes = ["code"];
        const scope = SUPPORTED_MCP_SCOPES.join(" ");

        await db.insert(schema.mcpOAuthClients).values({
          clientId,
          clientName: payload.client_name,
          redirectUris: payload.redirect_uris,
          grantTypes,
          responseTypes,
          scope,
        });

        return c.json(
          {
            client_id: clientId,
            client_id_issued_at: Math.floor(Date.now() / 1000),
            client_name: payload.client_name,
            redirect_uris: payload.redirect_uris,
            grant_types: grantTypes,
            response_types: responseTypes,
            token_endpoint_auth_method: "none",
            scope,
          },
          201,
        );
      },
    )
    .get("/mcp/authorize", validateAuthorizationQuery, async (c) => {
      const query = c.req.valid("query");

      if (!isAllowedRedirectUri(query.redirect_uri)) {
        return c.json({ error: "invalid_redirect_uri" }, 400);
      }

      const client = await findMcpClient(query.client_id, query.redirect_uri);

      if (!client) {
        return c.json({ error: "invalid_client" }, 400);
      }

      const scope = parseRequestedScope(query.scope);
      if (!scope) {
        return c.json({ error: "invalid_scope" }, 400);
      }

      // Older clients send no resource. They mean this server, so they get a token for it.
      const resource = canonicalMcpResource(c.req.url, apiBasePath);
      if (query.resource !== undefined && !isCanonicalMcpResource(query.resource, resource)) {
        return c.json({ error: "invalid_target" }, 400);
      }

      const request = {
        clientId: query.client_id,
        clientName: client.clientName ?? undefined,
        redirectUri: query.redirect_uri,
        codeChallenge: query.code_challenge,
        codeChallengeMethod: query.code_challenge_method,
        scope,
        resource,
        state: query.state,
        organizationSlug: query.organizationSlug,
      };

      if (!storeMcpAuthRequestCookie(c, createMcpAuthorizationRequest(request))) {
        return c.json({ error: "invalid_request" }, 400);
      }

      const callbackUrl = signedRequestUrl(
        `${apiBasePath}/mcp/callback`,
        endpointOrigin(c),
        request,
      );
      const signInUrl = new URL("/auth/sign-in", endpointOrigin(c));
      signInUrl.searchParams.set("returnTo", `${callbackUrl.pathname}${callbackUrl.search}`);

      return c.redirect(signInUrl.toString(), 302);
    })
    .get("/mcp/consent", validateAuthorizationQuery, async (c) => {
      const authRequest = readSignedAuthRequest(c, c.req.valid("query"));
      if (!authRequest) {
        return c.json({ error: "invalid_request" }, 400);
      }

      const auth = await resolveSignInAuth(authRequest.organizationSlug);
      if (auth === VENDOR_REFUSED) {
        return c.json({ error: "access_denied" }, 403);
      }

      if (!auth) {
        const requestUrl = new URL(c.req.url);
        const signInUrl = new URL("/auth/sign-in", endpointOrigin(c));
        signInUrl.searchParams.set("returnTo", `${requestUrl.pathname}${requestUrl.search}`);
        return c.redirect(signInUrl.toString(), 302);
      }

      const consentUrl = signedRequestUrl(
        `${apiBasePath}/mcp/consent`,
        endpointOrigin(c),
        authRequest,
      );

      return c.html(
        renderMcpConsentPage({
          clientName: authRequest.clientName ?? null,
          redirectUri: authRequest.redirectUri,
          organizationId: auth.organization.localOrganizationId,
          organizationName: auth.organization.name,
          scope: authRequest.scope,
          approveAction: `${consentUrl.pathname}${consentUrl.search}`,
        }),
        200,
      );
    })
    .post("/mcp/consent", validateAuthorizationQuery, async (c) => {
      const authRequest = readSignedAuthRequest(c, c.req.valid("query"));
      if (!authRequest) {
        return c.json({ error: "invalid_request" }, 400);
      }

      const auth = await resolveSignInAuth(authRequest.organizationSlug);
      if (auth === VENDOR_REFUSED) {
        return c.json({ error: "access_denied" }, 403);
      }

      if (!auth) {
        return c.json({ error: "access_denied" }, 403);
      }

      // The active workspace can change in another tab after the page was shown. Show it again
      // rather than approve a workspace the person did not see.
      const form = await c.req.parseBody();
      if (form.organizationId !== auth.organization.localOrganizationId) {
        const consentUrl = signedRequestUrl(
          `${apiBasePath}/mcp/consent`,
          endpointOrigin(c),
          authRequest,
        );
        return c.redirect(consentUrl.toString(), 303);
      }

      const consentGrant = createMcpConsentGrant({
        requestNonce: authRequest.nonce,
        userId: auth.user.localUserId,
        organizationId: auth.organization.localOrganizationId,
      });
      storeMcpConsentCookie(c, consentGrant);

      const callbackUrl = signedRequestUrl(
        `${apiBasePath}/mcp/callback`,
        endpointOrigin(c),
        authRequest,
      );
      return c.redirect(callbackUrl.toString(), 302);
    })
    .get("/mcp/callback", validateAuthorizationQuery, async (c) => {
      const authRequest = readSignedAuthRequest(c, c.req.valid("query"));
      if (!authRequest) {
        return c.json({ error: "invalid_request" }, 400);
      }

      const auth = await resolveSignInAuth(authRequest.organizationSlug);
      if (auth === VENDOR_REFUSED) {
        return c.json({ error: "access_denied" }, 403);
      }

      if (!auth) {
        const requestUrl = new URL(c.req.url);
        const signInUrl = new URL("/auth/sign-in", endpointOrigin(c));
        signInUrl.searchParams.set("returnTo", `${requestUrl.pathname}${requestUrl.search}`);
        return c.redirect(signInUrl.toString(), 302);
      }

      const consentToken = getCookie(c, MCP_CONSENT_COOKIE);
      const consentGrant = consentToken ? parseMcpConsentGrant(consentToken) : null;
      const hasValidConsent =
        consentGrant &&
        consentGrant.requestNonce === authRequest.nonce &&
        consentGrant.userId === auth.user.localUserId &&
        consentGrant.organizationId === auth.organization.localOrganizationId;

      if (!hasValidConsent) {
        const consentUrl = signedRequestUrl(
          `${apiBasePath}/mcp/consent`,
          endpointOrigin(c),
          authRequest,
        );
        return c.redirect(consentUrl.toString(), 302);
      }

      clearMcpOAuthCookies(c);
      return issueAuthorizationCodeRedirect(c, authRequest, auth, {
        issuer: endpointOrigin(c),
        resource: canonicalMcpResource(c.req.url, apiBasePath),
      });
    })
    .post(
      "/mcp/token",
      bodyLimit({
        maxSize: 256 * 1024, // 256KB
        onError: (c) => c.json({ error: "payload_too_large" }, 413),
      }),
      async (c) => {
        const parsed = tokenRequestSchema.safeParse(await readTokenRequestBody(c.req.raw));

        if (!parsed.success) {
          return c.json({ error: "invalid_request" }, 400);
        }

        const resource = canonicalMcpResource(c.req.url, apiBasePath);
        if (
          parsed.data.resource !== undefined &&
          !isCanonicalMcpResource(parsed.data.resource, resource)
        ) {
          return c.json({ error: "invalid_target" }, 400);
        }

        if (parsed.data.grant_type === "authorization_code") {
          const payload = parseAuthorizationCode(parsed.data.code);

          if (
            !payload ||
            payload.clientId !== parsed.data.client_id ||
            payload.redirectUri !== parsed.data.redirect_uri ||
            (payload.resource !== undefined && payload.resource !== resource) ||
            !verifyPkceChallenge({
              codeVerifier: parsed.data.code_verifier,
              codeChallenge: payload.codeChallenge,
              method: payload.codeChallengeMethod,
            })
          ) {
            return c.json({ error: "invalid_grant" }, 400);
          }

          const isFirstCodeUse = await markAuthorizationCodeUsed(parsed.data.code, payload);
          if (!isFirstCodeUse) {
            return c.json({ error: "invalid_grant" }, 400);
          }

          const accessToken = generateMcpToken();
          const refreshToken = generateMcpToken();
          const { accessTokenExpiresAt, refreshTokenExpiresAt } = getMcpTokenExpiry();

          await db.insert(schema.mcpSessions).values({
            userId: payload.userId,
            organizationId: payload.organizationId,
            scope: payload.scope,
            resource,
            clientId: payload.clientId,
            accessTokenHash: hashMcpToken(accessToken),
            refreshTokenHash: hashMcpToken(refreshToken),
            workosAccessTokenEncrypted: null,
            workosRefreshTokenEncrypted: null,
            expiresAt: accessTokenExpiresAt,
            refreshExpiresAt: refreshTokenExpiresAt,
          });

          return c.json(
            tokenResponse({
              accessToken,
              refreshToken,
              expiresIn: env.MCP_TOKEN_LIFETIME_MINUTES * 60,
              scope: payload.scope,
            }),
            200,
          );
        }

        const [session] = await db
          .select({
            id: schema.mcpSessions.id,
            scope: schema.mcpSessions.scope,
            resource: schema.mcpSessions.resource,
            clientId: schema.mcpSessions.clientId,
            userId: schema.users.id,
            workosUserId: schema.users.workosUserId,
            email: schema.users.email,
            organizationId: schema.organizations.id,
            workosOrganizationId: schema.organizations.workosOrganizationId,
            organizationName: schema.organizations.name,
            organizationSlug: schema.organizations.slug,
            lifecycleStatus: schema.organizations.lifecycleStatus,
          })
          .from(schema.mcpSessions)
          .innerJoin(schema.users, eq(schema.mcpSessions.userId, schema.users.id))
          .innerJoin(
            schema.organizations,
            eq(schema.mcpSessions.organizationId, schema.organizations.id),
          )
          .where(
            and(
              eq(schema.mcpSessions.refreshTokenHash, hashMcpToken(parsed.data.refresh_token)),
              gt(schema.mcpSessions.refreshExpiresAt, new Date()),
              isNull(schema.mcpSessions.revokedAt),
            ),
          )
          .limit(1);

        if (!session || (session.resource !== null && session.resource !== resource)) {
          return c.json({ error: "invalid_grant" }, 400);
        }

        // RFC 6749 section 6: a refresh token works only for the client it was issued to. Leaving
        // client_id out must not get around that.
        if (session.clientId !== null && session.clientId !== parsed.data.client_id) {
          return c.json({ error: "invalid_grant" }, 400);
        }

        const authResult = await resolveAuthoritativeMcpSessionAuth(session);
        if (authResult.status !== "authorized") {
          return c.json({ error: "invalid_grant" }, 400);
        }

        const accessToken = generateMcpToken();
        const refreshToken = generateMcpToken();
        const { accessTokenExpiresAt, refreshTokenExpiresAt } = getMcpTokenExpiry();

        const updated = await db
          .update(schema.mcpSessions)
          .set({
            resource,
            clientId: session.clientId ?? parsed.data.client_id,
            accessTokenHash: hashMcpToken(accessToken),
            refreshTokenHash: hashMcpToken(refreshToken),
            expiresAt: accessTokenExpiresAt,
            refreshExpiresAt: refreshTokenExpiresAt,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.mcpSessions.id, session.id),
              eq(schema.mcpSessions.refreshTokenHash, hashMcpToken(parsed.data.refresh_token)),
            ),
          )
          .returning({ id: schema.mcpSessions.id });

        if (!updated.length) {
          return c.json({ error: "invalid_grant" }, 400);
        }

        return c.json(
          tokenResponse({
            accessToken,
            refreshToken,
            expiresIn: env.MCP_TOKEN_LIFETIME_MINUTES * 60,
            scope: session.scope,
          }),
          200,
        );
      },
    )
    .use("/mcp", createMcpBearerAuthMiddleware(apiBasePath))
    .use("/mcp/sse", createMcpBearerAuthMiddleware(apiBasePath))
    .use("/mcp/message", createMcpBearerAuthMiddleware(apiBasePath))
    .all("/mcp", async (c) => handleMcpTransport(c.req.raw, c.var.mcpAuth, { deferAfterResponse }))
    .all("/mcp/sse", async (c) =>
      handleMcpTransport(c.req.raw, c.var.mcpAuth, { deferAfterResponse }),
    )
    .all("/mcp/message", async (c) =>
      handleMcpTransport(c.req.raw, c.var.mcpAuth, { deferAfterResponse }),
    );
}
