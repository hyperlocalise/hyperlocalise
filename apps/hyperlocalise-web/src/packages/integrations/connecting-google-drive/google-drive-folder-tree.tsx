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
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CaretRightIcon, FilePdfIcon, FolderIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { siGoogledocs, siGoogledrive, siGooglesheets, siGoogleslides } from "simple-icons";

import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { TypographyP, Text } from "@/components/ui/typography";
import { GOOGLE_MIME } from "@/lib/google-drive/constants";
import { cn } from "@/lib/primitives/cn";

import { googleDriveFolderManagementMessages } from "./google-drive-folder-management.messages";

/** My Drive, or a drive that a team shares. */
export type GoogleDriveRoot = { id: string; name: string; kind: "my_drive" | "shared_drive" };

/** What a folder has in it. */
export type GoogleDriveItem = {
  id: string;
  name: string;
  mimeType: string;
  isFolder: boolean;
  /** False for files that can't be imported. */
  selectable: boolean;
};

export type GoogleDriveTreeNode = {
  id: string;
  name: string;
  driveId: string | null;
  depth: number;
  isFolder: boolean;
  mimeType?: string;
  selectable: boolean;
  expanded: boolean;
  childrenLoaded: boolean;
  children: GoogleDriveTreeNode[];
};

export type GoogleDriveConnectedItem = {
  folderId: string;
  name: string;
  pathLabel: string;
  driveId: string | null;
  mimeType?: string | null;
  isFolder?: boolean;
};

function parentPathLabel(pathLabel: string) {
  const index = pathLabel.lastIndexOf("/");
  if (index <= 0) {
    return null;
  }
  return pathLabel.slice(0, index);
}

function buildConnectedTree(items: GoogleDriveConnectedItem[]): GoogleDriveTreeNode[] {
  const nodes = new Map<string, GoogleDriveTreeNode>();
  for (const item of items) {
    const isFolder =
      item.isFolder === true || item.mimeType === GOOGLE_MIME.folder || item.folderId === "root";
    nodes.set(item.pathLabel, {
      id: item.folderId,
      name: item.name,
      driveId: item.driveId,
      depth: 0,
      isFolder,
      mimeType: item.mimeType ?? undefined,
      selectable: true,
      expanded: false,
      childrenLoaded: !isFolder,
      children: [],
    });
  }

  const roots: GoogleDriveTreeNode[] = [];
  const sorted = items.toSorted((left, right) => left.pathLabel.length - right.pathLabel.length);
  for (const item of sorted) {
    const node = nodes.get(item.pathLabel);
    if (!node) {
      continue;
    }
    let parentLabel = parentPathLabel(item.pathLabel);
    let parent: GoogleDriveTreeNode | undefined;
    while (parentLabel) {
      parent = nodes.get(parentLabel);
      if (parent) {
        break;
      }
      parentLabel = parentPathLabel(parentLabel);
    }
    if (parent) {
      parent.isFolder = true;
      parent.children.push(node);
      node.depth = parent.depth + 1;
    } else {
      roots.push(node);
    }
  }
  return roots;
}

function connectedItemsSignature(items: GoogleDriveConnectedItem[]) {
  return items
    .map((item) => item.folderId)
    .toSorted()
    .join("\n");
}

function treeKey(node: { id: string; driveId: string | null }) {
  return `${node.driveId ?? "my"}:${node.id}`;
}

export type GoogleDriveTreeToggleChange = {
  node: GoogleDriveTreeNode;
  pathLabel: string;
};

function collectSelectableDescendants(node: GoogleDriveTreeNode): GoogleDriveTreeNode[] {
  const collected: GoogleDriveTreeNode[] = [];
  for (const child of node.children) {
    if (child.selectable) {
      collected.push(child);
    }
    collected.push(...collectSelectableDescendants(child));
  }
  return collected;
}

