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
"use client";

import { useState, type ReactNode } from "react";

import { useAction } from "@/hooks/use-action";
import { ConnectionDisconnectDialog } from "@/packages/integrations/browsing-integrations/disconnect-dialog";

type AskedConnection = { id: string; displayName: string };

/** Asks before a connection is removed, and shows in the question why that failed. */
export function useDisconnectQuestion({
  service,
  description,
  warning,
  onStart,
  onDisconnect,
  onDone,
}: {
  /** The button names it: "Disconnect Figma". */
  service: string;
  /** What stops working, and what stays. */
  description: ReactNode;
  /** What people need to connect again. */
  warning: ReactNode;
  onStart?: () => void;
  /** Rejects with the reason. An empty message means that the server gave none. */
  onDisconnect: (connectionId: string) => Promise<void>;
  onDone: () => void;
}) {
  const [asked, setAsked] = useState<AskedConnection | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const disconnect = useAction({
    onStart: () => {
      setError(null);
      onStart?.();
    },
    run: onDisconnect,
    onDone: () => {
      setAsked(null);
      onDone();
    },
    onFail: (_connectionId, reason) =>
      setError(reason instanceof Error ? reason : new Error("", { cause: reason })),
  });

  return {
    ask: setAsked,
    isPending: disconnect.isPending,
    dialog: (
      <ConnectionDisconnectDialog
        name={asked?.displayName ?? null}
        service={service}
        description={description}
        warning={warning}
        pending={disconnect.isPending}
        error={error}
        onClose={() => {
          setAsked(null);
          setError(null);
        }}
        onConfirm={() => {
          if (asked) disconnect.start(asked.id);
        }}
      />
    ),
  };
}
