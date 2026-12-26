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
import { matchesShortcut, registerShortcut } from "@ui-sdk/core/shortcuts";
import { isComposing } from "@ui-sdk/core";

import { activeKeys, isTypingTarget, splitAlternatives, splitSequence } from "./shortcut-keys";
import { shortcutStore, type ShortcutDefinition } from "./shortcut-store";

type Run = (event: KeyboardEvent) => void;

/** How long the second key of `g` then `i` can take. */
export const SEQUENCE_TIMEOUT_MS = 1500;

const MODIFIER_KEYS = ["Shift", "Control", "Alt", "Meta"];

/** The second keys that can follow each first key, newest last. */
const sequences = new Map<string, { key: string; run: Run }[]>();
const stopFirstKey = new Map<string, () => void>();
let cancelPending = () => {};

/** Waits for the second key, and keeps it from any shortcut that uses that key alone. */
function waitForSecondKey(first: string) {
  cancelPending();
  const onKeyDown = (event: KeyboardEvent) => {
    if (MODIFIER_KEYS.includes(event.key) || event.repeat) {
      return;
    }
    cancelPending();
    if (isComposing(event) || isTypingTarget(event.target)) {
      return;
    }
    const match = sequences.get(first)?.findLast(({ key }) => matchesShortcut(event, key));
    if (match) {
      event.preventDefault();
      event.stopImmediatePropagation();
      match.run(event);
    }
  };
  const timer = window.setTimeout(() => cancelPending(), SEQUENCE_TIMEOUT_MS);
  // A click or a focus change, such as opening a menu, means the next key is meant for that.
  const cancel = () => cancelPending();
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("pointerdown", cancel, true);
  window.addEventListener("focusin", cancel, true);
  cancelPending = () => {
    window.clearTimeout(timer);
    window.removeEventListener("pointerdown", cancel, true);
    window.removeEventListener("focusin", cancel, true);
    window.removeEventListener("keydown", onKeyDown, true);
    cancelPending = () => {};
  };
}

function bindSequence(first: string, key: string, run: Run): () => void {
  const entry = { key, run };
  const entries = sequences.get(first) ?? [];
  entries.push(entry);
  sequences.set(first, entries);
  if (!stopFirstKey.has(first)) {
    // Through ui-sdk, so a sequence never starts from a field, a menu or behind a dialog.
    stopFirstKey.set(
      first,
      registerShortcut(first, () => waitForSecondKey(first), {
        when: () => shortcutStore.singleKeysEnabled,
      }),
    );
  }
  return () => {
    entries.splice(entries.indexOf(entry), 1);
    if (entries.length === 0) {
      cancelPending();
      stopFirstKey.get(first)?.();
      stopFirstKey.delete(first);
      sequences.delete(first);
    }
  };
}

/** Runs a shortcut on its keys until the returned function is called. */
export function bindShortcut(
  { keys, allowInInput, repeat }: Pick<ShortcutDefinition, "keys" | "allowInInput" | "repeat">,
  run: Run,
): () => void {
  const alternatives = splitAlternatives(keys).map(splitSequence);
  const chords = alternatives.filter((presses) => presses.length === 1).join(" ");
  const stops = alternatives
    .filter((presses) => presses.length > 1)
    .map(([first, second]) => bindSequence(first!, second!, run));
  if (chords) {
    stops.push(
      registerShortcut(() => activeKeys(chords, shortcutStore.singleKeysEnabled), run, {
        allowInInput,
        repeat,
      }),
    );
  }
  return () => stops.forEach((stop) => stop());
}
