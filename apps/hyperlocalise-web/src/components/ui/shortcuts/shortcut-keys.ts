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
 * Keys are written the way ui-sdk reads them: `"mod+k"`, with a space between two ways to run the
 * same action (`"mod+/ ?"`). `>` joins two keys pressed one after the other: `"g>i"`.
 */
const SEQUENCE = ">";

const MAC_CAPS: Record<string, string> = {
  mod: "⌘",
  shift: "⇧",
  alt: "⌥",
  enter: "↵",
  backspace: "⌫",
  delete: "⌫",
};

const OTHER_CAPS: Record<string, string> = {
  mod: "Ctrl",
  shift: "Shift",
  alt: "Alt",
  enter: "Enter",
  backspace: "Backspace",
  delete: "Delete",
};

const SHARED_CAPS: Record<string, string> = {
  esc: "Esc",
  escape: "Esc",
  left: "←",
  right: "→",
  up: "↑",
  down: "↓",
  arrowleft: "←",
  arrowright: "→",
  arrowup: "↑",
  arrowdown: "↓",
};

/** The label on each key cap, such as `["⌘", "S"]`. */
export function formatKeyCaps(tokens: readonly string[], isMac: boolean): string[] {
  const caps = isMac ? MAC_CAPS : OTHER_CAPS;
  return tokens.map((token) => {
    const name = token.toLowerCase();
    return caps[name] ?? SHARED_CAPS[name] ?? (token.length === 1 ? token.toUpperCase() : token);
  });
}

/** Each way to run a shortcut, as the presses it takes, as the caps of each press. */
export function shortcutCaps(keys: string, isMac: boolean): string[][][] {
  return splitAlternatives(keys).map((alternative) =>
    splitSequence(alternative).map((press) => formatKeyCaps(press.split("+"), isMac)),
  );
}

/** One press as text: `⌘S` on Apple keyboards and `Ctrl+S` elsewhere. */
export function joinKeyCaps(caps: readonly string[], isMac: boolean): string {
  return caps.join(isMac ? "" : "+");
}

export function splitAlternatives(keys: string): string[] {
  return keys.split(" ").filter(Boolean);
}

export function splitSequence(alternative: string): string[] {
  return alternative.split(SEQUENCE);
}

/**
 * True for keys that speech input or a stray press can set off: a character with no Ctrl, Cmd or
 * Alt. WCAG 2.1.4 asks for a way to turn these off.
 */
export function isSingleKey(alternative: string): boolean {
  return splitSequence(alternative).some((press) => {
    const tokens = press.toLowerCase().split("+");
    const key = tokens.at(-1) ?? "";
    return (
      key.length === 1 &&
      !tokens.slice(0, -1).some((token) => ["mod", "ctrl", "meta", "alt"].includes(token))
    );
  });
}

/** The keys that work now, or an empty string when none do. */
export function activeKeys(keys: string, singleKeysEnabled: boolean): string {
  return singleKeysEnabled
    ? keys
    : splitAlternatives(keys)
        .filter((alternative) => !isSingleKey(alternative))
        .join(" ");
}

/** Fields and editors keep keys that type a character. */
export function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
  );
}
