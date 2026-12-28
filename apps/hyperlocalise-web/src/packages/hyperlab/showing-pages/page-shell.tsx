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
import type { ReactNode } from "react";

import { Rows } from "@/components/ui/layout/rows";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";

export function HyperlabPageShell({
  testId,
  title,
  controls,
  actions,
  isDetail = false,
  children,
}: {
  /** Marks the page for browser tests, such as `page-hyperlab-experiments`. */
  testId: string;
  title: string;
  /** Badges and side actions, see `PageHeader`. */
  controls?: ReactNode;
  actions?: ReactNode;
  /** A page of one experiment, flag or audience, with its name as a title. */
  isDetail?: boolean;
  children: ReactNode;
}) {
  return (
    <PageShell data-testid={testId}>
      <Rows spacing="3u">
        {isDetail ? (
          <PageHeader
            titleVisibility="visible"
            title={title}
            controls={controls}
            actions={actions}
          />
        ) : (
          <PageHeader title={title} controls={controls} actions={actions} />
        )}
        {children}
      </Rows>
    </PageShell>
  );
}
