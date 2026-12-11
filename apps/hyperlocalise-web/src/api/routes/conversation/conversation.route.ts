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
import { and, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { validator } from "hono/validator";

import { canAccessInteraction } from "@/api/auth/team-access";
import type { AuthVariables } from "@/api/auth/workos";
import { workosAuthMiddleware } from "@/api/auth/workos";
import { badRequestResponse } from "@/api/response.schema";
import { normalizeProjectId } from "@/lib/projects/identity/project-id";
import { db, schema } from "@/lib/database/client";
import type { FileStorageAdapter } from "@/lib/file-storage/types";
import { getFileStorageAdapter } from "@/lib/file-storage/get-file-storage-adapter";
import { getStoredFileStore } from "@/lib/file-storage/stored-file-store";
import { createStoredFile } from "@/lib/file-storage/records";
import { getOwnedProject } from "@/api/routes/project/project.shared";
import { addInteractionMessage, createInteraction } from "@/lib/conversations/interactions";
import {
  appendStoredFileContext,
  toStoredTranslationFileRef,
} from "@/lib/conversations/stored-file-context";
import { inferSupportedSourceUploadFormat } from "@/lib/translation/file-formats";
import type { RepositoryAgentBitbucketContext } from "@/lib/agent-contracts/bitbucket-repository-task";
import type { RepositoryAgentGitLabContext } from "@/lib/agent-contracts/gitlab-repository-task";
import type { RepositoryAgentGitHubContext } from "@/lib/agent-contracts/repository-task";
import {
  getBitbucketRepositoryContextKey,
  getGitlabRepositoryContextKey,
  getRepositoryContextKey,
  getWebConversationRepositorySession,
  setWebConversationRepositorySession,
} from "@/lib/agent-runtime/loops/conversation-repository-session";
import { resolveWebProjectRepositoryGitHubContext } from "@/lib/agents/repository-context";
import { resolveBitbucketRepositoryContext } from "@/lib/bitbucket/repository-context";
import { resolveGitLabProjectContext } from "@/lib/gitlab/repository-context";
import { MAX_CONVERSATION_REPOSITORIES } from "@/lib/agent-runtime/workspaces/additional-repositories";
import {
  dedupeRepositoryRefs,
  parseRepositoryRefKey,
  repositoryRefKey,
  type RepositoryRef,
} from "@/lib/repositories/repository-ref";
import { isEncodedProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

import { createChatStreamRoutes } from "./chat-stream.route";
import {
  conversationIdParamsSchema,
  createConversationRequestSchema,
  type RepositoryProvider,
} from "./conversation.schema";

const maxMessageUploadBytes = 25 * 1024 * 1024;
const maxMessageUploadFiles = 5;

/**
 * `stored_files.project_id` FKs to local `projects.id`. Live provider IDs
 * (`ext:…`) are valid conversation scope but must not be written onto files.
 */
function resolveStoredFileProjectId(projectId: string | null | undefined): string | null {
  if (!projectId || isEncodedProviderProjectId(projectId)) {
    return null;
  }

  return projectId;
}

const messageUploadBodyLimit = createMiddleware(async (c, next) => {
  const rawRequest = c.req.raw;
  if (!rawRequest.body) {
    return next();
  }

  const hasTransferEncoding = rawRequest.headers.has("transfer-encoding");
  const contentLength = rawRequest.headers.get("content-length");
  if (contentLength && !hasTransferEncoding) {
    const parsedLength = Number.parseInt(contentLength, 10);
    if (!Number.isNaN(parsedLength)) {
      return parsedLength > maxMessageUploadBytes
        ? c.json({ error: "upload_too_large" }, 413)
        : next();
    }
  }

  let size = 0;
  const chunks: Uint8Array[] = [];
  const reader = rawRequest.body.getReader();

  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    size += value.byteLength;
    if (size > maxMessageUploadBytes) {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
      return c.json({ error: "upload_too_large" }, 413);
    }
    chunks.push(value);
  }

  const replayRequestInit: RequestInit & { duplex: "half" } = {
    method: rawRequest.method,
    headers: rawRequest.headers,
    body: new ReadableStream({
      start(controller) {
        for (const chunk of chunks) {
          controller.enqueue(chunk);
        }
        controller.close();
      },
    }),
    signal: rawRequest.signal,
    duplex: "half",
  };
  c.req.raw = new Request(rawRequest.url, replayRequestInit);

  return next();
});

function notFoundResponse(c: { json(body: { error: string }, status: 404): Response }) {
  return c.json({ error: "not_found" }, 404);
}

function invalidMessagePayloadResponse(c: {
  json(body: { error: string }, status: 400): Response;
}) {
  return c.json({ error: "invalid_message_payload" }, 400);
}

async function cleanupStoredFiles(
  storedFiles: Array<typeof schema.storedFiles.$inferSelect>,
  adapter: FileStorageAdapter,
) {
  if (storedFiles.length === 0) {
    return;
  }

  await db.delete(schema.storedFiles).where(
    inArray(
      schema.storedFiles.id,
      storedFiles.map((file) => file.id),
    ),
  );
  const files = getStoredFileStore(adapter);
  await Promise.allSettled(storedFiles.map((file) => files.delete(file)));
}

function tooManyFilesResponse(c: {
  json(body: { error: string; maxFiles: number }, status: 400): Response;
}) {
  return c.json({ error: "too_many_files", maxFiles: maxMessageUploadFiles }, 400);
}

function buildOrganizationFileUrl(organizationSlug: string, fileId: string) {
  return `/api/orgs/${encodeURIComponent(organizationSlug)}/files/${fileId}`;
}

function normalizeRepositoryFullName(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }

  const normalized = value.trim().slice(0, 255);
  return normalized || undefined;
}

