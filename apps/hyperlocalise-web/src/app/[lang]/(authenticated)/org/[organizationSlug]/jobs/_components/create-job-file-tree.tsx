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
import { Badge } from "@/components/ui/badge";
import { createElement, useEffect, useMemo, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { ArrowRightIcon, FileIcon, FolderIcon, FolderOpenIcon } from "@phosphor-icons/react";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import { SearchField } from "@/components/ui/search-field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

import { createJobDialogMessages } from "./create-job-dialog.messages";
import {
  allFolderPaths,
  buildCreateJobFileTree,
  collectCreateJobFileIds,
  filterCreateJobFileTree,
  folderFileIdsByPath,
  folderSelectionState,
  topLevelFolderPaths,
  type CreateJobFileTreeFolder,
  type CreateJobFileTreeItem,
  type CreateJobFileTreeNode,
} from "./create-job-file-tree-model";

export type CreateJobFileTreeMeta = {
  strings: number | null;
  inOpenJob: boolean;
};

const ROW_CLASS =
  "flex min-h-7 w-full items-center gap-1.5 rounded-md px-1.5 text-xs hover:bg-accent-muted";

function toggleIds(selectedIds: string[], ids: string[], shouldSelect: boolean) {
  if (shouldSelect) {
    return [...new Set([...selectedIds, ...ids])].toSorted((left, right) =>
      left.localeCompare(right),
    );
  }
  const remove = new Set(ids);
  return selectedIds.filter((id) => !remove.has(id));
}

function FolderCheckbox({
  state,
  label,
  disabled,
  onToggle,
}: {
  state: "none" | "some" | "all";
  label: string;
  disabled?: boolean;
  onToggle: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.indeterminate = state === "some";
    }
  }, [state]);

  return (
    <input
      ref={inputRef}
      type="checkbox"
      checked={state === "all"}
      disabled={disabled}
      aria-label={label}
      className="size-3.5 shrink-0 rounded-sm border border-input accent-primary"
      onChange={onToggle}
      onClick={(event) => event.stopPropagation()}
    />
  );
}

function FileTreeFolder({
  folder,
  fileIds,
  depth,
  selectedIds,
  expandedPaths,
  disabled,
  onToggleIds,
  onExpandedChange,
  folderIdsByPath,
  fileMeta,
}: {
  folder: CreateJobFileTreeFolder;
  fileIds: string[];
  depth: number;
  selectedIds: string[];
  expandedPaths: Set<string>;
  disabled?: boolean;
  onToggleIds: (ids: string[], shouldSelect: boolean) => void;
  onExpandedChange: (path: string, open: boolean) => void;
  folderIdsByPath: ReadonlyMap<string, string[]>;
  fileMeta?: ReadonlyMap<string, CreateJobFileTreeMeta>;
}) {
  const intl = useIntl();
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const state = folderSelectionState(fileIds, selectedSet);
  const open = expandedPaths.has(folder.path);
  const selectFolderLabel = intl.formatMessage(createJobDialogMessages.selectFolder, {
    folder: folder.path,
  });

  return (
    <Collapsible open={open} onOpenChange={(nextOpen) => onExpandedChange(folder.path, nextOpen)}>
      <div style={{ paddingInlineStart: depth * 12 }} className={ROW_CLASS}>
        <CollapsibleTrigger
          render={
            <Button
              type="button"
              variant="quiet"
              size="icon-xs"
              aria-label={intl.formatMessage(
                open
                  ? createJobDialogMessages.collapseFolder
                  : createJobDialogMessages.expandFolder,
                { folder: folder.name },
              )}
              className="size-5"
            />
          }
        >
          <ArrowRightIcon
            data-icon
            className={cn(
              "size-3.5 transition-transform rtl:rotate-180",
              open && "rotate-90 rtl:rotate-90",
            )}
          />
        </CollapsibleTrigger>
        <FolderCheckbox
          state={state}
          label={selectFolderLabel}
          disabled={disabled}
          onToggle={() => onToggleIds(fileIds, state !== "all")}
        />
        {createElement(open ? FolderOpenIcon : FolderIcon, {
          className: "size-3.5 shrink-0 text-muted-foreground",
        })}
        <Text tagName="span" minWidth="0" lineClamp={1} weight="medium" size="inherit">
          {folder.name}
        </Text>
      </div>
      <CollapsibleContent>
        <Rows role="group" spacing="0">
          {folder.children.map((child) => (
            <FileTreeNode
              key={child.type === "folder" ? `folder:${child.path}` : child.id}
              node={child}
              depth={depth + 1}
              selectedIds={selectedIds}
              expandedPaths={expandedPaths}
              disabled={disabled}
              onToggleIds={onToggleIds}
              onExpandedChange={onExpandedChange}
              folderIdsByPath={folderIdsByPath}
              fileMeta={fileMeta}
            />
          ))}
        </Rows>
      </CollapsibleContent>
    </Collapsible>
  );
}

