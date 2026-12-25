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
import type { MarkdownImages } from "@/packages/documents/editing-markdown/markdown-editor.types";

/** Stores images added to a markdown editor in the organization's files. */
export function organizationImages({
  organizationSlug,
  projectId,
}: {
  organizationSlug: string;
  projectId?: string | null;
}): MarkdownImages {
  return {
    upload: async (file) => {
      const formData = new FormData();
      formData.set("file", file);
      if (projectId) {
        formData.set("projectId", projectId);
      }

      const response = await fetch(`/api/orgs/${encodeURIComponent(organizationSlug)}/files`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(
          body?.error === "file_upload_too_large"
            ? "image_too_large"
            : (body?.error ?? "image_upload_failed"),
        );
      }

      const body = (await response.json()) as { file: { url: string } };
      return { url: body.file.url };
    },
  };
}
