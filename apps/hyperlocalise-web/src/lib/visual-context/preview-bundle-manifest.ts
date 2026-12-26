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
import type { ProjectCaptureViewport } from "@/packages/screenshots/describing-screenshots/capture";

/** go-svc's limit for an HTML bundle (`visualContextAssetMaxHTMLBytes`). */
export const PREVIEW_BUNDLE_MAX_BYTES = 25 * 1024 * 1024;

/** What a portable HTML preview bundle says about the page in it. */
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

/** Whether parsed JSON is an object with fields. */
export function isRecord(value: unknown): value is Record<string, unknown> {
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