function FileTreeNode({
  node,
  depth,
  selectedIds,
  expandedPaths,
  disabled,
  onToggleIds,
  onExpandedChange,
  folderIdsByPath,
  fileMeta,
}: {
  node: CreateJobFileTreeNode;
  depth: number;
  selectedIds: string[];
  expandedPaths: Set<string>;
  disabled?: boolean;
  onToggleIds: (ids: string[], shouldSelect: boolean) => void;
  onExpandedChange: (path: string, open: boolean) => void;
  folderIdsByPath: ReadonlyMap<string, string[]>;
  fileMeta?: ReadonlyMap<string, CreateJobFileTreeMeta>;
}) {
  const intl = useIntl();
  if (node.type === "folder") {
    return (
      <FileTreeFolder
        folder={node}
        fileIds={folderIdsByPath.get(node.path) ?? collectCreateJobFileIds(node)}
        depth={depth}
        selectedIds={selectedIds}
        expandedPaths={expandedPaths}
        disabled={disabled}
        onToggleIds={onToggleIds}
        onExpandedChange={onExpandedChange}
        folderIdsByPath={folderIdsByPath}
        fileMeta={fileMeta}
      />
    );
  }

  const checked = selectedIds.includes(node.id);
  const meta = fileMeta?.get(node.id);
  return (
    <label
      style={{ paddingInlineStart: 20 + depth * 12 }}
      className={cn(
        ROW_CLASS,
        "cursor-pointer",
        checked && "bg-primary-muted hover:bg-primary-muted-hover",
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={node.path}
        className="size-3.5 shrink-0 rounded-sm border border-input accent-primary"
        onChange={() => onToggleIds([node.id], !checked)}
      />
      <FileIcon className="size-3.5 shrink-0 text-muted-foreground" />
      <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
        {node.name}
      </Text>
      {meta?.inOpenJob ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <span className="shrink-0 rounded-sm bg-warning-muted px-1.5 py-0.5 text-2xs leading-none text-warning" />
            }
          >
            {intl.formatMessage(createJobDialogMessages.fileInOpenJob)}
          </TooltipTrigger>
          <TooltipContent>
            {intl.formatMessage(createJobDialogMessages.fileInOpenJobTitle)}
          </TooltipContent>
        </Tooltip>
      ) : null}
      {meta?.strings != null ? (
        <Text tagName="span" flexSize="fixed" size="xxsmall" tone="subtle" numeric="tabular">
          {intl.formatMessage(createJobDialogMessages.fileStringCount, { count: meta.strings })}
        </Text>
      ) : null}
    </label>
  );
}