async function seedConversationRepositorySession(input: {
  conversationId: string;
  organizationId: string;
  repositoryGitHubContext?: RepositoryAgentGitHubContext;
  repositoryGitLabContext?: RepositoryAgentGitLabContext;
  repositoryBitbucketContext?: RepositoryAgentBitbucketContext;
  additionalRepositories?: RepositoryRef[];
}) {
  const repositoryContextKey = input.repositoryGitHubContext
    ? getRepositoryContextKey(input.repositoryGitHubContext)
    : input.repositoryGitLabContext
      ? getGitlabRepositoryContextKey(input.repositoryGitLabContext)
      : input.repositoryBitbucketContext
        ? getBitbucketRepositoryContextKey(input.repositoryBitbucketContext)
        : null;

  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await getWebConversationRepositorySession(input.conversationId);
    const repositorySandboxSession =
      repositoryContextKey &&
      current?.session.repositorySandboxSession?.repositoryContextKey === repositoryContextKey
        ? current.session.repositorySandboxSession
        : undefined;

    const committed = await setWebConversationRepositorySession(input.conversationId, {
      organizationId: input.organizationId,
      baseVersion: current?.version ?? null,
      session: {
        ...current?.session,
        repositoryGitHubContext: input.repositoryGitHubContext,
        repositoryGitLabContext: input.repositoryGitLabContext,
        repositoryBitbucketContext: input.repositoryBitbucketContext,
        additionalRepositories: input.additionalRepositories ?? [],
        ...(repositorySandboxSession ? { repositorySandboxSession } : {}),
      },
    });

    if (committed) {
      return;
    }
  }

  throw new Error("failed to seed repository context");
}

async function resolveSelectedRepositoryGitHubContext(input: {
  organizationId: string;
  repositoryFullName?: string;
}) {
  if (!input.repositoryFullName) {
    return null;
  }

  const resolution = await resolveWebProjectRepositoryGitHubContext({
    organizationId: input.organizationId,
    repositoryFullName: input.repositoryFullName,
  });

  return resolution.status === "resolved" ? resolution.context : null;
}

