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
import JSZip from "jszip";

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import type { ProjectCaptureUnresolvedKey } from "@/lib/visual-context/project-captures.types";
import type {
  ProjectCapture,
  ProjectCaptureProblem,
  ProjectCaptureSource,
  ProjectCaptureViewport,
} from "@/packages/screenshots/describing-screenshots/capture";

/**
 * Manual import of portable HTML preview bundles (`.hlpreview.zip`), such as the CLI's
 * Storybook output. The browser reads only the manifest, to name the capture and its
 * nodes; go-svc validates and sanitizes the whole bundle when the upload is finalized.
 */

/** go-svc's limit for an HTML bundle (`visualContextAssetMaxHTMLBytes`). */
export const PREVIEW_BUNDLE_MAX_BYTES = 25 * 1024 * 1024;

/** The source instance of a capture uploaded by hand, when no capture matches it. */
export const MANUAL_CAPTURE_SOURCE_INSTANCE = "manual";

const DEFAULT_VARIANT = "default";
const BUNDLE_SOURCE_TYPES: Record<string, ProjectCaptureSource> = {
  storybook: "storybook",
  html: "upload",
  figma: "figma",
  extension: "extension",
};
// The browser sets these from the body and URL; fetch rejects or ignores them.
const BROWSER_MANAGED_HEADERS = new Set(["content-length", "host"]);

export type PreviewBundleManifest = {
  source: { type: string; screenId: string; title?: string; variant?: string };
  locale: string;
  /** The captured page's writing direction. */
  direction?: "ltr" | "rtl";
  viewport: ProjectCaptureViewport;
  /** Path of the fallback screenshot in the archive. */
  screenshot?: string;
  nodes: { id: string; key: string; sourcePath?: string }[];
  capturedAt?: string;
};

/** What a capture is identified by, apart from its branch and source instance. */
export type PreviewBundleIdentity = {
  screenId: string;
  locale: string;
  viewport: ProjectCaptureViewport;
  variant: string;
};

export type PreviewBundleReadError =
  | { code: "too_large" }
  | { code: "not_a_bundle" }
  | { code: "manifest_invalid" };

export type PreviewBundleUploadError =
  | PreviewBundleReadError
  | { code: "capture_mismatch" }
  | { code: "bundle_invalid"; problems: ProjectCaptureProblem[] };

