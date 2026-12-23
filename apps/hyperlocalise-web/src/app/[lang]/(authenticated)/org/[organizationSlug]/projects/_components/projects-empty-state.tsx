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
import {
  ArrowRightIcon,
  CheckIcon,
  FolderSimpleIcon,
  TranslateIcon,
  UsersIcon,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";

import {
  WorkspaceEmptyState,
  WorkspaceEmptyStateLine,
  WorkspaceEmptyStateMark,
  WorkspaceEmptyStateRows,
  WorkspaceEmptyStateSheet,
} from "../../_components/workspace-empty-state";
import { projectsEmptyStateMessages as messages } from "./projects-empty-state.messages";

const PROJECT_SKETCH = [
  { source: "w-14", target: "w-20" },
  { source: "w-20", target: "w-12" },
  { source: "w-12", target: "w-16" },
  { source: "w-16", target: "w-16" },
] as const;

/** Decorative sketch: the unicorn turns each source file into its translation. */
function ProjectPreview() {
  return (
    <WorkspaceEmptyStateSheet>
      <WorkspaceEmptyStateRows
        rows={PROJECT_SKETCH}
        renderRow={({ source, target }, delay) => (
          <>
            <FolderSimpleIcon weight="fill" className="size-3 shrink-0 text-muted-foreground" />
            <WorkspaceEmptyStateLine width={source} />
            <ArrowRightIcon className="size-3 shrink-0 text-muted-foreground rtl:rotate-180" />
            <WorkspaceEmptyStateLine width={target} delay={delay} />
            <WorkspaceEmptyStateMark delay={delay}>
              <CheckIcon weight="bold" className="size-3 text-foreground" />
            </WorkspaceEmptyStateMark>
          </>
        )}
      />
    </WorkspaceEmptyStateSheet>
  );
}

export function ProjectsEmptyState({
  action,
  connectAction,
}: {
  action: ReactNode;
  connectAction: ReactNode;
}) {
  return (
    <WorkspaceEmptyState
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      preview={<ProjectPreview />}
      features={[
        {
          icon: FolderSimpleIcon,
          title: <FormattedMessage {...messages.filesTitle} />,
          description: <FormattedMessage {...messages.filesDescription} />,
        },
        {
          icon: TranslateIcon,
          title: <FormattedMessage {...messages.languagesTitle} />,
          description: <FormattedMessage {...messages.languagesDescription} />,
        },
        {
          icon: UsersIcon,
          title: <FormattedMessage {...messages.workTitle} />,
          description: <FormattedMessage {...messages.workDescription} />,
        },
      ]}
      action={action}
      secondaryAction={connectAction}
    />
  );
}

/** For people who can't create projects. */
export function ProjectsEmptyStateReadOnly() {
  return (
    <Empty frame="dashed">
      <EmptyHeader>
        <EmptyScene scene="languages" />
        <EmptyTitle tagName="h2">
          <FormattedMessage {...messages.readOnlyTitle} />
        </EmptyTitle>
        <EmptyDescription>
          <FormattedMessage {...messages.readOnlyDescription} />
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
