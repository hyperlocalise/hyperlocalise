"use client";

"use client";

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
import type { ComponentProps } from "react";
import { z } from "zod";
import { readApiResponseError } from "@/lib/api-error";
import { imageTextRegionsSchema } from "@/lib/projects/files/image-text-layers";
import {
  ContentEditorVideoWorkspace,
  type FindFrameText,
} from "@/packages/content-editor/editing-videos/video-workspace";
import { projectAssetPath } from "./content-editor-project-asset-path";
import { useAiRefusal } from "./use-ai-refusal";

const frameResponseSchema = z.object({
  frameText: z.object({ timestamp: z.number().min(0).max(30), regions: imageTextRegionsSchema }),
});

export function videoFrameEndpoint(src: string | null, origin: string): string | null {
  const path = projectAssetPath(src, origin);
  return path ? `${path}/frame-text` : null;
}

function findFrameTextFor(src: string | null): FindFrameText | null {
  const endpoint = videoFrameEndpoint(src, window.location.origin);
  if (!endpoint) return null;
  return async (input, signal) => {
    const response = await fetch(endpoint, {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!response.ok) throw await readApiResponseError(response, "extraction_failed");
    return frameResponseSchema.parse(await response.json()).frameText;
  };
}

/** The video workspace, with the text in a frame found on the server. */
export function ContentEditorWorkspaceVideo(
  props: Omit<
    ComponentProps<typeof ContentEditorVideoWorkspace>,
    "findFrameTextFor" | "describeRefusal"
  >,
) {
  const describeRefusal = useAiRefusal();
  return (
    <ContentEditorVideoWorkspace
      {...props}
      findFrameTextFor={findFrameTextFor}
      describeRefusal={describeRefusal}
    />
  );
}
