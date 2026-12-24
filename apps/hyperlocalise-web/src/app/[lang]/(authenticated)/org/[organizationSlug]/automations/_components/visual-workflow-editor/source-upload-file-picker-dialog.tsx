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
import { useMemo, useState } from "react";
import { CaretDownIcon, CaretRightIcon, FileIcon, FolderIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { List } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { SearchField } from "@/components/ui/search-field";
import { cn } from "@/lib/primitives/cn";
import {
  buildSourcePathTree,
  collapseSourcePathPicks,
  sourcePathPatternToPick,
  type SourcePathPick,
  type SourcePathTreeNode,
} from "@/lib/visual-workflows/editor/source-path-picks";

import { sourceUploadFilePickerDialogMessages as messages } from "./source-upload-file-picker-dialog.messages";
import {
  SOURCE_UPLOAD_FILE_LIMIT,
  useSourceUploadProjectPaths,
  type SourceUploadProjectFiles,
} from "./source-upload-project-files";

export type SourceUploadPickerProject = { id: string; name: string };

type PickState = { checked: boolean | "indeterminate"; inherited: boolean };

function isUnder(path: string, folder: string) {
  return path.startsWith(`${folder}/`);
}

function pickState(node: SourcePathTreeNode, picks: readonly SourcePathPick[]): PickState {
  const folders = picks.filter((pick) => pick.kind === "folder");
  if (folders.some((pick) => isUnder(node.path, pick.path))) {
    return { checked: true, inherited: true };
  }
  if (picks.some((pick) => pick.kind === node.kind && pick.path === node.path)) {
    return { checked: true, inherited: false };
  }
  if (node.kind === "folder" && picks.some((pick) => isUnder(pick.path, node.path))) {
    return { checked: "indeterminate", inherited: false };
  }
  return { checked: false, inherited: false };
}

/** Keeps nodes whose path contains the query, and the folders that lead to them. */
function filterTree(nodes: SourcePathTreeNode[], query: string): SourcePathTreeNode[] {
  if (!query) return nodes;
  return nodes.flatMap((node) => {
    if (node.path.toLowerCase().includes(query)) return [node];
    const children = filterTree(node.children, query);
    return children.length > 0 ? [{ ...node, children }] : [];
  });
}

/** Folders that hold a pick start open, so a person sees what is already chosen. */
function foldersAbovePicks(picks: readonly SourcePathPick[]): Set<string> {
  const open = new Set<string>();
  for (const pick of picks) {
    const segments = pick.path.split("/");
    for (let index = 1; index < segments.length; index++) {
      open.add(segments.slice(0, index).join("/"));
    }
  }
  return open;
}

/**
 * Pick a project, then check folders and files in it. A checked folder covers everything in it,
 * including files added later. Confirming hands back the picks; the caller writes them as patterns.
 */
export function SourceUploadFilePickerDialog({
  open,
  onOpenChange,
  projects,
  initialProjectId,
  patterns,
  maxPicks,
  projectFiles,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projects: readonly SourceUploadPickerProject[];
  initialProjectId?: string;
  /** The trigger's current patterns; the ones the picker can read start checked. */
  patterns: readonly string[];
  /** How many picks fit beside the trigger's hand-written patterns. */
  maxPicks: number;
  projectFiles: SourceUploadProjectFiles;
  onConfirm: (result: { projectId: string; picks: SourcePathPick[] }) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl">
        {open ? (
          <PickerBody
            projects={projects}
            initialProjectId={initialProjectId}
            patterns={patterns}
            maxPicks={maxPicks}
            projectFiles={projectFiles}
            onCancel={() => onOpenChange(false)}
            onConfirm={onConfirm}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function PickerBody({
  projects,
  initialProjectId,
  patterns,
  maxPicks,
  projectFiles,
  onCancel,
  onConfirm,
}: {
  projects: readonly SourceUploadPickerProject[];
  initialProjectId?: string;
  patterns: readonly string[];
  maxPicks: number;
  projectFiles: SourceUploadProjectFiles;
  onCancel: () => void;
  onConfirm: (result: { projectId: string; picks: SourcePathPick[] }) => void;
}) {
  const intl = useIntl();
  const [projectId, setProjectId] = useState<string | undefined>(
    () =>
      projects.find((project) => project.id === initialProjectId)?.id ??
      (projects.length === 1 ? projects[0]!.id : undefined),
  );
  const [picks, setPicks] = useState<SourcePathPick[]>(() =>
    collapseSourcePathPicks(
      patterns.flatMap((pattern) => {
        const pick = sourcePathPatternToPick(pattern);
        return pick ? [pick] : [];
      }),
    ),
  );
  const [expanded, setExpanded] = useState<Set<string>>(() => foldersAbovePicks(picks));
  const [search, setSearch] = useState("");
  // Picks belong to the project they were made in; switching back brings them back.
  const [picksByProject, setPicksByProject] = useState<ReadonlyMap<string, SourcePathPick[]>>(
    () => new Map(),
  );

  const switchProject = (nextProjectId: string) => {
    if (nextProjectId === projectId) return;
    const saved = new Map(picksByProject);
    if (projectId) saved.set(projectId, picks);
    // The first project chosen keeps the trigger's earlier picks.
    const nextPicks = saved.get(nextProjectId) ?? (projectId ? [] : picks);
    setPicksByProject(saved);
    setProjectId(nextProjectId);
    setPicks(nextPicks);
    setExpanded(foldersAbovePicks(nextPicks));
    setSearch("");
  };

  const filesQuery = useSourceUploadProjectPaths(projectFiles, projectId);
  const paths = filesQuery.data;
  const tree = useMemo(() => buildSourcePathTree(paths ?? []), [paths]);
  const query = search.trim().toLowerCase();
  const visibleTree = useMemo(() => filterTree(tree, query), [tree, query]);
  const tooMany = picks.length > maxPicks;

  const toggle = (node: SourcePathTreeNode, checked: boolean) => {
    setPicks((current) => {
      const withoutNode = current.filter(
        (pick) => !(pick.kind === node.kind && pick.path === node.path),
      );
      if (!checked) return withoutNode;
      // A checked folder replaces the picks inside it.
      const kept =
        node.kind === "folder"
          ? withoutNode.filter((pick) => !isUnder(pick.path, node.path))
          : withoutNode;
      return [...kept, { kind: node.kind, path: node.path }];
    });
  };

  const toggleOpen = (path: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  const renderNodes = (nodes: SourcePathTreeNode[], depth: number) =>
    nodes.map((node) => {
      const state = pickState(node, picks);
      const isOpen = Boolean(query) || expanded.has(node.path);
      const checkboxId = `vw-source-pick-${node.kind}-${node.path}`;
      return (
        <Box tagName="li" key={`${node.kind}:${node.path}`}>
          <div
            className="flex min-h-8 items-center gap-1.5 rounded-md pe-2 hover:bg-accent-muted"
            style={{ paddingInlineStart: `${depth * 16 + 4}px` }}
          >
            {node.kind === "folder" ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-expanded={isOpen}
                aria-label={intl.formatMessage(
                  isOpen ? messages.closeFolder : messages.openFolder,
                  {
                    name: node.name,
                  },
                )}
                onClick={() => toggleOpen(node.path)}
              >
                {isOpen ? <CaretDownIcon aria-hidden /> : <CaretRightIcon aria-hidden />}
              </Button>
            ) : (
              <span aria-hidden className="size-6 shrink-0" />
            )}
            <Checkbox
              id={checkboxId}
              aria-label={node.path}
              checked={state.checked}
              disabled={state.inherited}
              onCheckedChange={(checked) => toggle(node, checked === true)}
            />
            <label
              htmlFor={checkboxId}
              className={cn(
                "flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 py-1 text-sm",
                state.inherited && "cursor-default text-muted-foreground",
              )}
            >
              {node.kind === "folder" ? (
                <FolderIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              ) : (
                <FileIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              )}
              <Text tagName="span" lineClamp={1} font="mono" size="xsmall">
                {node.name}
              </Text>
              {state.checked === true && !state.inherited && node.kind === "folder" ? (
                <Box tagName="span" flexSize="fixed" pushToEnd textSize="xsmall" textTone="subtle">
                  <FormattedMessage {...messages.wholeFolder} />
                </Box>
              ) : null}
            </label>
          </div>
          {node.kind === "folder" && isOpen ? (
            <List spacing="0">{renderNodes(node.children, depth + 1)}</List>
          ) : null}
        </Box>
      );
    });

  const selectedProject = projects.find((project) => project.id === projectId);

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          <FormattedMessage {...messages.title} />
        </DialogTitle>
        <DialogDescription>
          <FormattedMessage {...messages.description} />
        </DialogDescription>
      </DialogHeader>

      <Box display="grid" minWidth="0" spacing="1.5u">
        <Box display="grid" spacing="0.75u">
          <Label htmlFor="vw-source-picker-project">
            <FormattedMessage {...messages.projectLabel} />
          </Label>
          {projects.length > 0 ? (
            <Select
              value={projectId ?? null}
              items={projects.map((project) => ({ value: project.id, label: project.name }))}
              onValueChange={(value) => {
                if (value) switchProject(value);
              }}
            >
              <SelectTrigger id="vw-source-picker-project" width="full">
                <SelectValue placeholder={intl.formatMessage(messages.projectPlaceholder)}>
                  {selectedProject?.name}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {projects.map((project) => (
                  <SelectItem key={project.id} value={project.id} label={project.name}>
                    {project.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Text size="xsmall" tone="subtle">
              <FormattedMessage {...messages.noProjects} />
            </Text>
          )}
        </Box>

        {projectId ? (
          <>
            <SearchField
              value={search}
              onValueChange={setSearch}
              label={intl.formatMessage(messages.searchLabel)}
              placeholder={intl.formatMessage(messages.searchPlaceholder)}
            />
            <ScrollArea overscroll="contain" height="medium" frame="outline">
              <Box padding="0.5u">
                {filesQuery.isPending ? (
                  <Box
                    display="flex"
                    height="full"
                    alignY="center"
                    alignX="center"
                    spacing="1u"
                    textSize="xsmall"
                    textTone="subtle"
                  >
                    <Spinner />
                    <FormattedMessage {...messages.loading} />
                  </Box>
                ) : filesQuery.isError ? (
                  <LoadError
                    title={<FormattedMessage {...messages.loadFailed} />}
                    onRetry={() => void filesQuery.refetch()}
                    frame="none"
                  />
                ) : tree.length === 0 ? (
                  <Box
                    tagName="p"
                    display="flex"
                    height="full"
                    alignY="center"
                    alignX="center"
                    textSize="xsmall"
                    textTone="subtle"
                  >
                    <FormattedMessage {...messages.noFiles} />
                  </Box>
                ) : visibleTree.length === 0 ? (
                  <Box
                    tagName="p"
                    display="flex"
                    height="full"
                    alignY="center"
                    alignX="center"
                    textSize="xsmall"
                    textTone="subtle"
                  >
                    <FormattedMessage {...messages.noSearchResults} />
                  </Box>
                ) : (
                  <List spacing="0" aria-label={intl.formatMessage(messages.treeLabel)}>
                    {renderNodes(visibleTree, 0)}
                  </List>
                )}
              </Box>
            </ScrollArea>
            {paths && paths.length >= SOURCE_UPLOAD_FILE_LIMIT ? (
              <Text size="xsmall" tone="subtle">
                <FormattedMessage
                  {...messages.truncated}
                  values={{ limit: SOURCE_UPLOAD_FILE_LIMIT }}
                />
              </Text>
            ) : null}
          </>
        ) : null}

        {picks.length > 0 ? (
          <Box display="grid" spacing="0.75u">
            <Text size="xsmall" weight="medium" tone="content">
              <FormattedMessage {...messages.selectedLabel} values={{ count: picks.length }} />
            </Text>
            <ScrollArea overscroll="contain" maxHeight="xsmall">
              <List direction="row" spacing="0.75u">
                {picks.map((pick) => {
                  const label = pick.kind === "folder" ? `${pick.path}/` : pick.path;
                  const Icon = pick.kind === "folder" ? FolderIcon : FileIcon;
                  return (
                    <Box
                      tagName="li"
                      key={`${pick.kind}:${pick.path}`}
                      display="flex"
                      minWidth="0"
                      alignY="center"
                      spacing="0.5u"
                      borderRadius="standard"
                      background="muted"
                      paddingY="0.25u"
                      paddingStart="1u"
                      paddingEnd="0.25u"
                    >
                      <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                      <Text tagName="span" lineClamp={1} font="mono" size="xsmall">
                        {label}
                      </Text>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label={intl.formatMessage(messages.removePick, { name: label })}
                        onClick={() =>
                          setPicks((current) =>
                            current.filter(
                              (existing) =>
                                !(existing.kind === pick.kind && existing.path === pick.path),
                            ),
                          )
                        }
                      >
                        <XIcon aria-hidden />
                      </Button>
                    </Box>
                  );
                })}
              </List>
            </ScrollArea>
          </Box>
        ) : null}
        {tooMany ? (
          <Text size="xsmall" tone="critical">
            <FormattedMessage {...messages.tooMany} values={{ max: maxPicks }} />
          </Text>
        ) : null}
      </Box>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          <FormattedMessage {...messages.cancel} />
        </Button>
        <Button
          type="button"
          disabled={!projectId || tooMany}
          onClick={() => projectId && onConfirm({ projectId, picks })}
        >
          <FormattedMessage {...messages.confirm} />
        </Button>
      </DialogFooter>
    </>
  );
}