function findAncestorTrail(
  nodes: GoogleDriveTreeNode[],
  key: string,
  trail: GoogleDriveTreeNode[] = [],
): GoogleDriveTreeNode[] | null {
  for (const node of nodes) {
    if (treeKey(node) === key) {
      return trail;
    }
    const nested = findAncestorTrail(node.children, key, [...trail, node]);
    if (nested) {
      return nested;
    }
  }
  return null;
}

function hasSelectedDescendant(node: GoogleDriveTreeNode, selectedIds: Set<string>): boolean {
  if (selectedIds.has(node.id)) {
    return true;
  }
  return node.children.some((child) => hasSelectedDescendant(child, selectedIds));
}

function nodePathLabel(node: GoogleDriveTreeNode, ancestors: GoogleDriveTreeNode[]) {
  return [...ancestors, node].map((item) => item.name).join("/");
}

function findNode(nodes: GoogleDriveTreeNode[], key: string): GoogleDriveTreeNode | null {
  for (const node of nodes) {
    if (treeKey(node) === key) {
      return node;
    }
    const child = findNode(node.children, key);
    if (child) {
      return child;
    }
  }
  return null;
}

function updateNode(
  nodes: GoogleDriveTreeNode[],
  key: string,
  updater: (node: GoogleDriveTreeNode) => GoogleDriveTreeNode,
): GoogleDriveTreeNode[] {
  return nodes.map((node) => {
    if (treeKey(node) === key) {
      return updater(node);
    }
    if (node.children.length === 0) {
      return node;
    }
    return { ...node, children: updateNode(node.children, key, updater) };
  });
}

function buildRootNodes(drives: readonly GoogleDriveRoot[]): GoogleDriveTreeNode[] {
  return drives.map((drive) => ({
    id: drive.kind === "my_drive" ? "root" : drive.id,
    name: drive.name,
    driveId: drive.kind === "my_drive" ? null : drive.id,
    depth: 0,
    isFolder: true,
    mimeType: GOOGLE_MIME.folder,
    selectable: true,
    expanded: false,
    childrenLoaded: false,
    children: [],
  }));
}

const TREE_ICON_CLASS = "size-4 shrink-0";
const GOOGLE_FOLDER_COLOR = "#F9AB00";
const GOOGLE_PDF_COLOR = "#EA4335";
const GOOGLE_TEXT_FILE_BLUE = "#4285F4";

