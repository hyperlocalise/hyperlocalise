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
import Link from "next/link";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { PageHeader, WorkspacePageShell } from "../../_components/workspace-resource-shared";

import { hyperlabMessages as messages } from "./hyperlab.messages";

export function HyperlabPageShell({
  testId,
  title,
  actions,
  backHref,
  children,
}: {
  /** Marks the page for browser tests, such as `page-hyperlab-experiments`. */
  testId: string;
  title: string;
  actions?: ReactNode;
  backHref?: string;
  children: ReactNode;
}) {
  return (
    <WorkspacePageShell data-testid={testId}>
      <Rows spacing="3u">
        {backHref ? (
          <Button
            variant="ghost"
            size="sm"
            width="content"
            className="px-0"
            nativeButton={false}
            render={<Link href={backHref} />}
          >
            <ArrowLeftIcon data-icon="inline-start" />
            <FormattedMessage {...messages.backToList} />
          </Button>
        ) : null}
        {/*
          List pages are named by the shell breadcrumb (HyperLab / Experiments). Detail pages
          show the resource's own name, which the breadcrumb does not include.
        */}
        <PageHeader
          titleVisibility={backHref ? "visible" : "shell"}
          title={title}
          actions={actions}
        />
        {children}
      </Rows>
    </WorkspacePageShell>
  );
}
