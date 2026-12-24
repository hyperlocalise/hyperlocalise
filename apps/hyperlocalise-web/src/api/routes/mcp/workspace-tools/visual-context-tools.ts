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

import { isCatDeferredToApp } from "@/lib/go-svc/go-svc-error";
import {
  isVisualContextScreenshotFile,
  isVisualContextScreenshotTooLarge,
  uploadVisualContextScreenshotFile,
} from "@/lib/translation/upload-native-visual-context";

import { uploadedBytes, uploadedFileFields } from "./uploaded-file";
import { resolveProject } from "./workspace-resolvers";
import { projectField, sourcePathField, stringIdField } from "./workspace-tool-fields";
import {
  CHANGE_TOOL,
  CREATE_TOOL,
  invalidInput,
  READ_TOOL,
  registerWorkspaceTool,
  type WorkspaceToolContext,
  type WorkspaceToolRegistry,
} from "./workspace-tool";

const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

const stringFields = {
  project: projectField,
  sourcePath: sourcePathField,
  externalStringId: stringIdField,
};

async function readScreenshots(
  { client, org, signal }: WorkspaceToolContext,
  projectId: string,
  body: { sourcePath: string; externalStringId: string },
) {
  const { visualContext } = await client.cat.visualContext(org, projectId, body, { signal });
  return visualContext.screenshots.map(({ id, name, imageUrl, width, height, markers }) => ({
    id,
    name,
    imageUrl,
    width,
    height,
    markers,
  }));
}

export function registerVisualContextMcpTools(registry: WorkspaceToolRegistry) {
  registerWorkspaceTool(
    registry,
    "get_visual_context",
    {
      title: "See a string in its screenshots",
      description:
        "Read the screenshots that show a string and where in each it appears. Use it before translating a string whose meaning depends on the screen.",
      annotations: READ_TOOL,
      input: z.object(stringFields),
    },
    async ({ project, ...body }, context) => {
      const { id } = await resolveProject(context, project);
      return { screenshots: await readScreenshots(context, id, body) };
    },
  );

  registerWorkspaceTool(
    registry,
    "upload_visual_context",
    {
      title: "Add a screenshot to a string",
      description:
        "Attach a PNG, JPEG or WebP screenshot, at most 10 MB, to a string. Send the image as `contentBase64`.",
      annotations: CREATE_TOOL,
      input: z.object({
        ...stringFields,
        filename: uploadedFileFields.filename.describe("The image's name, such as checkout.png."),
        contentBase64: z.string().min(1).describe("The image's bytes as base64."),
      }),
    },
    async ({ project, filename, contentBase64, ...binding }, context) => {
      const { client, org, signal } = context;
      const type = IMAGE_TYPES[filename.split(".").pop()?.toLowerCase() ?? ""] ?? "";
      const file = new File([uploadedBytes({ contentBase64 })], filename, { type });
      if (!isVisualContextScreenshotFile(file)) {
        throw invalidInput("The screenshot must be a PNG, JPEG or WebP file.");
      }
      if (isVisualContextScreenshotTooLarge(file)) {
        throw invalidInput("The screenshot is larger than 10 MB.");
      }
      const { id } = await resolveProject(context, project);
      await uploadVisualContextScreenshotFile({
        client,
        organizationSlug: org,
        projectId: id,
        file,
        binding,
        signal,
      });
      return { screenshots: await readScreenshots(context, id, binding) };
    },
  );

  registerWorkspaceTool(
    registry,
    "find_string_context",
    {
      title: "Find how code uses a string",
      description:
        "Summarise where and how the project's connected repositories use a string. A fresh lookup can take a while; set `cachedOnly` to read only a stored summary.",
      annotations: READ_TOOL,
      input: z.object({
        project: projectField,
        sourcePath: sourcePathField,
        key: z.string().trim().min(1).max(2048).describe("The string's key."),
        text: z.string().max(16_384).describe("The source text."),
        context: z.string().max(16_384).nullable().optional().describe("The string's own context."),
        cachedOnly: z.boolean().optional().describe("Only read a stored summary."),
      }),
    },
    async ({ project, ...body }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      try {
        const { stringContext } = await client.cat.stringContext(org, id, body, { signal });
        return { summary: stringContext.summary, cached: stringContext.cached };
      } catch (error) {
        // go-svc has checked the person's access by now; the app runs the lookup itself.
        if (!isCatDeferredToApp(error)) throw error;
        return registry.findFreshStringContext({ projectId: id, ...body });
      }
    },
  );

  registerWorkspaceTool(
    registry,
    "set_segment_design_url",
    {
      title: "Set a string's design link",
      description:
        "Set the design link, such as a Figma URL, that a string shows to translators. Pass an empty string to clear it.",
      annotations: CHANGE_TOOL,
      input: z.object({
        ...stringFields,
        designUrl: z.string().trim().max(2048).describe("The link, or an empty string."),
      }),
    },
    async ({ project, sourcePath, externalStringId, designUrl }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { segment } = await client.cat.setDesignUrl(
        org,
        id,
        externalStringId,
        { sourcePath, externalStringId, designUrl: designUrl || null },
        { signal },
      );
      return { externalStringId: segment.externalStringId, designUrl: segment.designUrl };
    },
  );
}
