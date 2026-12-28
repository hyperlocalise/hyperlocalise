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
import { useMemo, useState } from "react";
import { CaretDownIcon, CaretRightIcon, FolderIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ProjectsIcon } from "@/components/ui/app-icons";
import { List } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { OptionRow } from "@/components/ui/option-row";
import { PropertyMenu } from "@/components/ui/property-menu";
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
import {
  resolveProjectIcon,
  type ProjectIcon,
} from "@/packages/projects/choosing-project-icons/project-icon";
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";

import { sourceFilePickerDialogMessages as messages } from "./source-file-picker-dialog.messages";
import { SOURCE_PATH_LIMIT, type SourcePaths } from "./source-paths";

export type SourceUploadPickerProject = {
  id: string;
  name: string;
  icon?: ProjectIcon | null;
};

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

/** The project the picker starts with: the trigger's, or the only one there is. */
export function firstProjectToBrowse(
  projects: readonly SourceUploadPickerProject[],
  projectId: string | undefined,
): string | undefined {
  return (
    projects.find((project) => project.id === projectId)?.id ??
    (projects.length === 1 ? projects[0]!.id : undefined)
  );
}

type SourceFilePickerDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projects: readonly SourceUploadPickerProject[];
  /** The project being browsed, which the app loads the files of. */
  projectId: string | undefined;
  onProjectChange: (projectId: string) => void;
  /** The trigger's current patterns; the ones the picker can read start checked. */
  patterns: readonly string[];
  /** How many picks fit beside the trigger's hand-written patterns. */
  maxPicks: number;
  files: SourcePaths;
  onConfirm: (result: { projectId: string; picks: SourcePathPick[] }) => void;
};

/**
 * Pick a project, then check folders and files in it. A checked folder covers everything in it,
 * including files added later. Confirming hands back the picks; the caller writes them as patterns.
 */
export function SourceFilePickerDialog(props: SourceFilePickerDialogProps) {
  // Each time it opens it starts with the trigger's patterns, and keeps the picks while it fades out.
  const [opened, setOpened] = useState({ open: props.open, count: 0 });
  if (opened.open !== props.open) {
    setOpened({ open: props.open, count: opened.count + (props.open ? 1 : 0) });
  }
  return <PickerForm key={opened.count} {...props} />;
}

function PickerForm({
  open,
  onOpenChange,
  projects,
  projectId,
  onProjectChange,
  patterns,
  maxPicks,
  files,
  onConfirm,
}: SourceFilePickerDialogProps) {
  const intl = useIntl();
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
    onProjectChange(nextProjectId);
    setPicks(nextPicks);
    setExpanded(foldersAbovePicks(nextPicks));
    setSearch("");
  };

  const { paths } = files;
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
                <FolderIcon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
              ) : (
                <FileKindIcon path={node.path} />
              )}
              <MiddleCutText>{node.name}</MiddleCutText>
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
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      showDescription
      top={
        <>
          <OptionRow
            label={<FormattedMessage {...messages.projectLabel} />}
            help={projects.length === 0 ? <FormattedMessage {...messages.noProjects} /> : null}
          >
            <PropertyMenu
              showCaret
              name={intl.formatMessage(messages.projectLabel)}
              value={selectedProject?.name ?? intl.formatMessage(messages.projectPlaceholder)}
              empty={!selectedProject}
              icon={selectedProject ? projectIconTile(selectedProject) : <ProjectsIcon />}
              disabled={projects.length === 0}
              searchPlaceholder={intl.formatMessage(messages.searchProjects)}
              groups={[
                {
                  id: "projects",
                  options: projects.map((project) => ({
                    value: project.id,
                    label: project.name,
                    icon: projectIconTile(project),
                    checked: project.id === projectId,
                    onSelect: () => switchProject(project.id),
                  })),
                },
              ]}
            />
          </OptionRow>
          {projectId ? (
            <SearchField
              value={search}
              onValueChange={setSearch}
              label={intl.formatMessage(messages.searchLabel)}
              placeholder={intl.formatMessage(messages.searchPlaceholder)}
            />
          ) : null}
        </>
      }
      properties={
        picks.length > 0 ? (
          <ScrollArea overscroll="contain" maxHeight="xsmall">
            <List
              direction="row"
              spacing="1u"
              aria-label={intl.formatMessage(messages.selectedLabel, { count: picks.length })}
            >
              {picks.map((pick) => (
                <PickedPath
                  key={`${pick.kind}:${pick.path}`}
                  pick={pick}
                  onRemove={() =>
                    setPicks((current) =>
                      current.filter(
                        (existing) => !(existing.kind === pick.kind && existing.path === pick.path),
                      ),
                    )
                  }
                />
              ))}
            </List>
          </ScrollArea>
        ) : null
      }
      errors={[tooMany ? intl.formatMessage(messages.tooMany, { max: maxPicks }) : undefined]}
      note={
        projectId ? (
          <FormattedMessage {...messages.selectedLabel} values={{ count: picks.length }} />
        ) : null
      }
      submitLabel={<FormattedMessage {...messages.confirm} />}
      submitDisabled={!projectId || tooMany}
      onSubmit={() => {
        if (projectId) onConfirm({ projectId, picks });
      }}
    >
      {!projectId ? null : !paths && !files.failed ? (
        <Box display="flex" alignY="center" alignX="center" paddingY="4u" spacing="1u">
          <Spinner />
          <Text tagName="span" size="small" tone="subtle">
            <FormattedMessage {...messages.loading} />
          </Text>
        </Box>
      ) : !paths ? (
        <LoadError
          title={<FormattedMessage {...messages.loadFailed} />}
          onRetry={files.onRetry}
          frame="none"
        />
      ) : visibleTree.length === 0 ? (
        <Box display="flex" alignX="center" paddingY="4u">
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...(tree.length === 0 ? messages.noFiles : messages.noSearchResults)}
            />
          </Text>
        </Box>
      ) : (
        <List spacing="0" aria-label={intl.formatMessage(messages.treeLabel)}>
          {renderNodes(visibleTree, 0)}
        </List>
      )}
      {paths && paths.length >= SOURCE_PATH_LIMIT ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.truncated} values={{ limit: SOURCE_PATH_LIMIT }} />
        </Text>
      ) : null}
    </FormDialog>
  );
}

const projectIconTile = ({ id, icon }: SourceUploadPickerProject) => (
  <ProjectIconTile icon={resolveProjectIcon(icon, id)} size="2xs" />
);

function PickedPath({ pick, onRemove }: { pick: SourcePathPick; onRemove: () => void }) {
  const intl = useIntl();
  const label = pick.kind === "folder" ? `${pick.path}/` : pick.path;
  return (
    <Box
      tagName="li"
      display="flex"
      minWidth="0"
      alignY="center"
      spacing="0.5u"
      borderRadius="standard"
      background="muted"
      paddingY="0.25u"
      paddingStart="1u"
      paddingEnd="0.25u"
      textSize="xsmall"
    >
      {pick.kind === "folder" ? (
        <FolderIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      ) : (
        <FileKindIcon path={pick.path} size="small" />
      )}
      <MiddleCutText>{label}</MiddleCutText>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={intl.formatMessage(messages.removePick, { name: label })}
        onClick={onRemove}
      >
        <XIcon aria-hidden />
      </Button>
    </Box>
  );
}
