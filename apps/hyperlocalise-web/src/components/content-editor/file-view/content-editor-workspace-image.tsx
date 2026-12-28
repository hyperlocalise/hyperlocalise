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
import { readApiResponseError } from "@/lib/api-error";
import { imageTextLayersSchema } from "@/lib/projects/files/image-text-layers";
import {
  ImageTextConflictError,
  type ImageTextRequests,
} from "@/packages/content-editor/editing-images/image-text-requests";
import { ContentEditorImageWorkspace } from "@/packages/content-editor/editing-images/image-workspace";
import { projectAssetPath } from "./content-editor-project-asset-path";
import { useAiActionCost } from "@/components/ai-cost/use-ai-action-cost";
import { useAiRefusal } from "./use-ai-refusal";
import { usePictureAgent } from "./use-picture-agent";

export function imageTextLayersEndpoint(src: string | null): string | null {
  const path = projectAssetPath(src, window.location.origin);
  return path ? `${path}/text-layers` : null;
}

function imageTextRequestsFor(src: string | null): ImageTextRequests | null {
  const endpoint = imageTextLayersEndpoint(src);
  if (!endpoint) return null;
  async function change(init: RequestInit) {
    const response = await fetch(endpoint!, init);
    if (response.status === 409) throw new ImageTextConflictError();
    if (!response.ok) throw await readApiResponseError(response, "request");
    const body = await response.json();
    return imageTextLayersSchema.parse(body.textLayers);
  }
  return {
    async load(signal) {
      const response = await fetch(endpoint, { signal });
      if (!response.ok) throw new Error("load");
      const body = await response.json();
      return body.textLayers === null ? null : imageTextLayersSchema.parse(body.textLayers);
    },
    extract: (signal) => change({ method: "POST", signal }),
    save: (layers, signal) =>
      change({
        method: "PATCH",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(layers),
      }),
  };
}

/** The image workspace, with the text of project images kept on the server. */
export const ContentEditorWorkspaceImage = observer(function ContentEditorWorkspaceImage({
  segmentId,
  canAskAgent = false,
  ...props
}: Omit<
  ComponentProps<typeof ContentEditorImageWorkspace>,
  "textRequestsFor" | "describeRefusal" | "aiCost" | "agent"
> & {
  /** The string that is this image. */
  segmentId: string;
  /** Whether AI may be used for this project's words. */
  canAskAgent?: boolean;
}) {
  const agent = usePictureAgent({
    kind: "image",
    segmentId,
    targetLocale: props.targetLocale,
    isAllowed: canAskAgent && props.canEdit,
  });
  const describeRefusal = useAiRefusal();
  const aiCost = useAiActionCost("image", {
    enabled: props.canEdit && Boolean(props.onRegenerate),
  });
  return (
    <ContentEditorImageWorkspace
      {...props}
      agent={agent}
      textRequestsFor={imageTextRequestsFor}
      describeRefusal={describeRefusal}
      aiCost={aiCost}
    />
  );
});
