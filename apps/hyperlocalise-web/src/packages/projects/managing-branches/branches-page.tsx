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
import type { ComponentProps, ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { BranchesIcon } from "@/components/ui/app-icons";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { LoadError } from "@/components/ui/load-error";
import { LockedNote } from "@/components/ui/locked";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";

import { BranchList } from "./branch-list";
import { branchesPageMessages as messages } from "./branches-page.messages";

/** The Branches page of a project. Its dialogs are `children`. */
export function BranchesPage({
  isProviderProject,
  loadError,
  children,
  ...list
}: {
  /** The project comes from a TMS, which keeps its own branches. */
  isProviderProject: boolean;
  loadError?: Pick<ComponentProps<typeof LoadError>, "description" | "onRetry" | "retrying">;
  children?: ReactNode;
} & ComponentProps<typeof BranchList>) {
  const intl = useIntl();
  return (
    <PageShell data-testid="page-project-branches">
      <PageHeader title={intl.formatMessage(messages.title)} />
      {isProviderProject ? (
        <NoBranches title={messages.providerTitle} description={messages.providerUnavailable} />
      ) : loadError ? (
        <LoadError title={<FormattedMessage {...messages.loadFailed} />} {...loadError} />
      ) : !list.isLoading && list.branches.length === 0 ? (
        <NoBranches title={messages.empty} description={messages.emptyDescription} />
      ) : (
        <>
          {list.actions ? null : (
            <LockedNote kind="viewOnly">
              <FormattedMessage {...messages.viewOnly} />
            </LockedNote>
          )}
          <BranchList {...list} />
        </>
      )}
      {children}
    </PageShell>
  );
}

function NoBranches({
  title,
  description,
}: Record<"title" | "description", ComponentProps<typeof FormattedMessage>>) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <BranchesIcon />
        </EmptyMedia>
        <EmptyTitle>
          <FormattedMessage {...title} />
        </EmptyTitle>
        <EmptyDescription>
          <FormattedMessage {...description} />
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
