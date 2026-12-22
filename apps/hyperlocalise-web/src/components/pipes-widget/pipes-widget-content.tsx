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
import { useQueryClient } from "@tanstack/react-query";
import { Pipes, WorkOsWidgets } from "@workos-inc/widgets";

import type { PipesProviderSlug } from "@/lib/pipes/providers";

import "./pipes-widget.generated.css";

export type PipesWidgetProps = {
  provider: PipesProviderSlug;
  /** Resolves the signed-in member's access token. The widget shows an error if it rejects. */
  authToken: () => Promise<string>;
};

/** Import `PipesWidget` instead, which loads this module and its styles only when shown. */
export function PipesWidgetContent({ provider, authToken }: PipesWidgetProps) {
  const queryClient = useQueryClient();

  return (
    <WorkOsWidgets queryClient={queryClient}>
      <Pipes authToken={authToken} filter={{ slugs: [provider] }} />
    </WorkOsWidgets>
  );
}
