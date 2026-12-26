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
import { z } from "zod";

import {
  guidelineDocumentLocales,
  type GuidelineDocument,
} from "@/lib/go-svc/go-svc-guidelines-api";

import { uploadedBytes, uploadedFileFields } from "./uploaded-file";
import { resolveGuideline, resolveProject } from "./workspace-resolvers";
import { localeField, projectField } from "./workspace-tool-fields";
import {
  CHANGE_TOOL,
  CREATE_TOOL,
  READ_TOOL,
  registerWorkspaceTool,
  type WorkspaceToolRegistry,
} from "./workspace-tool";

const MAX_CONTENT_CHARACTERS = 8_000;

const guidelineField = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .describe("The guideline: its ID or exact title (case-insensitive).");

function documentOf(document: GuidelineDocument) {
  return {
    id: document.id,
    title: document.title,
    filename: document.filename,
    locales: guidelineDocumentLocales(document),
    isGlobal: document.isGlobal ?? false,
    mandatory: document.mandatory ?? false,
    status: document.status,
    // Why the file could not be read, such as `malformed` or `encrypted`, when status is failed.
    errorCode: document.errorCode ?? null,
    indexed: document.indexed ?? false,
    characterCount: document.characterCount ?? 0,
    updatedAt: document.updatedAt,
  };
}

export function registerGuidelineMcpTools(registry: WorkspaceToolRegistry) {
  registerWorkspaceTool(
    registry,
    "guidelines",
    {
      title: "List or read guidelines",
      description:
        "List the workspace's guideline documents (brand, style and localisation guides), or pass `id` to read one document's text. When `status` is failed, `errorCode` says why the file could not be read. Only admins and localization managers can use it; to check copy against the guidelines, use check_guidelines.",
      annotations: READ_TOOL,
      input: z.object({
        id: guidelineField.optional().describe("Read this document, by ID or exact title."),
        project: projectField.optional().describe("Only documents that apply to this project."),
        locale: localeField.optional().describe("Only documents that apply to this locale."),
        search: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Only documents whose title or filename contains this."),
      }),
    },
    async ({ id, project, locale, search }, context) => {
      const { client, org, signal } = context;
      if (id) {
        const document = await resolveGuideline(context, id);
        const { projects } = await client.guidelines.listDocumentProjects(org, document.id, {
          signal,
        });
        const content = document.content ?? "";
        return {
          documents: [
            {
              ...documentOf(document),
              projectIds: projects.map(({ projectId }) => projectId),
              content: content.slice(0, MAX_CONTENT_CHARACTERS),
              truncated: document.truncated || content.length > MAX_CONTENT_CHARACTERS,
            },
          ],
        };
      }
      const projectId = project ? (await resolveProject(context, project)).id : undefined;
      const [documents, { assignments }] = await Promise.all([
        client.guidelines.listDocuments(org, projectId, { locale, signal }),
        client.guidelines.listAllDocumentAssignments(org, { signal }),
      ]);
      const projectIds = new Map(assignments.map((row) => [row.documentId, row.projectIds]));
      const needle = search?.toLowerCase();
      const hidden = await context.hiddenFromAi.guidelines();
      return {
        documents: documents
          .filter((document) => !hidden.has(document.id))
          .filter(
            ({ title, filename }) =>
              !needle ||
              title.toLowerCase().includes(needle) ||
              filename.toLowerCase().includes(needle),
          )
          .map((document) => ({
            ...documentOf(document),
            projectIds: projectIds.get(document.id) ?? [],
          })),
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "upload_guideline",
    {
      title: "Upload a guideline",
      description:
        "Upload a guideline document to the workspace. It applies to no project until assign_guideline assigns it. Confirm the file with the user first.",
      annotations: CREATE_TOOL,
      input: z.object({
        ...uploadedFileFields,
        title: z.string().trim().min(1).max(200).optional().describe("The document's title."),
      }),
    },
    async ({ filename, title, content, contentBase64 }, { client, org, signal }) => {
      const document = await client.guidelines.uploadDocument(
        org,
        { file: new Blob([uploadedBytes({ content, contentBase64 })]), filename, title },
        undefined,
        { signal },
      );
      return { document: documentOf(document) };
    },
  );

  registerWorkspaceTool(
    registry,
    "assign_guideline",
    {
      title: "Assign a guideline to a project",
      description: "Make a guideline document apply to a project.",
      annotations: { ...CREATE_TOOL, idempotentHint: true },
      input: z.object({ id: guidelineField, project: projectField }),
    },
    async ({ id, project }, context) => {
      const { client, org, signal } = context;
      const document = await resolveGuideline(context, id);
      const { id: projectId } = await resolveProject(context, project);
      await client.guidelines.attachDocumentProject(org, document.id, projectId, { signal });
      return { id: document.id, projectId };
    },
  );

  registerWorkspaceTool(
    registry,
    "unassign_guideline",
    {
      title: "Unassign a guideline from a project",
      description:
        "Stop a guideline document applying to a project. The document stays in the workspace.",
      annotations: CHANGE_TOOL,
      input: z.object({ id: guidelineField, project: projectField }),
    },
    async ({ id, project }, context) => {
      const { client, org, signal } = context;
      const document = await resolveGuideline(context, id);
      const { id: projectId } = await resolveProject(context, project);
      await client.guidelines.detachDocumentProject(org, document.id, projectId, { signal });
      return { id: document.id, projectId };
    },
  );
}
