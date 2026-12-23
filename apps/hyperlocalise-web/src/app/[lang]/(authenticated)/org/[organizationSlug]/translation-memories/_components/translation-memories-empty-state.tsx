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
  BroomIcon,
  CheckIcon,
  FolderSimpleIcon,
  PlusIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";

import {
  WorkspaceEmptyState,
  WorkspaceEmptyStateLine,
  WorkspaceEmptyStateMark,
  WorkspaceEmptyStateRows,
  WorkspaceEmptyStateSheet,
} from "../../_components/workspace-empty-state";
import { translationMemoriesPageViewMessages as messages } from "./translation-memories-page-view.messages";

const MEMORY_SKETCH = [
  { source: "w-16", target: "w-16" },
  { source: "w-12", target: "w-20" },
  { source: "w-20", target: "w-14" },
  { source: "w-14", target: "w-16" },
] as const;

/** Decorative sketch: the unicorn fills in each sentence from a translation it already has. */
function MemoryPreview() {
  return (
    <WorkspaceEmptyStateSheet>
      <WorkspaceEmptyStateRows
        rows={MEMORY_SKETCH}
        renderRow={({ source, target }, delay) => (
          <>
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

export function TranslationMemoriesEmptyState({
  onCreate,
  onImport,
  connectAction,
}: {
  onCreate: () => void;
  onImport: () => void;
  /** Offered while no TMS provider is connected. */
  connectAction?: ReactNode;
}) {
  return (
    <WorkspaceEmptyState
      title={<FormattedMessage {...messages.firstRunTitle} />}
      description={<FormattedMessage {...messages.emptyDescriptionCreate} />}
      preview={<MemoryPreview />}
      features={[
        {
          icon: UploadSimpleIcon,
          title: <FormattedMessage {...messages.emptyStepCreate} />,
          description: <FormattedMessage {...messages.emptyStepCreateHint} />,
        },
        {
          icon: FolderSimpleIcon,
          title: <FormattedMessage {...messages.emptyStepAssign} />,
          description: <FormattedMessage {...messages.emptyStepAssignHint} />,
        },
        {
          icon: BroomIcon,
          title: <FormattedMessage {...messages.emptyStepMaintain} />,
          description: <FormattedMessage {...messages.emptyStepMaintainHint} />,
        },
      ]}
      action={
        <Button type="button" onClick={onCreate}>
          <PlusIcon data-icon="inline-start" />
          <FormattedMessage {...messages.createMemory} />
        </Button>
      }
      secondaryAction={
        <>
          <Button type="button" variant="outline" onClick={onImport}>
            <UploadSimpleIcon data-icon="inline-start" />
            <FormattedMessage {...messages.importMemory} />
          </Button>
          {connectAction}
        </>
      }
    />
  );
}
