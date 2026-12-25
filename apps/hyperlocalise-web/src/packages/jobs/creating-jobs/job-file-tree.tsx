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
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { Badge } from "@/components/ui/badge";
import { createElement, useEffect, useMemo, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import {
  CaretRightIcon,
  FolderIcon,
  FolderOpenIcon,
  MagnifyingGlassIcon,
} from "@phosphor-icons/react";

import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Box } from "@/components/ui/layout/box";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import { SearchField } from "@/components/ui/search-field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

import { jobFileTreeMessages } from "./job-file-tree.messages";
import {
  allFolderPaths,
  buildFileTree,
  collectFileIds,
  filterFileTree,
  folderFileIdsByPath,
  folderSelectionState,
  topLevelFolderPaths,
  type FileTreeFolderNode,
  type JobFile,
  type FileTreeEntry,
} from "./choosing-files/file-tree";

export type JobFileMeta = {
  strings: number | null;
  inOpenJob: boolean;
};

const ROW_CLASS =
  "flex min-h-8 w-full items-center gap-2 rounded-md px-1.5 text-sm hover:bg-accent-muted";
/** How far a folder's files are moved in, and the space before the first checkbox. */
const INDENT = 22;
const FIRST_INDENT = 6;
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
      className="size-4 shrink-0 rounded-sm border border-input accent-primary"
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
  folder: FileTreeFolderNode;
  fileIds: string[];
  depth: number;
  selectedIds: string[];
  expandedPaths: Set<string>;
  disabled?: boolean;
  onToggleIds: (ids: string[], shouldSelect: boolean) => void;
  onExpandedChange: (path: string, open: boolean) => void;
  folderIdsByPath: ReadonlyMap<string, string[]>;
  fileMeta?: ReadonlyMap<string, JobFileMeta>;
}) {
  const intl = useIntl();
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const state = folderSelectionState(fileIds, selectedSet);
  const open = expandedPaths.has(folder.path);
  const selectFolderLabel = intl.formatMessage(jobFileTreeMessages.selectFolder, {
    folder: folder.path,
  });

  return (
    <Collapsible open={open} onOpenChange={(nextOpen) => onExpandedChange(folder.path, nextOpen)}>
      <div style={{ paddingInlineStart: FIRST_INDENT + depth * INDENT }} className={ROW_CLASS}>
        <FolderCheckbox
          state={state}
          label={selectFolderLabel}
          disabled={disabled}
          onToggle={() => onToggleIds(fileIds, state !== "all")}
        />
        <CollapsibleTrigger
          variant="text"
          aria-label={intl.formatMessage(
            open ? jobFileTreeMessages.collapseFolder : jobFileTreeMessages.expandFolder,
            { folder: folder.name },
          )}
        >
          <Row tagName="span" spacing="1u" alignY="center" minWidth="0">
            {createElement(open ? FolderOpenIcon : FolderIcon, {
              className: "size-5 shrink-0 text-muted-foreground",
            })}
            <Text tagName="span" minWidth="0" size="inherit" tone="content" weight="medium">
              <MiddleCutText>{folder.name}</MiddleCutText>
            </Text>
            <CaretRightIcon
              className={cn(
                "size-3.5 shrink-0 text-muted-foreground transition-transform rtl:rotate-180",
                open && "rotate-90 rtl:rotate-90",
              )}
            />
          </Row>
        </CollapsibleTrigger>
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
  node: FileTreeEntry;
  depth: number;
  selectedIds: string[];
  expandedPaths: Set<string>;
  disabled?: boolean;
  onToggleIds: (ids: string[], shouldSelect: boolean) => void;
  onExpandedChange: (path: string, open: boolean) => void;
  folderIdsByPath: ReadonlyMap<string, string[]>;
  fileMeta?: ReadonlyMap<string, JobFileMeta>;
}) {
  const intl = useIntl();
  if (node.type === "folder") {
    return (
      <FileTreeFolder
        folder={node}
        fileIds={folderIdsByPath.get(node.path) ?? collectFileIds(node)}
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
      style={{ paddingInlineStart: FIRST_INDENT + depth * INDENT }}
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
        className="size-4 shrink-0 rounded-sm border border-input accent-primary"
        onChange={() => onToggleIds([node.id], !checked)}
      />
      <FileKindIcon path={node.path} />
      {/* Where there is little room, the name has a line of its own. */}
      <Row tagName="span" width="full" spacing="1u" spacingY="0" alignY="center" wrap="wrap">
        <Box tagName="span" flexSize="grow-or-full-row">
          <MiddleCutText>{node.name}</MiddleCutText>
        </Box>
        {meta?.inOpenJob ? (
          <Tooltip>
            <TooltipTrigger render={<Badge intent="warning" appearance="muted" size="sm" />}>
              {intl.formatMessage(jobFileTreeMessages.fileInOpenJob)}
            </TooltipTrigger>
            <TooltipContent>
              {intl.formatMessage(jobFileTreeMessages.fileInOpenJobTitle)}
            </TooltipContent>
          </Tooltip>
        ) : null}
        {meta?.strings != null ? (
          <Text tagName="span" flexSize="fixed" size="inherit" tone="subtle" numeric="tabular">
            {intl.formatMessage(jobFileTreeMessages.fileStringCount, { count: meta.strings })}
          </Text>
        ) : null}
      </Row>
    </label>
  );
}

export function JobFileTree({
  files,
  selectedIds,
  onSelectedIdsChange,
  isLoading,
  loadError,
  onRetry,
  disabled,
  fileMeta,
}: {
  files: JobFile[];
  selectedIds: string[];
  onSelectedIdsChange: (ids: string[]) => void;
  isLoading?: boolean;
  /** Why the files are not here. */
  loadError?: string | null;
  onRetry?: () => void;
  disabled?: boolean;
  /** Per file id: its string count in the picked scope and whether it is in an open job. */
  fileMeta?: ReadonlyMap<string, JobFileMeta>;
}) {
  const intl = useIntl();
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const tree = useMemo(() => buildFileTree(files), [files]);
  const folderIdsByPath = useMemo(() => folderFileIdsByPath(tree), [tree]);
  const filteredTree = useMemo(() => filterFileTree(tree, query), [query, tree]);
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

  const filesLabel = intl.formatMessage(jobFileTreeMessages.filesLabel);

  return (
    <Rows spacing="0.5u">
      <Row spacing="0.5u" alignY="center">
        <Box flexSize="grow" minWidth="0">
          <Text size="small">
            <Text tagName="span" size="inherit" weight="medium">
              {filesLabel}
            </Text>{" "}
            {files.length > 0 ? (
              <Text tagName="span" size="inherit" tone="subtle" numeric="tabular">
                {intl.formatMessage(jobFileTreeMessages.filesSelectedCount, {
                  count: selectedIds.length,
                  total: files.length,
                })}
              </Text>
            ) : null}
          </Text>
        </Box>
        {files.length > 0 ? (
          <>
            {selectedIds.length < files.length ? (
              <Button
                type="button"
                variant="ghost"
                size="compact"
                disabled={disabled}
                onClick={() => onSelectedIdsChange(files.map((file) => file.id))}
              >
                <FormattedMessage {...jobFileTreeMessages.selectAll} />
              </Button>
            ) : null}
            {selectedIds.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="compact"
                disabled={disabled}
                onClick={() => onSelectedIdsChange([])}
              >
                <FormattedMessage {...jobFileTreeMessages.clear} />
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon-compact"
              aria-label={intl.formatMessage(jobFileTreeMessages.searchFiles)}
              aria-pressed={searching}
              disabled={disabled}
              onClick={() => {
                setSearching(!searching);
                setQuery("");
              }}
            >
              <MagnifyingGlassIcon />
            </Button>
          </>
        ) : null}
      </Row>

      {searching && files.length > 0 ? (
        <SearchField
          autoFocus
          value={query}
          onValueChange={setQuery}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
            }
          }}
          placeholder={intl.formatMessage(jobFileTreeMessages.searchFiles)}
          label={intl.formatMessage(jobFileTreeMessages.searchFiles)}
          disabled={disabled}
          size="sm"
        />
      ) : null}

      {isLoading ? (
        <Row spacing="1u" alignY="center" textSize="small" textTone="subtle">
          <Spinner />
          <FormattedMessage {...jobFileTreeMessages.loading} />
        </Row>
      ) : loadError ? (
        <FailureNotice
          title={intl.formatMessage(jobFileTreeMessages.loadFilesFailed)}
          reason={loadError}
          action={
            onRetry ? (
              <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                <FormattedMessage {...jobFileTreeMessages.retryFiles} />
              </Button>
            ) : null
          }
        />
      ) : filteredTree.length === 0 ? (
        <Text size="small" tone="subtle">
          <FormattedMessage
            {...(files.length === 0
              ? jobFileTreeMessages.noFilesAvailable
              : jobFileTreeMessages.filesSearchEmpty)}
          />
        </Text>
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
    </Rows>
  );
}
