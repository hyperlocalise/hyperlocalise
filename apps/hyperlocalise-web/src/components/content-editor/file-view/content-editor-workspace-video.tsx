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
import { observer } from "mobx-react-lite";
import { z } from "zod";
import { readApiResponseError } from "@/lib/api-error";
import { imageTextRegionsSchema } from "@/lib/projects/files/image-text-layers";
import { savedVideoRefinementsSchema } from "@/lib/projects/files/video-refinements";
import {
  VideoRefinementsConflictError,
  type VideoRefinementRequests,
} from "@/packages/content-editor/editing-videos/video-refinement-requests";
import {
  ContentEditorVideoWorkspace,
  type FindFrameText,
} from "@/packages/content-editor/editing-videos/video-workspace";
import { projectAssetPath } from "./content-editor-project-asset-path";
import { useAiActionCost } from "@/components/ai-cost/use-ai-action-cost";
import { useAiRefusal } from "./use-ai-refusal";
import { usePictureAgent } from "./use-picture-agent";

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

function refinementRequestsFor(src: string | null, locale: string): VideoRefinementRequests | null {
  const path = projectAssetPath(src, window.location.origin);
  if (!path) return null;
  const endpoint = `${path}/refinements?${new URLSearchParams({ locale })}`;
  return {
    async load(signal) {
      const response = await fetch(endpoint, { signal });
      if (!response.ok) throw await readApiResponseError(response, "load_failed");
      return savedVideoRefinementsSchema.parse(await response.json());
    },
    async save(saved) {
      const response = await fetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(saved),
      });
      if (response.status === 409) throw new VideoRefinementsConflictError();
      if (!response.ok) throw await readApiResponseError(response, "save_failed");
      return savedVideoRefinementsSchema.parse(await response.json());
    },
  };
}

/** The video workspace. The server finds the text in a frame and keeps what people want. */
export const ContentEditorWorkspaceVideo = observer(function ContentEditorWorkspaceVideo({
  segmentId,
  canAskAgent = false,
  ...props
}: Omit<
  ComponentProps<typeof ContentEditorVideoWorkspace>,
  "findFrameTextFor" | "refinementRequestsFor" | "describeRefusal" | "aiCost" | "agent"
> & {
  /** The string that is this video. */
  segmentId: string;
  /** Whether AI may be used for this project's words. */
  canAskAgent?: boolean;
}) {
  const agent = usePictureAgent({
    kind: "video",
    segmentId,
    targetLocale: props.targetLocale,
    isAllowed: canAskAgent && props.canEdit,
  });
  const describeRefusal = useAiRefusal();
  const aiCost = useAiActionCost("video", {
    enabled: props.canEdit && Boolean(props.onRegenerate),
  });
  return (
    <ContentEditorVideoWorkspace
      {...props}
      agent={agent}
      findFrameTextFor={findFrameTextFor}
      refinementRequestsFor={refinementRequestsFor}
      describeRefusal={describeRefusal}
      aiCost={aiCost}
    />
  );
});
