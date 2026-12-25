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
 * Copies text and tells people when the browser refuses. `copied` is true for a moment after a
 * copy, to show a tick. A menu closes before a tick can show, so pass `successToast` there.
 * Use `CopyButton` for a button.
 */
export function useCopy({ successToast }: { successToast?: string } = {}) {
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
    // oxlint-disable-next-line hyperlocalise/no-success-toast -- The menu that copied is closed by now.
    if (successToast) toast.success(successToast);
    return true;
  }

  return { copied, copy };
}
