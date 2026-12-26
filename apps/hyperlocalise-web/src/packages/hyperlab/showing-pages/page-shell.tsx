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
import type { ReactElement, ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";

import { pageShellMessages as messages } from "./page-shell.messages";

export function HyperlabPageShell({
  testId,
  title,
  controls,
  actions,
  backLink,
  children,
}: {
  /** Marks the page for browser tests, such as `page-hyperlab-experiments`. */
  testId: string;
  title: string;
  /** Badges and side actions, see `PageHeader`. */
  controls?: ReactNode;
  actions?: ReactNode;
  /** A link without content, to the list that a detail page belongs to. */
  backLink?: ReactElement;
  children: ReactNode;
}) {
  return (
    <PageShell data-testid={testId}>
      <Rows spacing="3u">
        {/*
          List pages are named by the shell breadcrumb (HyperLab / Experiments). Detail pages
          show the resource's own name, which the breadcrumb does not include.
        */}
        {backLink ? (
          <PageHeader
            titleVisibility="visible"
            back={{
              label: <FormattedMessage {...messages.backToList} />,
              link: backLink,
            }}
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
