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
import { useAction } from "@/hooks/use-action";
import { useHyperlabFailure } from "@/packages/hyperlab/explaining-failures/use-hyperlab-failure";

import { trafficTabMessages } from "../changing-traffic/traffic-tab.messages";

type VariantChange = {
  send: () => Promise<unknown>;
  /** Says what worked. Runs once the page has the new values. */
  onDone?: () => void;
};

/**
 * Runs one change to a variant and loads the experiment again. A refused change says why, such as a
 * running experiment that would lose its only live pack.
 */
export function useVariantChange(onReload: () => Promise<unknown>) {
  const failure = useHyperlabFailure();
  const change = useAction({
    onStart: failure.clear,
    run: ({ send }: VariantChange) => send(),
    onDone: async (_result, { onDone }) => {
      await onReload();
      onDone?.();
    },
    onFail: (_input, error) => failure.show(trafficTabMessages.changeFailed, error),
  });
  return { change, failure };
}