function isGoogleDriveTextFile(node: GoogleDriveTreeNode) {
  const mimeType = (node.mimeType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (mimeType === "text/plain") {
    return true;
  }
  return node.name.toLowerCase().endsWith(".txt");
}

function GoogleDriveTextFileIcon({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" className={className}>
      <path
        d="M6 2.75h8.2L18.25 6.8V21.25H6A1.25 1.25 0 0 1 4.75 20V4A1.25 1.25 0 0 1 6 2.75Z"
        fill="#fff"
        stroke="#DADCE0"
        strokeWidth="1"
      />
      <path d="M5.75 2.75h12.5v5.1H5.75Z" fill={GOOGLE_TEXT_FILE_BLUE} />
      <rect x="8" y="11.1" width="8" height="1.35" rx="0.65" fill={GOOGLE_TEXT_FILE_BLUE} />
      <rect x="8" y="14" width="8" height="1.35" rx="0.65" fill={GOOGLE_TEXT_FILE_BLUE} />
      <rect x="8" y="16.9" width="5.1" height="1.35" rx="0.65" fill={GOOGLE_TEXT_FILE_BLUE} />
      <path d="M15.15 16.55 18.7 13.4v6.3Z" fill="#FBBC05" />
      <path d="M15.15 16.55 12.2 19.7h6.5Z" fill="#34A853" />
      <path d="M15.15 16.55 12.2 13.4v6.3Z" fill="#4285F4" />
      <path d="M15.15 16.55 18.7 19.7H12.2Z" fill="#EA4335" />
    </svg>
  );
}

function DriveItemIcon({ node }: { node: GoogleDriveTreeNode }) {
  if (node.isFolder) {
    return (
      <FolderIcon
        className={TREE_ICON_CLASS}
        style={{ color: GOOGLE_FOLDER_COLOR }}
        weight="fill"
      />
    );
  }

  const mimeType = node.mimeType ?? "";
  if (mimeType === GOOGLE_MIME.document || mimeType.includes("wordprocessingml")) {
    return <SimpleBrandIcon icon={siGoogledocs} colored className={TREE_ICON_CLASS} />;
  }
  if (mimeType === GOOGLE_MIME.spreadsheet || mimeType.includes("spreadsheetml")) {
    return <SimpleBrandIcon icon={siGooglesheets} colored className={TREE_ICON_CLASS} />;
  }
  if (mimeType === GOOGLE_MIME.presentation || mimeType.includes("presentationml")) {
    return <SimpleBrandIcon icon={siGoogleslides} colored className={TREE_ICON_CLASS} />;
  }
  if (mimeType === "application/pdf") {
    return <FilePdfIcon className={TREE_ICON_CLASS} style={{ color: GOOGLE_PDF_COLOR }} />;
  }
  if (isGoogleDriveTextFile(node)) {
    return <GoogleDriveTextFileIcon className={TREE_ICON_CLASS} />;
  }
  return <SimpleBrandIcon icon={siGoogledrive} colored className={TREE_ICON_CLASS} />;
}

function DriveFolderTreeRow({
  node,
  pathLabel,
  disabled,
  isLocked,
  isSelected,
  isIndeterminate,
  isExpanding,
  expandLabel,
  onExpand,
  onToggle,
}: {
  node: GoogleDriveTreeNode;
  pathLabel: string;
  disabled?: boolean;
  isLocked: boolean;
  isSelected: boolean;
  isIndeterminate: boolean;
  isExpanding: boolean;
  expandLabel: string;
  onExpand: (node: GoogleDriveTreeNode) => void;
  onToggle: (node: GoogleDriveTreeNode, pathLabel: string) => void;
}) {
  return (
    <Box display="flex" alignY="center" spacing="1u" paddingY="0.5u">
      {node.isFolder && (node.children.length > 0 || !node.childrenLoaded) ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={() => onExpand(node)}
          pending={isExpanding}
          aria-expanded={node.expanded}
          aria-busy={isExpanding}
          aria-label={expandLabel}
        >
          <CaretRightIcon
            className={cn("size-4 transition-transform", node.expanded && "rotate-90")}
          />
        </Button>
      ) : (
        <span className="inline-flex size-6 shrink-0" aria-hidden />
      )}
      <Checkbox
        aria-label={node.name}
        checked={isLocked || isSelected ? true : isIndeterminate ? "indeterminate" : false}
        disabled={disabled || isLocked || !node.selectable}
        onCheckedChange={() => onToggle(node, pathLabel)}
      />
      <DriveItemIcon node={node} />
      <Text
        tagName="span"
        size="small"
        lineClamp={1}
        minWidth="0"
        tone={node.selectable ? "inherit" : "subtle"}
      >
        {node.name}
      </Text>
    </Box>
  );
}

