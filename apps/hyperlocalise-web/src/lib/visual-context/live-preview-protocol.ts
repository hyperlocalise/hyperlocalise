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
/**
 * The messages between the content editor and a staging page that runs the live preview SDK, and
 * the checks each one passes before it is used. The SDK (`apps/live-preview-js/src/protocol.ts`)
 * has its own copy, because customers install it: change both together. The test checks one
 * against the other.
 */

export const LIVE_PREVIEW_CHANNEL = "hyperlocalise.live-preview";
export const LIVE_PREVIEW_VERSION = 1;

const MAX_STRINGS = 5_000;
const MAX_KEY_LENGTH = 2_048;
export const LIVE_PREVIEW_MAX_TEXT_LENGTH = 100_000;
const MAX_ID_LENGTH = 32;

/** One string the page shows, and in how many places. */
export type LivePreviewString = { id: string; key: string; sourcePath?: string; count: number };

const LAYOUT_COUNTS = [
  "fits",
  "clipped",
  "ellipsis",
  "overflow",
  "existing",
  "unknown",
  "unsupported",
] as const;

/** How many of a string's places had each outcome. See the SDK's `LayoutCounts`. */
export type LivePreviewLayoutCounts = Record<(typeof LAYOUT_COUNTS)[number], number>;

export type LivePreviewHello = { projectId: string; version: number };

export type LivePreviewConnectMessage = {
  channel: typeof LIVE_PREVIEW_CHANNEL;
  version: typeof LIVE_PREVIEW_VERSION;
  type: "connect";
  projectId: string;
  token: string;
};

export type LivePreviewLayoutMessage = {
  type: "layout";
  revision: number;
  id: string;
  viewportWidth: number;
  counts: LivePreviewLayoutCounts;
};

/** Page to editor, on the port. */
export type LivePreviewPageMessage =
  | { type: "ready" }
  | { type: "refused"; reason: "unauthorized" | "unavailable" }
  | { type: "strings"; strings: LivePreviewString[] }
  | LivePreviewLayoutMessage
  | { type: "bye" };

/** Editor to page, on the port. */
export type LivePreviewEditorMessage =
  | {
      type: "texts";
      revision: number;
      locale: string;
      activeId: string | null;
      texts: { id: string; text: string }[];
    }
  | { type: "renew"; token: string }
  | { type: "disconnect" };

type Fields = Record<string, unknown>;

/** The value as an object with exactly these fields, or `null`. */
function exactly(value: unknown, fields: readonly string[]): Fields | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const keys = Object.keys(value);
  if (keys.length !== fields.length || !fields.every((field) => keys.includes(field))) return null;
  return value as Fields;
}

function isText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= max;
}

function isCount(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

/** The page's first message. It may name a version this editor does not speak. */
export function parseLivePreviewHello(value: unknown): LivePreviewHello | null {
  const message = exactly(value, ["channel", "version", "type", "projectId"]);
  if (
    message?.channel !== LIVE_PREVIEW_CHANNEL ||
    message.type !== "hello" ||
    !isCount(message.version) ||
    !isText(message.projectId, MAX_KEY_LENGTH)
  ) {
    return null;
  }
  return { projectId: message.projectId, version: message.version };
}

export function parseLivePreviewPageMessage(value: unknown): LivePreviewPageMessage | null {
  const type = (value as Fields | null | undefined)?.type;
  switch (type) {
    case "ready":
    case "bye":
      return exactly(value, ["type"]) ? { type } : null;
    case "refused": {
      const reason = exactly(value, ["type", "reason"])?.reason;
      return reason === "unauthorized" || reason === "unavailable" ? { type, reason } : null;
    }
    case "strings":
      return parseStrings(value);
    case "layout":
      return parseLayout(value);
    default:
      return null;
  }
}

function parseStrings(value: unknown): LivePreviewPageMessage | null {
  const message = exactly(value, ["type", "strings"]);
  if (!message || !Array.isArray(message.strings) || message.strings.length > MAX_STRINGS) {
    return null;
  }
  const strings: LivePreviewString[] = [];
  for (const entry of message.strings) {
    const named = (entry as Fields | null)?.sourcePath !== undefined;
    const string = exactly(entry, ["id", "key", "count", ...(named ? ["sourcePath"] : [])]);
    if (
      !string ||
      !isText(string.id, MAX_ID_LENGTH) ||
      !isText(string.key, MAX_KEY_LENGTH) ||
      !isCount(string.count) ||
      (named && !isText(string.sourcePath, MAX_KEY_LENGTH))
    ) {
      return null;
    }
    strings.push(string as LivePreviewString);
  }
  return { type: "strings", strings };
}

function parseLayout(value: unknown): LivePreviewPageMessage | null {
  const message = exactly(value, ["type", "revision", "id", "viewportWidth", "counts"]);
  const counts = exactly(message?.counts, LAYOUT_COUNTS);
  if (
    !message ||
    !counts ||
    !isCount(message.revision) ||
    !isText(message.id, MAX_ID_LENGTH) ||
    !isCount(message.viewportWidth) ||
    !LAYOUT_COUNTS.every((name) => isCount(counts[name]))
  ) {
    return null;
  }
  return message as LivePreviewLayoutMessage;
}