export type PreviewBundleUploadResult = {
  captureId: string;
  revisionId: string;
  unresolved: ProjectCaptureUnresolvedKey[];
  warnings: ProjectCaptureProblem[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

/** Checks the fields the upload needs. go-svc checks the rest. */
export function parsePreviewBundleManifest(raw: unknown): PreviewBundleManifest | null {
  if (!isRecord(raw) || !isRecord(raw.source) || !isRecord(raw.viewport)) return null;
  const { source, viewport } = raw;
  if (typeof source.type !== "string" || typeof source.screenId !== "string") return null;
  if (!source.screenId.trim() || typeof raw.locale !== "string" || !raw.locale.trim()) return null;
  if (!isPositiveInteger(viewport.width) || !isPositiveInteger(viewport.height)) return null;
  if (!Array.isArray(raw.nodes)) return null;
  const nodes: PreviewBundleManifest["nodes"] = [];
  for (const node of raw.nodes) {
    if (!isRecord(node) || typeof node.id !== "string" || typeof node.key !== "string") {
      return null;
    }
    nodes.push({
      id: node.id,
      key: node.key,
      ...(typeof node.sourcePath === "string" && node.sourcePath
        ? { sourcePath: node.sourcePath }
        : {}),
    });
  }
  return {
    source: {
      type: source.type,
      screenId: source.screenId.trim(),
      ...(typeof source.title === "string" && source.title ? { title: source.title } : {}),
      ...(typeof source.variant === "string" && source.variant ? { variant: source.variant } : {}),
    },
    locale: raw.locale.trim(),
    ...(raw.direction === "ltr" || raw.direction === "rtl" ? { direction: raw.direction } : {}),
    viewport: { width: viewport.width, height: viewport.height },
    ...(typeof raw.screenshot === "string" && raw.screenshot ? { screenshot: raw.screenshot } : {}),
    nodes,
    ...(typeof raw.capturedAt === "string" ? { capturedAt: raw.capturedAt } : {}),
  };
}

export async function readPreviewBundleManifest(
  file: Blob,
): Promise<Result<PreviewBundleManifest, PreviewBundleReadError>> {
  if (file.size > PREVIEW_BUNDLE_MAX_BYTES) return err({ code: "too_large" });
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    return err({ code: "not_a_bundle" });
  }
  const entry = zip.file("manifest.json");
  if (!entry) return err({ code: "not_a_bundle" });
  let raw: unknown;
  try {
    raw = JSON.parse(await entry.async("string"));
  } catch {
    return err({ code: "manifest_invalid" });
  }
  const manifest = parsePreviewBundleManifest(raw);
  return manifest ? ok(manifest) : err({ code: "manifest_invalid" });
}

export function previewBundleIdentity(manifest: PreviewBundleManifest): PreviewBundleIdentity {
  return {
    screenId: manifest.source.screenId,
    locale: manifest.locale,
    viewport: manifest.viewport,
    variant: manifest.source.variant?.trim() || DEFAULT_VARIANT,
  };
}

export function captureMatchesIdentity(capture: ProjectCapture, identity: PreviewBundleIdentity) {
  return (
    capture.screenId === identity.screenId &&
    capture.locale === identity.locale &&
    capture.viewport.width === identity.viewport.width &&
    capture.viewport.height === identity.viewport.height &&
    capture.variant === identity.variant
  );
}

/**
 * Picks the source instance so a re-import updates the capture it came from instead of
 * adding a second one: the instance of the one listed capture with the same screen,
 * locale, viewport and variant. With none, or several from different sources, the bundle
 * becomes a manual capture.
 */
export function previewBundleSourceInstance(
  identity: PreviewBundleIdentity,
  captures: ProjectCapture[],
): string {
  const instances = new Set(
    captures
      .filter((capture) => captureMatchesIdentity(capture, identity))
      .map((capture) => capture.sourceInstance),
  );
  if (instances.size === 1) return [...instances][0] ?? MANUAL_CAPTURE_SOURCE_INSTANCE;
  return MANUAL_CAPTURE_SOURCE_INSTANCE;
}

export function previewBundleCaptureSource(manifest: PreviewBundleManifest): ProjectCaptureSource {
  return BUNDLE_SOURCE_TYPES[manifest.source.type] ?? "upload";
}

export async function sha256Hex(file: Blob) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function putSignedUpload(
  upload: { url: string; method: string; headers: Record<string, string[]> },
  file: Blob,
  signal?: AbortSignal,
) {
  const headers = new Headers();
  for (const [name, values] of Object.entries(upload.headers)) {
    if (!BROWSER_MANAGED_HEADERS.has(name.toLowerCase())) {
      headers.set(name, values.join(","));
    }
  }
  const uploaded = await fetch(upload.url, { method: upload.method, headers, body: file, signal });
  if (!uploaded.ok) throw new Error("Failed to upload the capture");
}

/** The problems go-svc lists when it refuses an upload with `code`; null for another error. */
export function refusedUploadProblems(
  error: unknown,
  code: string,
): ProjectCaptureProblem[] | null {
  if (!(error instanceof GoSvcClientError) || error.code !== code) {
    return null;
  }
  const details = error.details;
  if (!isRecord(details) || !Array.isArray(details.problems)) return [];
  return details.problems.filter(
    (problem): problem is ProjectCaptureProblem =>
      isRecord(problem) && typeof problem.code === "string" && typeof problem.message === "string",
  );
}

/**
 * Uploads one bundle to the branch. With `replace`, the bundle must show the same screen,
 * locale, viewport and variant as that capture and becomes its next revision. Otherwise it
 * updates the branch's capture it matches, or adds a manual capture.
 */
export async function uploadPreviewBundle(input: {
  client: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  file: File;
  /**
   * The branch's captures of a screen, to find the one the bundle updates. Ask the server
   * for them: the page's list can be filtered or cut short.
   */
  findCaptures: (screenId: string, signal?: AbortSignal) => Promise<ProjectCapture[]>;
  replace?: ProjectCapture;
  /** Version branch. Omitted is main. */
  branch?: string;
  signal?: AbortSignal;
}): Promise<Result<PreviewBundleUploadResult, PreviewBundleUploadError>> {
  const read = await readPreviewBundleManifest(input.file);
  if (isErr(read)) return read;
  const manifest = read.value;
  const identity = previewBundleIdentity(manifest);
  if (input.replace && !captureMatchesIdentity(input.replace, identity)) {
    return err({ code: "capture_mismatch" });
  }
  const sourceInstance =
    input.replace?.sourceInstance ??
    previewBundleSourceInstance(
      identity,
      await input.findCaptures(identity.screenId, input.signal),
    );
  const registered = await input.client.cat.registerVisualContextRevision(
    input.organizationSlug,
    input.projectId,
    {
      source: previewBundleCaptureSource(manifest),
      sourceInstance,
      screenId: identity.screenId,
      locale: identity.locale,
      viewport: identity.viewport,
      variant: identity.variant,
      ...(manifest.source.title ? { title: manifest.source.title } : {}),
      asset: {
        mediaType: "html",
        contentType: "application/zip",
        contentSha256: await sha256Hex(input.file),
        byteSize: input.file.size,
      },
      occurrences: manifest.nodes.map((node) => ({
        key: node.key,
        nodeId: node.id,
        ...(node.sourcePath ? { sourcePath: node.sourcePath } : {}),
      })),
    },
    input.branch ? { branch: input.branch } : {},
    { signal: input.signal },
  );
  const base = {
    captureId: registered.capture.id,
    revisionId: registered.revision.id,
    unresolved: registered.unresolved,
  };
  // The same bytes were uploaded before and are already live.
  if (registered.revision.status === "ready") return ok({ ...base, warnings: [] });
  if (registered.upload) await putSignedUpload(registered.upload, input.file, input.signal);
  try {
    const finalized = await input.client.cat.finalizeVisualContextRevision(
      input.organizationSlug,
      input.projectId,
      registered.revision.id,
      { signal: input.signal },
    );
    return ok({ ...base, warnings: finalized.warnings ?? [] });
  } catch (error) {
    const problems = refusedUploadProblems(error, "visual_context_bundle_invalid");
    if (problems) return err({ code: "bundle_invalid", problems });
    throw error;
  }
}