type SelectedRepositoryUnavailableError =
  | "github_repository_not_available"
  | "gitlab_project_not_available"
  | "bitbucket_repository_not_available";

async function resolveSelectedChatRepositoryContext(input: {
  organizationId: string;
  workosUserId: string;
  repositoryFullName?: string;
  repositoryProvider?: RepositoryProvider;
}): Promise<
  | { status: "none" }
  | { status: "github"; context: RepositoryAgentGitHubContext }
  | { status: "gitlab"; context: RepositoryAgentGitLabContext }
  | { status: "bitbucket"; context: RepositoryAgentBitbucketContext }
  | { status: "unavailable"; error: SelectedRepositoryUnavailableError }
> {
  if (!input.repositoryFullName) {
    return { status: "none" };
  }

  // Bitbucket is chosen by name only: an unnamed provider means GitHub or GitLab, as before.
  if (input.repositoryProvider === "bitbucket") {
    const bitbucketContext = await resolveBitbucketRepositoryContext({
      localOrganizationId: input.organizationId,
      repositoryFullName: input.repositoryFullName,
    });
    return bitbucketContext
      ? { status: "bitbucket", context: bitbucketContext }
      : { status: "unavailable", error: "bitbucket_repository_not_available" };
  }

  if (input.repositoryProvider !== "gitlab") {
    const githubContext = await resolveSelectedRepositoryGitHubContext({
      organizationId: input.organizationId,
      repositoryFullName: input.repositoryFullName,
    });
    if (githubContext) {
      return { status: "github", context: githubContext };
    }
    if (input.repositoryProvider === "github") {
      return { status: "unavailable", error: "github_repository_not_available" };
    }
  }

  const gitlabContext = await resolveGitLabProjectContext({
    localOrganizationId: input.organizationId,
    workosUserId: input.workosUserId,
    pathWithNamespace: input.repositoryFullName,
  });
  if (gitlabContext) {
    return { status: "gitlab", context: gitlabContext };
  }

  return {
    status: "unavailable",
    error:
      input.repositoryProvider === "gitlab"
        ? "gitlab_project_not_available"
        : "github_repository_not_available",
  };
}

/**
 * Reads the composer's `repositories` field: a JSON array of `provider:fullName` keys, the main
 * repository first. Returns null when the field is missing and "invalid" for a malformed one.
 */
function parseSelectedRepositories(value: string | undefined): RepositoryRef[] | null | "invalid" {
  if (!value) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return "invalid";
  }
  if (!Array.isArray(parsed)) {
    return "invalid";
  }
  const refs: RepositoryRef[] = [];
  for (const item of parsed) {
    const ref = typeof item === "string" ? parseRepositoryRefKey(item) : null;
    if (!ref || ref.fullName.length > 255) {
      return "invalid";
    }
    refs.push(ref);
  }
  const unique = dedupeRepositoryRefs(refs);
  return unique.length > MAX_CONVERSATION_REPOSITORIES ? "invalid" : unique;
}

/**
 * Checks that every repository besides the main one can be opened, so the user hears about a
 * missing one now rather than mid-answer. Returns the extra repositories, the main one left out.
 */
async function resolveAdditionalChatRepositories(input: {
  organizationId: string;
  workosUserId: string;
  primary: RepositoryRef | null;
  repositories: RepositoryRef[];
}): Promise<
  | { status: "ok"; repositories: RepositoryRef[] }
  | { status: "unavailable"; error: SelectedRepositoryUnavailableError }