/** The folders and files of Google Drive, to choose from. Folders load when people open them. */
export function GoogleDriveFolderTree({
  drives,
  isLoading,
  loadError,
  disabled,
  selectedDriveIds,
  lockedDriveIds,
  connectedItems,
  onLoadFolder,
  onToggle,
}: {
  drives: readonly GoogleDriveRoot[] | undefined;
  isLoading: boolean;
  /** Why the drives did not load. */
  loadError: Error | null;
  disabled?: boolean;
  selectedDriveIds: Set<string>;
  /** Already chosen. People can't take these out here. */
  lockedDriveIds?: Set<string>;
  /** Shows only these, instead of the drives. */
  connectedItems?: GoogleDriveConnectedItem[];
  /** Rejects with the reason. */
  onLoadFolder: (folder: GoogleDriveTreeNode) => Promise<GoogleDriveItem[]>;
  onToggle: (change: {
    select: GoogleDriveTreeToggleChange[];
    unselect: GoogleDriveTreeToggleChange[];
  }) => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const connectedOnly = connectedItems !== undefined;
  const [roots, setRoots] = useState<GoogleDriveTreeNode[]>([]);
  const [expandingKeys, setExpandingKeys] = useState<Set<string>>(new Set());
  const rootsRef = useRef<GoogleDriveTreeNode[]>([]);
  const connectedSignatureRef = useRef("");
  rootsRef.current = roots;

  const expandNode = useCallback(
    async (node: GoogleDriveTreeNode) => {
      if (!node.isFolder) {
        return;
      }
      const key = treeKey(node);
      const current = findNode(rootsRef.current, key);
      if (!current || !current.isFolder) {
        return;
      }
      if (current.expanded) {
        setRoots((tree) => updateNode(tree, key, (item) => ({ ...item, expanded: false })));
        return;
      }
      if (current.childrenLoaded) {
        setRoots((tree) => updateNode(tree, key, (item) => ({ ...item, expanded: true })));
        return;
      }

      failure.clear();
      setExpandingKeys((keys) => new Set(keys).add(key));
      try {
        const items = await onLoadFolder(current);
        const children = items.map<GoogleDriveTreeNode>((item) => ({
          ...item,
          driveId: current.driveId,
          depth: current.depth + 1,
          expanded: false,
          childrenLoaded: false,
          children: [],
        }));
        setRoots((tree) =>
          updateNode(tree, key, (item) => ({
            ...item,
            childrenLoaded: true,
            expanded: true,
            children,
          })),
        );
      } catch (error) {
        failure.show(intl.formatMessage(googleDriveFolderManagementMessages.browseFailed), error);
      } finally {
        setExpandingKeys((keys) => {
          const next = new Set(keys);
          next.delete(key);
          return next;
        });
      }
    },
    [failure, intl, onLoadFolder],
  );

  const handleToggle = useCallback(
    (node: GoogleDriveTreeNode, pathLabel: string) => {
      if (!node.selectable) {
        return;
      }
      const key = treeKey(node);
      const ancestors = findAncestorTrail(rootsRef.current, key) ?? [];
      const ancestorSelected = ancestors.some(
        (ancestor) =>
          selectedDriveIds.has(ancestor.id) || (lockedDriveIds?.has(ancestor.id) ?? false),
      );
      const isChecked =
        selectedDriveIds.has(node.id) ||
        ancestorSelected ||
        (lockedDriveIds?.has(node.id) ?? false);
      const select: GoogleDriveTreeToggleChange[] = [];
      const unselect: GoogleDriveTreeToggleChange[] = [];

      if (!isChecked) {
        select.push({ node, pathLabel });
        onToggle({ select, unselect });
        return;
      }

      const selectedAncestor = [...ancestors]
        .reverse()
        .find(
          (ancestor) =>
            selectedDriveIds.has(ancestor.id) && !(lockedDriveIds?.has(ancestor.id) ?? false),
        );
      if (selectedAncestor) {
        const ancestorTrail = findAncestorTrail(rootsRef.current, treeKey(selectedAncestor)) ?? [];
        unselect.push({
          node: selectedAncestor,
          pathLabel: nodePathLabel(selectedAncestor, ancestorTrail),
        });
        for (const ancestor of ancestorTrail) {
          if (selectedDriveIds.has(ancestor.id) && !lockedDriveIds?.has(ancestor.id)) {
            const trail = findAncestorTrail(rootsRef.current, treeKey(ancestor)) ?? [];
            unselect.push({ node: ancestor, pathLabel: nodePathLabel(ancestor, trail) });
          }
        }

        const pathFromAncestor = [...ancestors.slice(ancestorTrail.length + 1), node];
        let current = selectedAncestor;
        for (const nextOnPath of pathFromAncestor) {
          for (const sibling of current.children) {
            if (sibling.id === nextOnPath.id || !sibling.selectable) {
              continue;
            }
            if (lockedDriveIds?.has(sibling.id) || selectedDriveIds.has(sibling.id)) {
              continue;
            }
            const siblingTrail = findAncestorTrail(rootsRef.current, treeKey(sibling)) ?? [];
            select.push({ node: sibling, pathLabel: nodePathLabel(sibling, siblingTrail) });
          }
          current = nextOnPath;
        }
      }

      unselect.push({ node, pathLabel });
      for (const child of collectSelectableDescendants(node)) {
        if (selectedDriveIds.has(child.id) && !lockedDriveIds?.has(child.id)) {
          const childTrail = findAncestorTrail(rootsRef.current, treeKey(child)) ?? [];
          unselect.push({ node: child, pathLabel: nodePathLabel(child, childTrail) });
        }
      }
      onToggle({ select, unselect });
    },
    [lockedDriveIds, onToggle, selectedDriveIds],
  );

  useEffect(() => {
    if (connectedOnly) {
      const nextItems = connectedItems ?? [];
      const signature = connectedItemsSignature(nextItems);
      if (signature === connectedSignatureRef.current && rootsRef.current.length > 0) {
        return;
      }
      connectedSignatureRef.current = signature;
      setRoots(buildConnectedTree(nextItems));
      return;
    }
    if (!drives || roots.length > 0) {
      return;
    }
    setRoots(buildRootNodes(drives));
  }, [connectedItems, connectedOnly, drives, roots.length]);

  function renderTree(nodes: GoogleDriveTreeNode[], pathPrefix: string, ancestorSelected: boolean) {
    return nodes.map((node) => {
      const key = treeKey(node);
      const pathLabel = pathPrefix ? `${pathPrefix}/${node.name}` : node.name;
      const isLocked = lockedDriveIds?.has(node.id) ?? false;
      const isSelected = isLocked || selectedDriveIds.has(node.id) || ancestorSelected;
      const isIndeterminate =
        !isSelected && node.isFolder && hasSelectedDescendant(node, selectedDriveIds);
      const isExpanding = expandingKeys.has(key);
      const expandLabel = intl.formatMessage(
        isExpanding
          ? googleDriveFolderManagementMessages.loadingFolder
          : node.expanded
            ? googleDriveFolderManagementMessages.collapseFolder
            : googleDriveFolderManagementMessages.expandFolder,
        { name: node.name },
      );
      return (
        <Box key={key} paddingStart="2u">
          <DriveFolderTreeRow
            node={node}
            pathLabel={pathLabel}
            disabled={disabled}
            isLocked={isLocked}
            isSelected={isSelected}
            isIndeterminate={isIndeterminate}
            isExpanding={isExpanding}
            expandLabel={expandLabel}
            onExpand={(nextNode) => void expandNode(nextNode)}
            onToggle={handleToggle}
          />
          {node.expanded ? (
            node.children.length > 0 ? (
              renderTree(node.children, pathLabel, isSelected)
            ) : (
              <Box paddingY="0.5u" paddingStart="6u">
                <TypographyP size="small" tone="subtle">
                  <FormattedMessage {...googleDriveFolderManagementMessages.emptyChildFolders} />
                </TypographyP>
              </Box>
            )
          ) : null}
        </Box>
      );
    });
  }

  if (!connectedOnly && isLoading) {
    return <Skeleton shape="control" height={40} />;
  }

  if (!connectedOnly && loadError) {
    return (
      <TypographyP size="small" tone="subtle">
        {loadError.message || intl.formatMessage(googleDriveFolderManagementMessages.browseFailed)}
      </TypographyP>
    );
  }

  return (
    <Rows spacing="1u">
      <ScrollArea maxHeight="medium" frame="outline">
        <Box paddingY="0.5u">{renderTree(roots, "", false)}</Box>
      </ScrollArea>
      {failure.notice}
    </Rows>
  );
}
