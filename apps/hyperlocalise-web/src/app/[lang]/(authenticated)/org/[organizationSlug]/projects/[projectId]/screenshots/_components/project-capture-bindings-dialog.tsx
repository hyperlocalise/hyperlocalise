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
import { MessageText } from "@/components/content-editor/message-format/message-text";
import { useEffect, useState, type ReactNode } from "react";
import { InfoIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { ScrollArea } from "@/components/ui/scroll-area";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Text } from "@/components/ui/typography";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  ProjectCaptureNode,
  ProjectCaptureNodeStatus,
  ProjectCaptureNodeString,
} from "@/lib/visual-context/project-captures.types";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { SearchField } from "@/components/ui/search-field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { projectCapturesSectionMessages as messages } from "./project-captures-section.messages";
import type { ProjectScreenshotKeyOption } from "./project-screenshots-match-dialog";

const SEARCH_DEBOUNCE_MS = 300;

const STATUS: Record<ProjectCaptureNodeStatus, { label: MessageDescriptor; kind: StatusKind }> = {
  bound: { label: messages.statusBound, kind: "done" },
  unbound: { label: messages.statusUnbound, kind: "queued" },
  ambiguous: { label: messages.statusAmbiguous, kind: "problem" },
  not_found: { label: messages.statusNotFound, kind: "failed" },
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
  /** The `notice` of `useFailureNotice`, shown above the buttons. */
  failure?: ReactNode;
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
          <Box
            display="flex"
            alignY="start"
            spacing="1u"
            borderRadius="medium"
            background="info"
            paddingX="1.5u"
            paddingY="1u"
            textSize="small"
            textTone="info"
          >
            <InfoIcon className="mt-0.5 size-4 shrink-0" />
            <FormattedMessage
              {...(inherited ? messages.bindingsInherited : messages.bindingsReadOnly)}
            />
          </Box>
        ) : null}
        <ScrollArea overscroll="contain" bleed="0.5u" maxHeight="screen">
          {isError ? (
            <Text size="small" tone="critical">
              <FormattedMessage {...messages.bindingsLoadFailed} />
            </Text>
          ) : isLoading || !nodes ? (
            <Rows spacing="1u">
              <Skeleton height={16} />
              <Skeleton height={16} />
            </Rows>
          ) : nodes.length === 0 ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.bindingsEmpty} />
            </Text>
          ) : (
            <List variant="divided" density="compact" frame="outline">
              {nodes.map((node) => (
                <NodeRow key={node.nodeId} node={node} {...props} />
              ))}
            </List>
          )}
        </ScrollArea>
        {props.failure}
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
    <Box minWidth="0" flexSize="grow">
      <Tooltip whenTruncated>
        <TooltipTrigger render={<Text lineClamp={1} size="small" />}>
          <MessageText text={value.sourceText} />
        </TooltipTrigger>
        <TooltipContent>{value.sourceText}</TooltipContent>
      </Tooltip>
      <Text lineClamp={1} font="mono" size="xsmall" tone="subtle">
        {value.sourcePath ? `${value.sourcePath} · ` : ""}
        {value.key}
      </Text>
    </Box>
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
        <Row spacing="1u" alignY="center">
          <Tooltip whenTruncated>
            <TooltipTrigger
              render={
                <Text
                  tagName="span"
                  minWidth="0"
                  flexSize="grow"
                  lineClamp={1}
                  font="mono"
                  size="xsmall"
                />
              }
            >
              {node.key}
            </TooltipTrigger>
            <TooltipContent>{node.key}</TooltipContent>
          </Tooltip>
          <Text tagName="span" font="mono" size="xsmall" tone="subtle">
            #{node.nodeId}
          </Text>
          <StatusBadge status={status.kind}>
            <FormattedMessage {...status.label} />
          </StatusBadge>
        </Row>
        {node.binding ? (
          <Row spacing="1u" alignY="center">
            <StringLine value={node.binding} />
            {canChange ? (
              <Button
                size="sm"
                variant="ghost"
                pending={isPending}
                disabled={isSaving}
                onClick={() => onBind(node.nodeId, null)}
              >
                <FormattedMessage {...messages.unbind} />
              </Button>
            ) : null}
          </Row>
        ) : (
          <>
            {help ? (
              <Text size="xsmall" tone="subtle">
                <FormattedMessage {...help} values={{ branch: branchName }} />
              </Text>
            ) : null}
            {node.candidates.map((candidate) => (
              <Row key={candidate.translationKeyId} spacing="1u" alignY="center">
                <StringLine value={candidate} />
                {canChange ? (
                  <Button
                    size="sm"
                    variant="outline"
                    pending={isPending}
                    disabled={isSaving}
                    onClick={() => onBind(node.nodeId, candidate.translationKeyId)}
                  >
                    <FormattedMessage {...messages.bind} />
                  </Button>
                ) : null}
              </Row>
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
    <Box
      display="flex"
      flexDirection="column"
      spacing="1u"
      borderRadius="medium"
      background="faint"
      padding="1u"
    >
      <SearchField
        value={search}
        onValueChange={setSearch}
        label={intl.formatMessage(messages.searchStrings)}
        placeholder={intl.formatMessage(messages.searchStrings)}
      />
      {results === null ? (
        <Skeleton height={8} />
      ) : results.length === 0 ? (
        <Box tagName="p" paddingX="0.5u" textSize="xsmall" textTone="subtle">
          <FormattedMessage {...messages.noStringsFound} />
        </Box>
      ) : (
        <List spacing="0.5u" maxHeight="medium">
          {results.map((option) => (
            <ListItem key={option.id}>
              <Row spacing="1u" alignY="center">
                <Column alignY="center">
                  <Text lineClamp={1} size="small">
                    <MessageText text={option.sourceText} />
                  </Text>
                  <Text lineClamp={1} font="mono" size="xsmall" tone="subtle">
                    {option.key}
                  </Text>
                </Column>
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
    </Box>
  );
}
