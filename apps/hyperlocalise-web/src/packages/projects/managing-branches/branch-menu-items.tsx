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
import { CopyIcon, GitMergeIcon, PlusIcon, TextboxIcon, TrashIcon } from "@phosphor-icons/react";
import type { ReactElement } from "react";
import { FormattedMessage } from "react-intl";

import {
  OpenPadlockIcon,
  PadlockIcon,
  ProjectFilesIcon,
  SyncIcon,
} from "@/components/ui/app-icons";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { RowMenuLinkItems } from "@/components/ui/row-menu";

import { shortBranchLabel, type ProjectBranch } from "./project-branch";
import { branchesPageMessages as messages } from "./branches-page.messages";

/** What the person may do with branches. Null for someone who may only read them. */
export type BranchActions = {
  /** Asks for a new branch, copied from this one. */
  onNew: (from?: ProjectBranch) => void;
  onSync: (branch: ProjectBranch) => void;
  onMerge: (branch: ProjectBranch) => void;
  onEditTitle: (branch: ProjectBranch) => void;
  onProtectChange: (branch: ProjectBranch, isProtected: boolean) => void;
  onDelete: (branch: ProjectBranch) => void;
};

/** The items of a branch's `RowMenu`. A merged branch only has its name left. */
export function BranchMenuItems({
  branch,
  parent,
  hasOpenChildren,
  filesLink,
  actions,
  onCopyName,
}: {
  branch: ProjectBranch;
  parent: ProjectBranch | undefined;
  hasOpenChildren: boolean;
  /** A link to the files on this branch, without children. */
  filesLink: ReactElement;
  actions: BranchActions | null;
  onCopyName: () => void;
}) {
  const isOpen = branch.status === "active";
  const name = shortBranchLabel(branch);
  const blocked = hasOpenChildren ? <FormattedMessage {...messages.openChildrenShort} /> : null;
  const copyName = (
    <DropdownMenuItem onSelect={onCopyName}>
      <CopyIcon />
      <FormattedMessage {...messages.copyName} />
    </DropdownMenuItem>
  );
  if (!isOpen) return copyName;

  return (
    <>
      <RowMenuLinkItems link={filesLink} icon={<ProjectFilesIcon />}>
        <FormattedMessage {...messages.openFiles} />
      </RowMenuLinkItems>
      {copyName}
      {actions ? (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => actions.onNew(branch)}>
            <PlusIcon />
            <FormattedMessage {...messages.newFrom} values={{ name }} />
          </DropdownMenuItem>
          {parent ? (
            <>
              <DropdownMenuItem onSelect={() => actions.onSync(branch)}>
                <SyncIcon />
                <FormattedMessage
                  {...messages.syncFrom}
                  values={{ name: shortBranchLabel(parent) }}
                />
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={hasOpenChildren}
                current={blocked}
                onSelect={() => actions.onMerge(branch)}
              >
                <GitMergeIcon />
                <FormattedMessage
                  {...messages.mergeInto}
                  values={{ name: shortBranchLabel(parent) }}
                />
              </DropdownMenuItem>
            </>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => actions.onEditTitle(branch)}>
            <TextboxIcon />
            <FormattedMessage {...messages.editTitle} />
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => actions.onProtectChange(branch, !branch.isProtected)}>
            {branch.isProtected ? <OpenPadlockIcon /> : <PadlockIcon />}
            <FormattedMessage
              {...(branch.isProtected ? messages.stopProtecting : messages.protect)}
            />
          </DropdownMenuItem>
          {branch.isDefault ? null : (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={branch.isProtected || hasOpenChildren}
                current={
                  branch.isProtected ? <FormattedMessage {...messages.protectedBadge} /> : blocked
                }
                onSelect={() => actions.onDelete(branch)}
              >
                <TrashIcon />
                <FormattedMessage {...messages.deleteBranch} />
              </DropdownMenuItem>
            </>
          )}
        </>
      ) : null}
    </>
  );
}
