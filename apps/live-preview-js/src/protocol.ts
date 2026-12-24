/**
 * The messages between the Hyperlocalise content editor and a page that runs this SDK, and the
 * checks each one passes before it is used.
 *
 * Two messages cross between the windows: the page's `hello` and the editor's `connect`, which
 * carries a session token and a `MessagePort`. Everything else travels on that port. The editor
 * has its own copy of these rules (`live-preview-protocol.ts` in `apps/hyperlocalise-web`), and a
 * test there checks one against the other: change both together.
 */

export const CHANNEL = "hyperlocalise.live-preview";
export const PROTOCOL_VERSION = 1;

/** The most strings one page registers, and the most texts one message carries. */
export const MAX_STRINGS = 5_000;
export const MAX_KEY_LENGTH = 2_048;
export const MAX_TEXT_LENGTH = 100_000;
const MAX_TOKEN_LENGTH = 4_096;
const MAX_LOCALE_LENGTH = 35;
const MAX_ID_LENGTH = 32;

/** One string the page shows, and in how many places. */
export interface PageString {
  id: string;
  key: string;
  /** The file that holds the key, when the page names it. */
  sourcePath?: string;
  count: number;
}

/** What the layout check found for one string: how many of its places had each outcome. */
export interface LayoutCounts {
  fits: number;
  clipped: number;
  ellipsis: number;
  overflow: number;
  /** The page's own text does not fit there either. */
  existing: number;
  /** Hidden, rotated or otherwise not measurable. */
  unknown: number;
  /** The text is split by formatting, so the draft is not shown there. */
  unsupported: number;
}

export type RefusedReason = "unauthorized" | "unavailable";

export interface HelloMessage {
  channel: typeof CHANNEL;
  version: typeof PROTOCOL_VERSION;
  type: "hello";
  projectId: string;
}

export interface ConnectMessage {
  channel: typeof CHANNEL;
  version: typeof PROTOCOL_VERSION;
  type: "connect";
  projectId: string;
  token: string;
}

/** Page to editor, on the port. */
export type PageMessage =
  | { type: "ready" }
  | { type: "refused"; reason: RefusedReason }
  | { type: "strings"; strings: PageString[] }
  | { type: "layout"; revision: number; id: string; viewportWidth: number; counts: LayoutCounts }
  | { type: "bye" };

export interface TextsMessage {
  type: "texts";
  revision: number;
  locale: string;
  /** The string being edited, or `null` when the page does not show it. */
  activeId: string | null;
  /** Every text to show. A string that is left out gets the page's own text back. */
  texts: { id: string; text: string }[];
}

/** Editor to page, on the port. */
export type EditorMessage =
  | TextsMessage
  | { type: "renew"; token: string }
  | { type: "disconnect" };

type Fields = Record<string, unknown>;

/** The value as a plain object with exactly these fields, or `null`. */
function exactly(value: unknown, fields: readonly string[]): Fields | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const keys = Object.keys(value);
  if (keys.length !== fields.length || !fields.every((field) => keys.includes(field))) return null;
  return value as Fields;
}

function isText(value: unknown, max: number, min = 0): value is string {
  return typeof value === "string" && value.length >= min && value.length <= max;
}

export function parseConnectMessage(value: unknown): ConnectMessage | null {
  const message = exactly(value, ["channel", "version", "type", "projectId", "token"]);
  if (
    !message ||
    message.channel !== CHANNEL ||
    message.version !== PROTOCOL_VERSION ||
    message.type !== "connect" ||
    !isText(message.projectId, MAX_KEY_LENGTH, 1) ||
    !isText(message.token, MAX_TOKEN_LENGTH, 1)
  ) {
    return null;
  }
  return message as unknown as ConnectMessage;
}

export function parseEditorMessage(value: unknown): EditorMessage | null {
  const type = (value as Fields | null | undefined)?.type;
  switch (type) {
    case "disconnect":
      return exactly(value, ["type"]) ? { type } : null;
    case "renew": {
      const message = exactly(value, ["type", "token"]);
      return message && isText(message.token, MAX_TOKEN_LENGTH, 1)
        ? { type, token: message.token }
        : null;
    }
    case "texts":
      return parseTexts(value);
    default:
      return null;
  }
}

function parseTexts(value: unknown): TextsMessage | null {
  const message = exactly(value, ["type", "revision", "locale", "activeId", "texts"]);
  if (
    !message ||
    !Number.isSafeInteger(message.revision) ||
    !isText(message.locale, MAX_LOCALE_LENGTH) ||
    !(message.activeId === null || isText(message.activeId, MAX_ID_LENGTH, 1)) ||
    !Array.isArray(message.texts) ||
    message.texts.length > MAX_STRINGS
  ) {
    return null;
  }
  for (const entry of message.texts) {
    const text = exactly(entry, ["id", "text"]);
    if (!text || !isText(text.id, MAX_ID_LENGTH, 1) || !isText(text.text, MAX_TEXT_LENGTH)) {
      return null;
    }
  }
  return message as unknown as TextsMessage;
}
