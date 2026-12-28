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
import type {
  ProjectCaptureSource,
  ProjectCaptureMediaType,
  ProjectCaptureViewport,
  ProjectCaptureProblem,
  ProjectCapture,
  ProjectCaptureNode,
  ProjectCaptureVideoRange,
  ProjectCaptureVideo,
  ProjectCaptureVideoScan,
  ProjectCaptureVideoSuggestion,
} from "@/packages/screenshots/describing-screenshots/capture";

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
    /** Videos only, and required for them. */
    durationMs?: number;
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

export type ProjectCaptureVideoResponse = { video: ProjectCaptureVideo; canManage: boolean };

/** When one distinct frame of a recording is on screen. Frames follow each other in time. */
export type ProjectCaptureScanFrame = { startMs: number; endMs: number; byteSize: number };

export type ProjectCaptureVideoScanCreateResponse = {
  scan: ProjectCaptureVideoScan;
  upload: NonNullable<ProjectCaptureRegisterResponse["upload"]>;
};

export type ProjectCaptureVideoDecisionResponse = {
  ranges: ProjectCaptureVideoRange[];
  suggestions: ProjectCaptureVideoSuggestion[];
};
