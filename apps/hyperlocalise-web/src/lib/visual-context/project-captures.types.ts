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

/** Who produced a capture. Mirrors `project_visual_context_captures.source`. */
export type ProjectCaptureSource = "storybook" | "upload" | "figma" | "extension" | "api";

export type ProjectCaptureMediaType = "image" | "html" | "video";

export type ProjectCaptureViewport = { width: number; height: number };

/** One problem go-svc found in a preview bundle (`internal/previewbundle`). */
export type ProjectCaptureProblem = { code: string; path?: string; message: string };

export type ProjectCaptureRevisionSummary = {
  id: string;
  revision: number;
  mediaType: ProjectCaptureMediaType;
  /** When the producer took the capture, from the bundle manifest. */
  capturedAt: string | null;
  uploadedAt: string;
  digest: string | null;
  mappedKeyCount: number;
  occurrenceCount: number;
  nodeCount: number;
  /** HTML nodes no string is bound to. */
  unresolvedCount: number;
  thumbnailUrl: string | null;
};

export type ProjectCaptureFailure = {
  revisionId: string;
  revision: number;
  attemptedAt: string;
  problems: ProjectCaptureProblem[];
};

/** A capture: one screen at one viewport, locale and variant, on one branch. */
export type ProjectCapture = {
  id: string;
  source: ProjectCaptureSource;
  sourceInstance: string;
  screenId: string;
  locale: string;
  viewport: ProjectCaptureViewport;
  variant: string;
  title: string | null;
  /** The version branch it belongs to; null on main. */
  branchName: string | null;
  /** A main capture listed on a version branch. */
  inherited: boolean;
  createdAt: string;
  updatedAt: string;
  latest: ProjectCaptureRevisionSummary | null;
  failure: ProjectCaptureFailure | null;
};

export type ProjectCaptureListResponse = {
  captures: ProjectCapture[];
  truncated: boolean;
  canManage: boolean;
};

export type ProjectCaptureListQuery = {
  branch?: string;
  q?: string;
  /** An exact screen ID, unlike `q`. */
  screenId?: string;
  source?: ProjectCaptureSource;
};

export type ProjectCaptureNodeString = {
  translationKeyId: string;
  key: string;
  sourcePath: string | null;
  sourceText: string;
};

/**
 * `unbound`: one string has the key but nobody bound it. `ambiguous`: several do.
 * `not_found`: none does on the capture's branch.
 */
export type ProjectCaptureNodeStatus = "bound" | "unbound" | "ambiguous" | "not_found";

export type ProjectCaptureNode = {
  nodeId: string;
  key: string;
  sourcePath: string | null;
  status: ProjectCaptureNodeStatus;
  binding: ProjectCaptureNodeString | null;
  candidates: ProjectCaptureNodeString[];
};

export type ProjectCaptureBindingsResponse = {
  revision: { id: string; captureId: string; revision: number; branchName: string };
  nodes: ProjectCaptureNode[];
  canManage: boolean;
};

export type ProjectCaptureRegisterBody = {
  source: ProjectCaptureSource;
  sourceInstance: string;
  screenId: string;
  locale: string;
  viewport: ProjectCaptureViewport;
  variant?: string;
  title?: string;
  asset: {
    mediaType: ProjectCaptureMediaType;
    contentType: string;
    contentSha256: string;
    byteSize: number;
  };
  occurrences: { key: string; sourcePath?: string; nodeId: string }[];
};

export type ProjectCaptureUnresolvedKey = {
  index: number;
  key: string;
  sourcePath: string | null;
  reason: "not_found" | "ambiguous";
  sourcePaths?: string[];
};

export type ProjectCaptureRegisterResponse = {
  capture: { id: string; screenId: string; title: string | null };
  revision: { id: string; revision: number; status: "upload_pending" | "ready" };
  unresolved: ProjectCaptureUnresolvedKey[];
  upload?: { url: string; method: string; headers: Record<string, string[]>; expiresAt: string };
};

export type ProjectCaptureFinalizeResponse = {
  revision: { id: string; status: "ready"; digest?: string };
  warnings?: ProjectCaptureProblem[];
};

/** A ready HTML revision, as `GET …/captures/revisions/{id}/preview` returns it. */
export type ProjectCapturePreview = {
  revisionId: string;
  captureId: string;
  revision: number;
  digest: string;
  /** The bundle's manifest; read it with `parsePreviewBundleManifest`. */
  manifest: unknown;
  /** Short-lived signed URL to the sanitized bundle. */
  bundleUrl: string;
};

export type ProjectCapturePreviewResponse = { preview: ProjectCapturePreview };