> {
  const primaryKey = input.primary ? repositoryRefKey(input.primary) : null;
  const extra = input.repositories.filter(
    (repository) => repositoryRefKey(repository) !== primaryKey,
  );
  // At most MAX_CONVERSATION_REPOSITORIES - 1 checks, so they run together.
  const resolved = await Promise.all(
    extra.map((repository) =>
      resolveSelectedChatRepositoryContext({
        organizationId: input.organizationId,
        workosUserId: input.workosUserId,
        repositoryFullName: repository.fullName,
        repositoryProvider: repository.provider,
      }),
    ),
  );
  const unavailable = resolved.find((result) => result.status === "unavailable");
  if (unavailable?.status === "unavailable") {
    return unavailable;
  }
  return { status: "ok", repositories: extra };
}

function selectedRepositoryRef(
  selected: Awaited<ReturnType<typeof resolveSelectedChatRepositoryContext>>,
): RepositoryRef | null {
  if (
    selected.status === "github" ||
    selected.status === "gitlab" ||
    selected.status === "bitbucket"
  ) {
    return { provider: selected.status, fullName: selected.context.repositoryFullName };
  }
  return null;
}

function selectedRepositoryUnavailableResponse(
  c: Parameters<typeof badRequestResponse>[0],
  error: SelectedRepositoryUnavailableError,
) {
  if (error === "bitbucket_repository_not_available") {
    return badRequestResponse(
      c,
      "bitbucket_repository_not_available",
      "Selected Bitbucket repository is not available with the workspace's Bitbucket connection.",
    );
  }
  if (error === "gitlab_project_not_available") {
    return badRequestResponse(
      c,
      "gitlab_project_not_available",
      "Selected GitLab project is not available with the connected GitLab account.",
    );
  }

  return badRequestResponse(
    c,
    "github_repository_not_available",
    "Selected GitHub repository is not enabled for this workspace.",
  );
}

const validateConversationParams = validator("param", (value, c) => {
  const parsed = conversationIdParamsSchema.safeParse(value);
  if (!parsed.success) {
    return notFoundResponse(c);
  }
  return parsed.data;
});

function asString(value: unknown) {
  return typeof value === "string" ? value : undefined;
}

function asFiles(value: unknown) {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  return values.filter((item): item is File => item instanceof File && item.size > 0);
}

type CreateConversationRoutesOptions = {
  fileStorageAdapter?: FileStorageAdapter;
  deferAfterResponse?: (task: () => Promise<unknown>) => void;
};

