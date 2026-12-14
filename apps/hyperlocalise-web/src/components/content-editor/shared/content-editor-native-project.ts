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
import {
  contentEditorFileFamilyHasStrings,
  resolveCatFileViewCapabilities,
} from "@/components/content-editor/workspace/content-editor-file-view-capabilities";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

export type ContentEditorProjectSource = "native" | "external_tms";

export function isExternalTmsContentEditorProject(input: {
  projectId: string;
  projectSource?: ContentEditorProjectSource | null;
}): boolean {
  return input.projectSource === "external_tms" || Boolean(parseProviderProjectId(input.projectId));
}

/** Native CAT is served by go-svc. Connected TMS CAT stays on Hono. */
export function canUseGoSvcCat(input: {
  projectId: string;
  projectSource?: ContentEditorProjectSource | null;
  externalResourceId?: string | null;
}): boolean {
  if (input.externalResourceId) {
    return false;
  }
  return !isExternalTmsContentEditorProject(input);
}

export function isNativeContentEditorProviderKind(
  providerKind: string | null | undefined,
): boolean {
  return providerKind == null || providerKind === "native";
}

export function isNativeContentEditorFile(
  file?: {
    provider?: { kind?: string | null } | null;
  } | null,
): boolean {
  return isNativeContentEditorProviderKind(file?.provider?.kind);
}

export function isContentEditorGroupingAvailable(
  file?: {
    provider?: { kind?: string | null } | null;
  } | null,
  sourcePath?: string | null,
): boolean {
  if (file == null || !isNativeContentEditorFile(file)) {
    return false;
  }

  return contentEditorFileFamilyHasStrings(
    resolveCatFileViewCapabilities({
      sourcePath,
      providerKind: file?.provider?.kind,
    }).family,
  );
}