export function CreateJobFileTree({
  files,
  selectedIds,
  onSelectedIdsChange,
  isLoading,
  disabled,
  fileMeta,
}: {
  files: CreateJobFileTreeItem[];
  selectedIds: string[];
  onSelectedIdsChange: (ids: string[]) => void;
  isLoading?: boolean;
  disabled?: boolean;
  /** Per file id: its string count in the picked scope and whether it is in an open job. */
  fileMeta?: ReadonlyMap<string, CreateJobFileTreeMeta>;
}) {
  const intl = useIntl();
  const [query, setQuery] = useState("");
  const tree = useMemo(() => buildCreateJobFileTree(files), [files]);
  const folderIdsByPath = useMemo(() => folderFileIdsByPath(tree), [tree]);
  const filteredTree = useMemo(() => filterCreateJobFileTree(tree, query), [query, tree]);
  const defaultExpanded = useMemo(() => topLevelFolderPaths(tree), [tree]);
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() => new Set(defaultExpanded));
  const treeKey = useMemo(() => files.map((file) => file.id).join("\0"), [files]);

  useEffect(() => {
    setExpandedPaths(new Set(topLevelFolderPaths(tree)));
  }, [tree, treeKey]);

  const visibleExpandedPaths = useMemo(() => {
    if (query.trim()) {
      return new Set(allFolderPaths(filteredTree));
    }
    return expandedPaths;
  }, [expandedPaths, filteredTree, query]);

  function handleToggleIds(ids: string[], shouldSelect: boolean) {
    onSelectedIdsChange(toggleIds(selectedIds, ids, shouldSelect));
  }

  function handleExpandedChange(path: string, open: boolean) {
    setExpandedPaths((current) => {
      const next = new Set(current);
      if (open) {
        next.add(path);
      } else {
        next.delete(path);
      }
      return next;
    });
  }

  const filesLabel = intl.formatMessage(createJobDialogMessages.filesLabel);

  return (
    <Box
      display="flex"
      flexSize="fixed"
      flexDirection="column"
      spacing="0.75u"
      borderRadius="medium"
      border="standard"
      borderTone="faint"
      background="faint"
      padding="1u"
    >
      <Box display="flex" alignY="center" alignX="spaceBetween" spacing="1u" paddingX="0.25u">
        <Row spacing="1u" alignY="center" width="auto" minWidth="0">
          <Text size="xsmall" weight="medium" tone="subtle">
            {filesLabel}
          </Text>
          {selectedIds.length > 0 ? (
            <Badge intent="primary" appearance="muted" numeric="tabular">
              {intl.formatMessage(createJobDialogMessages.filesSelectedCount, {
                count: selectedIds.length,
              })}
            </Badge>
          ) : null}
        </Row>
        {files.length > 0 ? (
          <Row spacing="0.5u" alignY="center" width="auto">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={disabled || isLoading || selectedIds.length === files.length}
              onClick={() => onSelectedIdsChange(files.map((file) => file.id))}
            >
              <FormattedMessage {...createJobDialogMessages.selectAll} />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={disabled || isLoading || selectedIds.length === 0}
              onClick={() => onSelectedIdsChange([])}
            >
              <FormattedMessage {...createJobDialogMessages.clear} />
            </Button>
          </Row>
        ) : null}
      </Box>

      {isLoading ? (
        <Box
          display="flex"
          alignY="center"
          spacing="1u"
          paddingX="0.25u"
          paddingY="1.5u"
          textSize="xsmall"
          textTone="subtle"
        >
          <Spinner />
          <FormattedMessage {...createJobDialogMessages.loading} />
        </Box>
      ) : files.length === 0 ? (
        <Box tagName="p" paddingX="0.25u" paddingY="1.5u" textSize="xsmall" textTone="subtle">
          <FormattedMessage {...createJobDialogMessages.noFilesAvailable} />
        </Box>
      ) : (
        <>
          <SearchField
            value={query}
            onValueChange={setQuery}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
              }
            }}
            placeholder={intl.formatMessage(createJobDialogMessages.searchFiles)}
            label={intl.formatMessage(createJobDialogMessages.searchFiles)}
            disabled={disabled}
            size="sm"
          />
          {filteredTree.length === 0 ? (
            <Box tagName="p" paddingX="0.25u" paddingY="1.5u" textSize="xsmall" textTone="subtle">
              <FormattedMessage {...createJobDialogMessages.filesSearchEmpty} />
            </Box>
          ) : (
            <ScrollArea maxHeight="medium">
              <Rows spacing="0" role="group" aria-label={filesLabel}>
                {filteredTree.map((node) => (
                  <FileTreeNode
                    key={node.type === "folder" ? `folder:${node.path}` : node.id}
                    node={node}
                    depth={0}
                    selectedIds={selectedIds}
                    expandedPaths={visibleExpandedPaths}
                    disabled={disabled}
                    onToggleIds={handleToggleIds}
                    onExpandedChange={handleExpandedChange}
                    folderIdsByPath={folderIdsByPath}
                    fileMeta={fileMeta}
                  />
                ))}
              </Rows>
            </ScrollArea>
          )}
        </>
      )}
    </Box>
  );
}
