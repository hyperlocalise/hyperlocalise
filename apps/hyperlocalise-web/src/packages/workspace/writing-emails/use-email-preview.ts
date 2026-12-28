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
import { useEffect, useState } from "react";

import type { EmailDraft, EmailLayout, EmailPreview } from "./emails";

/** Wait for a pause in typing before the email is made again. */
const PREVIEW_DELAY_MS = 300;

export type LoadEmailPreview = (
  draft: EmailDraft,
  layout: EmailLayout,
  signal: AbortSignal,
) => Promise<EmailPreview>;

/** The last preview stays while the next one loads, and while `paused`. */
export function useEmailPreview({
  load,
  draft: { type, locale, subject, message },
  layout,
  paused,
}: {
  load: LoadEmailPreview;
  draft: EmailDraft;
  layout: EmailLayout;
  /** The draft is too long, so the server would refuse it. */
  paused: boolean;
}) {
  const [preview, setPreview] = useState<EmailPreview | null>(null);
  const [isError, setIsError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const isFirst = preview === null;

  useEffect(() => {
    if (paused) return;
    const request = new AbortController();
    const timer = window.setTimeout(
      () => {
        load({ type, locale, subject, message }, layout, request.signal).then(
          (next) => {
            if (request.signal.aborted) return;
            setPreview(next);
            setIsError(false);
          },
          () => {
            if (!request.signal.aborted) setIsError(true);
          },
        );
      },
      isFirst ? 0 : PREVIEW_DELAY_MS,
    );
    return () => {
      window.clearTimeout(timer);
      request.abort();
    };
    // Having a first preview is no reason to load it again.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [load, type, locale, subject, message, layout, paused, attempt]);

  return { preview, isError, retry: () => setAttempt((count) => count + 1) };
}