export function createConversationRoutes(options: CreateConversationRoutesOptions = {}) {
  return new Hono<{ Variables: AuthVariables }>()
    .use("*", workosAuthMiddleware)
    .post("/", messageUploadBodyLimit, async (c) => {
      const body = await c.req.parseBody({ all: true });
      const parsed = createConversationRequestSchema.safeParse({
        text: asString(body.text),
        projectId: asString(body.projectId),
        repositoryFullName: asString(body.repositoryFullName),
        repositoryProvider: asString(body.repositoryProvider),
      });

      if (!parsed.success) {
        return badRequestResponse(c, "invalid_conversation_payload");
      }
      const selectedRepositories = parseSelectedRepositories(asString(body.repositories));
      if (selectedRepositories === "invalid") {
        return badRequestResponse(c, "invalid_conversation_payload");
      }
      const primaryRequest = parsed.data.repositoryFullName
        ? {
            repositoryFullName: parsed.data.repositoryFullName,
            repositoryProvider: parsed.data.repositoryProvider,
          }
        : selectedRepositories?.[0]
          ? {
              repositoryFullName: selectedRepositories[0].fullName,
              repositoryProvider: selectedRepositories[0].provider,
            }
          : {};

      const files = asFiles(body.files);
      if (!parsed.data.text && files.length === 0) {
        return badRequestResponse(c, "invalid_conversation_payload");
      }

      if (files.length > maxMessageUploadFiles) {
        return tooManyFilesResponse(c);
      }

      for (const file of files) {
        if (!inferSupportedSourceUploadFormat(file.name)) {
          return badRequestResponse(c, "unsupported_translation_source_file", undefined, {
            filename: file.name,
          });
        }
      }

      const requestedProjectId = parsed.data.projectId
        ? normalizeProjectId(parsed.data.projectId)
        : undefined;
      const projectId = requestedProjectId;

      if (projectId) {
        const project = await getOwnedProject(c.var.auth, projectId);
        if (!project) {
          return c.json({ error: "project_not_found" }, 400);
        }
      }

      const orgId = c.var.auth.activeOrganization.localOrganizationId;
      const selectedRepository = await resolveSelectedChatRepositoryContext({
        organizationId: orgId,
        workosUserId: c.var.auth.user.workosUserId,
        ...primaryRequest,
      });
      if (selectedRepository.status === "unavailable") {
        return selectedRepositoryUnavailableResponse(c, selectedRepository.error);
      }
      const additional = await resolveAdditionalChatRepositories({
        organizationId: orgId,
        workosUserId: c.var.auth.user.workosUserId,
        primary: selectedRepositoryRef(selectedRepository),
        repositories: selectedRepository.status === "none" ? [] : (selectedRepositories ?? []),
      });
      if (additional.status === "unavailable") {
        return selectedRepositoryUnavailableResponse(c, additional.error);
      }

      const adapter = options.fileStorageAdapter ?? getFileStorageAdapter();
      const organizationSlug = c.var.auth.activeOrganization.slug ?? "";

      const storedFileProjectId = resolveStoredFileProjectId(projectId);
      const uploadResults = await Promise.allSettled(
        files.map(async (file) =>
          createStoredFile({
            organizationId: orgId,
            projectId: storedFileProjectId,
            createdByUserId: c.var.auth.user.localUserId,
            role: "source",
            sourceKind: "chat_upload",
            filename: file.name,
            contentType: file.type || "application/octet-stream",
            content: await file.arrayBuffer(),
            metadata: {
              uploadSurface: "chat",
              translationSource: true,
            },
            adapter,
          }),
        ),
      );
      const storedFiles = uploadResults
        .filter((result) => result.status === "fulfilled")
        .map((result) => result.value);
      const failedUpload = uploadResults.find((result) => result.status === "rejected");

      if (failedUpload) {
        await cleanupStoredFiles(storedFiles, adapter);
        throw failedUpload.reason instanceof Error
          ? failedUpload.reason
          : new Error("failed to store uploaded file");
      }

      const translationFileRefs = storedFiles
        .map((file) => toStoredTranslationFileRef(file))
        .filter((file): file is NonNullable<typeof file> => file !== null);
      const userFacingText = parsed.data.text || "Please translate the attached source file.";
      const messageText = appendStoredFileContext(userFacingText, translationFileRefs);

      let conversation: Awaited<ReturnType<typeof createInteraction>> | undefined;
      let responseFiles = storedFiles;
      let message;
      try {
        const createdConversation = await createInteraction({
          organizationId: orgId,
          source: "chat_ui",
          title: userFacingText.slice(0, 120),
          projectId,
        });
        conversation = createdConversation;

        if (selectedRepository.status === "github") {
          await seedConversationRepositorySession({
            conversationId: createdConversation.id,
            organizationId: orgId,
            repositoryGitHubContext: selectedRepository.context,
            additionalRepositories: additional.repositories,
          });
        } else if (selectedRepository.status === "gitlab") {
          await seedConversationRepositorySession({
            conversationId: createdConversation.id,
            organizationId: orgId,
            repositoryGitLabContext: selectedRepository.context,
            additionalRepositories: additional.repositories,
          });
        } else if (selectedRepository.status === "bitbucket") {
          await seedConversationRepositorySession({
            conversationId: createdConversation.id,
            organizationId: orgId,
            repositoryBitbucketContext: selectedRepository.context,
            additionalRepositories: additional.repositories,
          });
        }

        if (storedFiles.length > 0) {
          await db
            .update(schema.storedFiles)
            .set({ sourceInteractionId: createdConversation.id })
            .where(
              inArray(
                schema.storedFiles.id,
                storedFiles.map((file) => file.id),
              ),
            );
          responseFiles = storedFiles.map((file) => ({
            ...file,
            sourceInteractionId: createdConversation.id,
          }));
        }

        message = await addInteractionMessage({
          interactionId: createdConversation.id,
          senderType: "user",
          senderEmail: c.var.auth.user.email,
          text: messageText,
          attachments: storedFiles.map((file) => ({
            id: file.id,
            filename: file.filename,
            contentType: file.contentType,
            url: organizationSlug
              ? buildOrganizationFileUrl(organizationSlug, file.id)
              : (file.downloadUrl ?? file.storageUrl),
          })),
        });
      } catch (error) {
        try {
          await cleanupStoredFiles(storedFiles, adapter);
          if (conversation) {
            await db.delete(schema.interactions).where(eq(schema.interactions.id, conversation.id));
          }
        } catch {
          // Best-effort cleanup; do not mask the original error.
        }
        throw error;
      }

      return c.json({ conversation, message, files: responseFiles }, 201);
    })
    .post(
      "/:conversationId/messages",
      validateConversationParams,
      messageUploadBodyLimit,
      async (c) => {
        const { conversationId } = c.req.valid("param");
        const orgId = c.var.auth.activeOrganization.localOrganizationId;

        let conversation = await canAccessInteraction(c.var.auth, conversationId);
        if (!conversation) {
          return notFoundResponse(c);
        }

        const body = await c.req.parseBody({ all: true });
        const text = asString(body.text) ?? "";
        const files = asFiles(body.files);
        const normalizedProjectId = normalizeProjectId(asString(body.projectId));
        const requestedProjectId =
          typeof normalizedProjectId === "string" ? normalizedProjectId : undefined;
        const requestedRepositoryFullName = normalizeRepositoryFullName(
          asString(body.repositoryFullName),
        );
        const repositoryProviderParse = createConversationRequestSchema
          .pick({ repositoryProvider: true })
          .safeParse({ repositoryProvider: asString(body.repositoryProvider) });
        const requestedRepositoryProvider = repositoryProviderParse.success
          ? repositoryProviderParse.data.repositoryProvider
          : undefined;
        const selectedRepositories = parseSelectedRepositories(asString(body.repositories));
        if (selectedRepositories === "invalid") {
          return invalidMessagePayloadResponse(c);
        }
        const repositoryFullName =
          requestedRepositoryFullName ?? selectedRepositories?.[0]?.fullName;
        const repositoryProvider = requestedRepositoryFullName
          ? requestedRepositoryProvider
          : selectedRepositories?.[0]?.provider;

        if (!text.trim() && files.length === 0) {
          return invalidMessagePayloadResponse(c);
        }

        if (files.length > maxMessageUploadFiles) {
          return tooManyFilesResponse(c);
        }

        for (const file of files) {
          if (!inferSupportedSourceUploadFormat(file.name)) {
            return badRequestResponse(c, "unsupported_translation_source_file", undefined, {
              filename: file.name,
            });
          }
        }

        if (conversation.source !== "chat_ui") {
          return c.json({ error: "conversation_not_replyable" }, 400);
        }

        const selectedRepository = await resolveSelectedChatRepositoryContext({
          organizationId: orgId,
          workosUserId: c.var.auth.user.workosUserId,
          repositoryFullName,
          repositoryProvider,
        });
        if (selectedRepository.status === "unavailable") {
          return selectedRepositoryUnavailableResponse(c, selectedRepository.error);
        }
        const additional = await resolveAdditionalChatRepositories({
          organizationId: orgId,
          workosUserId: c.var.auth.user.workosUserId,
          primary: selectedRepositoryRef(selectedRepository),
          repositories: selectedRepository.status === "none" ? [] : (selectedRepositories ?? []),
        });
        if (additional.status === "unavailable") {
          return selectedRepositoryUnavailableResponse(c, additional.error);
        }

        if (requestedProjectId && requestedProjectId !== conversation.projectId) {
          const project = await getOwnedProject(c.var.auth, requestedProjectId);
          if (!project) {
            return c.json({ error: "project_not_found" }, 400);
          }

          const [updatedConversation] = await db
            .update(schema.interactions)
            .set({ projectId: requestedProjectId, updatedAt: new Date() })
            .where(
              and(
                eq(schema.interactions.id, conversationId),
                eq(schema.interactions.organizationId, orgId),
              ),
            )
            .returning();

          if (updatedConversation) {
            conversation = { ...conversation, projectId: updatedConversation.projectId };
          }
        }

        const adapter = options.fileStorageAdapter ?? getFileStorageAdapter();
        const organizationSlug = c.var.auth.activeOrganization.slug ?? "";

        const storedFileProjectId = resolveStoredFileProjectId(conversation.projectId);
        const uploadResults = await Promise.allSettled(
          files.map(async (file) =>
            createStoredFile({
              organizationId: orgId,
              projectId: storedFileProjectId,
              createdByUserId: c.var.auth.user.localUserId,
              role: "source",
              sourceKind: "chat_upload",
              sourceInteractionId: conversationId,
              filename: file.name,
              contentType: file.type || "application/octet-stream",
              content: await file.arrayBuffer(),
              metadata: {
                uploadSurface: "inbox_reply",
              },
              adapter,
            }),
          ),
        );
        const storedFiles = uploadResults
          .filter((result) => result.status === "fulfilled")
          .map((result) => result.value);
        const failedUpload = uploadResults.find((result) => result.status === "rejected");

        if (failedUpload) {
          await cleanupStoredFiles(storedFiles, adapter);
          throw failedUpload.reason instanceof Error
            ? failedUpload.reason
            : new Error("failed to store uploaded file");
        }

        const translationFileRefs = storedFiles
          .map((file) => toStoredTranslationFileRef(file))
          .filter((file): file is NonNullable<typeof file> => file !== null);
        const messageText = appendStoredFileContext(
          text.trim() || (files.length > 0 ? "Please translate the attached source file." : ""),
          translationFileRefs,
        );

        if (selectedRepository.status === "github") {
          await seedConversationRepositorySession({
            conversationId,
            organizationId: orgId,
            repositoryGitHubContext: selectedRepository.context,
            additionalRepositories: additional.repositories,
          });
        } else if (selectedRepository.status === "gitlab") {
          await seedConversationRepositorySession({
            conversationId,
            organizationId: orgId,
            repositoryGitLabContext: selectedRepository.context,
            additionalRepositories: additional.repositories,
          });
        } else if (selectedRepository.status === "bitbucket") {
          await seedConversationRepositorySession({
            conversationId,
            organizationId: orgId,
            repositoryBitbucketContext: selectedRepository.context,
            additionalRepositories: additional.repositories,
          });
        }

        let message;
        try {
          message = await addInteractionMessage({
            interactionId: conversationId,
            senderType: "user",
            senderEmail: c.var.auth.user.email,
            text: messageText,
            attachments: storedFiles.map((file) => ({
              id: file.id,
              filename: file.filename,
              contentType: file.contentType,
              url: organizationSlug
                ? buildOrganizationFileUrl(organizationSlug, file.id)
                : (file.downloadUrl ?? file.storageUrl),
            })),
          });
        } catch (error) {
          await cleanupStoredFiles(storedFiles, adapter);
          throw error;
        }

        // TODO: trigger agent response here

        return c.json({ message }, 201);
      },
    )
    .route(
      "/:conversationId/chat",
      createChatStreamRoutes({ deferAfterResponse: options.deferAfterResponse }),
    );
}
