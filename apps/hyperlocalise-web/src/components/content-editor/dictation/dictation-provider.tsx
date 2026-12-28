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
import { useMemo, type ReactNode } from "react";

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import {
  DictationContext,
  type Transcribe,
} from "@/packages/content-editor/dictating-translations/dictation";

async function toBase64(audio: Blob) {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error("The recording can't be read"));
    reader.readAsDataURL(audio);
  });
  return dataUrl.slice(dataUrl.indexOf(",") + 1);
}

/** Lets people dictate translations of a project's own files. Without a client nobody can. */
export function DictationProvider({
  client,
  organizationSlug,
  projectId,
  sourcePath,
  children,
}: {
  client: GoSvcClient | null | undefined;
  organizationSlug: string;
  projectId: string;
  /** The open file, for a string that doesn't name its own. */
  sourcePath: string;
  children: ReactNode;
}) {
  const transcribe = useMemo<Transcribe | null>(
    () =>
      client
        ? async ({ audio, signal, ...request }) => {
            const body = {
              sourcePath: request.sourcePath?.trim() || sourcePath,
              targetLocale: request.targetLocale,
              audio: await toBase64(audio),
              phrases: request.phrases,
            };
            const { text } = await withGoSvcErrorReason(
              client.cat.dictate(organizationSlug, projectId, body, { signal }),
            );
            return text;
          }
        : null,
    [client, organizationSlug, projectId, sourcePath],
  );
  return <DictationContext value={transcribe}>{children}</DictationContext>;
}
