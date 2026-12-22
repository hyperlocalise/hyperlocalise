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
import { useEffect, useState } from "react";
import { InfoIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import type {
  ProjectCaptureNode,
  ProjectCaptureNodeStatus,
  ProjectCaptureNodeString,
} from "@/lib/visual-context/project-captures.types";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";

import { projectCapturesSectionMessages as messages } from "./project-captures-section.messages";
import type { ProjectScreenshotKeyOption } from "./project-screenshots-match-dialog";

const SEARCH_DEBOUNCE_MS = 300;

const STATUS: Record<
  ProjectCaptureNodeStatus,
  { label: MessageDescriptor; variant: "secondary" | "warning" | "destructive" | "outline" }
> = {
  bound: { label: messages.statusBound, variant: "secondary" },
  unbound: { label: messages.statusUnbound, variant: "outline" },
  ambiguous: { label: messages.statusAmbiguous, variant: "warning" },
  not_found: { label: messages.statusNotFound, variant: "destructive" },
};

export type ProjectCaptureBindingsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  branchName: string;
  nodes: ProjectCaptureNode[] | undefined;
  isLoading: boolean;
  isError: boolean;
  /** The person can manage and the capture is on the branch being viewed. */
  canChange: boolean;
  /** A main capture listed on a version branch. */
  inherited: boolean;
  /**
   * The node whose binding is being saved. Bindings are saved one at a time, so every row
   * waits while one is.
   */
  pendingNodeId: string | null;
  onBind: (nodeId: string, translationKeyId: string | null) => void;
  onSearchKeys: (search: string, signal: AbortSignal) => Promise<ProjectScreenshotKeyOption[]>;
};

export function ProjectCaptureBindingsDialog(props: ProjectCaptureBindingsDialogProps) {
  const { open, onOpenChange, name, nodes, isLoading, isError, canChange, inherited } = props;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="2xl">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.bindingsTitle} values={{ name }} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.bindingsDescription} />
          </DialogDescription>
        </DialogHeader>
        {!canChange ? (
          <div className="flex items-start gap-2 rounded-lg bg-info-muted px-3 py-2 text-sm text-info">
            <InfoIcon className="mt-0.5 size-4 shrink-0" />
            <FormattedMessage
              {...(inherited ? messages.bindingsInherited : messages.bindingsReadOnly)}
            />
          </div>
        ) : null}
        <div className="-mx-1 max-h-[60vh] overflow-y-auto px-1">
          {isError ? (
            <p className="text-sm text-destructive">
              <FormattedMessage {...messages.bindingsLoadFailed} />
            </p>
          ) : isLoading || !nodes ? (
            <div className="flex flex-col gap-2">
              <Skeleton height={16} />
              <Skeleton height={16} />
            </div>
          ) : nodes.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              <FormattedMessage {...messages.bindingsEmpty} />
            </p>
          ) : (
            <List variant="divided" density="compact" frame="outline">
              {nodes.map((node) => (
                <NodeRow key={node.nodeId} node={node} {...props} />
              ))}
            </List>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            <FormattedMessage {...messages.close} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StringLine({ value }: { value: ProjectCaptureNodeString }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm" title={value.sourceText}>
        {value.sourceText}
      </p>
      <p className="truncate font-mono text-xs text-muted-foreground">
        {value.sourcePath ? `${value.sourcePath} · ` : ""}
        {value.key}
      </p>
    </div>
  );
}

function NodeRow({
  node,
  branchName,
  canChange,
  pendingNodeId,
  onBind,
  onSearchKeys,
}: ProjectCaptureBindingsDialogProps & { node: ProjectCaptureNode }) {
  const status = STATUS[node.status];
  const isPending = pendingNodeId === node.nodeId;
  const isSaving = pendingNodeId !== null;
  const help =
    node.status === "not_found"
      ? messages.notFoundHelp
      : node.status === "ambiguous"
        ? messages.ambiguousHelp
        : node.status === "unbound"
          ? messages.unboundHelp
          : null;
  return (
    <ListItem>
      <Rows spacing="1u">
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate font-mono text-xs" title={node.key}>
            {node.key}
          </span>
          <span className="font-mono text-xs text-muted-foreground">#{node.nodeId}</span>
          <Badge variant={status.variant}>
            <FormattedMessage {...status.label} />
          </Badge>
        </div>
        {node.binding ? (
          <div className="flex items-center gap-2">
            <StringLine value={node.binding} />
            {canChange ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={isSaving}
                onClick={() => onBind(node.nodeId, null)}
              >
                {isPending ? <Spinner /> : null}
                <FormattedMessage {...messages.unbind} />
              </Button>
            ) : null}
          </div>
        ) : (
          <>
            {help ? (
              <p className="text-xs text-muted-foreground">
                <FormattedMessage {...help} values={{ branch: branchName }} />
              </p>
            ) : null}
            {node.candidates.map((candidate) => (
              <div key={candidate.translationKeyId} className="flex items-center gap-2">
                <StringLine value={candidate} />
                {canChange ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={isSaving}
                    onClick={() => onBind(node.nodeId, candidate.translationKeyId)}
                  >
                    {isPending ? <Spinner /> : null}
                    <FormattedMessage {...messages.bind} />
                  </Button>
                ) : null}
              </div>
            ))}
            {canChange && node.status === "not_found" ? (
              <ProjectCaptureStringSearch
                initial={node.key}
                disabled={isSaving}
                onSearchKeys={onSearchKeys}
                onPick={(id) => onBind(node.nodeId, id)}
              />
            ) : null}
          </>
        )}
      </Rows>
    </ListItem>
  );
}

/** Searches the branch's strings by key or text and picks one. */
export function ProjectCaptureStringSearch({
  initial,
  disabled,
  onSearchKeys,
  onPick,
}: {
  initial: string;
  disabled: boolean;
  onSearchKeys: ProjectCaptureBindingsDialogProps["onSearchKeys"];
  onPick: (translationKeyId: string) => void;
}) {
  const intl = useIntl();
  const [search, setSearch] = useState(initial);
  const [results, setResults] = useState<ProjectScreenshotKeyOption[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      onSearchKeys(search.trim(), controller.signal)
        .then(setResults)
        .catch(() => {
          if (!controller.signal.aborted) setResults([]);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [search, onSearchKeys]);

  return (
    <div className="flex flex-col gap-1.5 rounded-lg bg-muted/50 p-2">
      <div className="relative">
        <MagnifyingGlassIcon className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          className="ps-8"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={intl.formatMessage(messages.searchStrings)}
          aria-label={intl.formatMessage(messages.searchStrings)}
        />
      </div>
      {results === null ? (
        <Skeleton height={8} />
      ) : results.length === 0 ? (
        <p className="px-1 text-xs text-muted-foreground">
          <FormattedMessage {...messages.noStringsFound} />
        </p>
      ) : (
        <List spacing="0.5u" maxHeight="medium">
          {results.map((option) => (
            <ListItem key={option.id}>
              <Row spacing="1u" alignY="center">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{option.sourceText}</p>
                  <p className="truncate font-mono text-xs text-muted-foreground">{option.key}</p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={disabled}
                  onClick={() => onPick(option.id)}
                >
                  <FormattedMessage {...messages.bind} />
                </Button>
              </Row>
            </ListItem>
          ))}
        </List>
      )}
    </div>
  );
}
