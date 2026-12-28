"use client";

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
import { useEffect, useRef, useState } from "react";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { copyButtonMessages as messages } from "./copy-button.messages";

const COPIED_RESET_MS = 2000;

/**
 * Copies text that is still being put together. Call it straight from the click: Safari and Firefox
 * let a page write to the clipboard only then, and hold the place until the text is there. Resolves
 * to false when the browser refuses, so the text can be offered for a second click. Rejects when
 * `text` does, and leaves the clipboard as it was.
 */
export async function copyWhenReady(text: Promise<string>): Promise<boolean> {
  if (typeof ClipboardItem !== "undefined" && typeof navigator.clipboard?.write === "function") {
    const blob = text.then((value) => new Blob([value], { type: "text/plain" }));
    // `text` itself is awaited below, so its failure is reported once.
    blob.catch(() => undefined);
    try {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
      return true;
    } catch {
      // Refused, an older browser that takes no promise, or `text` failed, which the next line throws.
    }
  }
  const value = await text;
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Copies text and tells people when the browser refuses. `copied` is true for a moment after a
 * copy, to show a tick. A menu closes before a tick can show, so say it where the menu was opened.
 * Use `CopyButton` for a button.
 */
export function useCopy() {
  const intl = useIntl();
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  /** Resolves to whether the text was copied. */
  async function copy(text: string): Promise<boolean> {
    window.clearTimeout(resetTimer.current);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setCopied(false);
      toast.error(intl.formatMessage(messages.copyFailed));
      return false;
    }
    setCopied(true);
    window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setCopied(false), COPIED_RESET_MS);
    return true;
  }

  return { copied, copy };
}
