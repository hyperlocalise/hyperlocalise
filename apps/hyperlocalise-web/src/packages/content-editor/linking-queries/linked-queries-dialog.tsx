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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { LinkBreakIcon, LinkIcon, PlusIcon } from "@phosphor-icons/react";

import { ForwardIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { issueStatusLabel } from "@/packages/queries/tracking-queries/issue-labels";
import { IssueStatusIcon } from "@/packages/queries/tracking-queries/issue-status-icon";

import { contentEditorLinkedIssuesDialogMessages as messages } from "./linked-queries-dialog.messages";

export type LinkedQuery = {
  id: string;
  title: string;
  status: string;
  identifier?: string | null;
  assignee?: string | null;
  assigneeUserId?: string | null;
};

export type LinkableQuery = {
  id: string;
  title: string;
  status: string;
  /** Set when it is linked to another string, whose key is `key`. */
  translationKeyId?: string | null;
  key?: string | null;
};

/** The queries about a string: open one, unlink it, link another, or create one. */
export function ContentEditorLinkedQueriesDialog({
  open,
  onOpenChange,
  failure,
  canLink,
  queries,
  isLoading = false,
  failed = false,
  onRetry,
  queryHref,
  isUnlinked,
  markOf,
  onCreate,
  onLink,
  isLinking = false,
  onUnlink,
  unlinkingId,
  picker,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What went wrong with linking or unlinking. */
  failure?: ReactNode;
  /** False for a string that queries can't be linked to. */
  canLink: boolean;
  /** Also the one that was just unlinked, so that people can take it back. */
  queries: readonly LinkedQuery[];
  isLoading?: boolean;
  failed?: boolean;
  onRetry: () => void;
  queryHref: (queryId: string) => string;
  isUnlinked: (queryId: string) => boolean;
  /** What just happened to a query, shown in place of its details. */
  markOf: (queryId: string) => ReactNode;
  /** Left out while no string is open. */
  onCreate?: () => void;
  onLink: (queryId: string) => void;
  isLinking?: boolean;
  onUnlink: (queryId: string) => void;
  unlinkingId?: string;
  /** The list of queries to link. */
  picker: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    search: string;
    onSearchChange: (search: string) => void;
    queries: readonly LinkableQuery[];
    isLoading: boolean;
    failed: boolean;
    onRetry: () => void;
  };
}) {
  const intl = useIntl();

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      failure={failure}
      otherAction={
        <Row spacing="1u" wrap="wrap" width="auto">
          <Button disabled={!onCreate} onClick={onCreate}>
            <PlusIcon data-icon="inline-start" />
            <FormattedMessage {...messages.createIssue} />
          </Button>
          {canLink ? (
            <Popover open={picker.open} onOpenChange={picker.onOpenChange}>
              <PopoverTrigger render={<Button variant="outline" disabled={!onCreate} />}>
                <LinkIcon data-icon="inline-start" />
                <FormattedMessage {...messages.linkExisting} />
              </PopoverTrigger>
              <PopoverContent width="lg" padding="0" align="start">
                <Command filter={false} query={picker.search} onQueryChange={picker.onSearchChange}>
                  <CommandInput placeholder={intl.formatMessage(messages.searchIssues)} />
                  <CommandList>
                    {picker.isLoading || picker.failed ? null : (
                      <CommandGroup>
                        {picker.queries.map((issue) => (
                          <CommandItem
                            key={issue.id}
                            value={issue.id}
                            disabled={isLinking}
                            onSelect={() => onLink(issue.id)}
                          >
                            <IssueStatusIcon status={issue.status} />
                            <Box tagName="span" minWidth="0" flexSize="fill">
                              <Text
                                tagName="span"
                                display="block"
                                size="inherit"
                                dir="auto"
                                lang=""
                                breakBehavior="anywhere"
                              >
                                {issue.title}
                              </Text>
                              {issue.translationKeyId && issue.key ? (
                                <Text
                                  tagName="span"
                                  display="block"
                                  size="xsmall"
                                  tone="subtle"
                                  breakBehavior="anywhere"
                                >
                                  <FormattedMessage
                                    {...messages.linkedElsewhere}
                                    values={{ key: issue.key }}
                                  />
                                </Text>
                              ) : null}
                            </Box>
                            <Text tagName="span" size="xsmall" tone="subtle">
                              {issueStatusLabel(intl, issue.status)}
                            </Text>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    )}
                  </CommandList>
                  <CommandEmpty>
                    {picker.isLoading ? (
                      <Row spacing="0" alignX="center" width="auto">
                        <Spinner />
                      </Row>
                    ) : picker.failed ? (
                      <LoadError
                        size="compact"
                        frame="none"
                        title={<FormattedMessage {...messages.searchError} />}
                        onRetry={picker.onRetry}
                      />
                    ) : (
                      <FormattedMessage {...messages.noMatches} />
                    )}
                  </CommandEmpty>
                </Command>
              </PopoverContent>
            </Popover>
          ) : null}
        </Row>
      }
      closeOnly={<FormattedMessage {...messages.close} />}
    >
      {!canLink ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.linkingUnavailable} />
        </Text>
      ) : isLoading ? (
        <Box display="flex" alignX="center" paddingY="4u">
          <Spinner size="lg" />
        </Box>
      ) : failed ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadError} />}
          onRetry={onRetry}
        />
      ) : queries.length === 0 ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.emptyLinked} />
        </Text>
      ) : (
        <List spacing="1.5u">
          {queries.map((issue) => (
            <ListItem key={issue.id}>
              <Row spacing="1u" alignY="start" constrainChildren={false}>
                <Box display="flex" paddingTop="0.5u">
                  <IssueStatusIcon status={issue.status} />
                </Box>
                <Box minWidth="0" flexSize="fill">
                  <Text size="small" weight="medium" dir="auto" lang="" breakBehavior="anywhere">
                    {issue.title}
                  </Text>
                  {/* In place of the details, so the row keeps its size. */}
                  {markOf(issue.id) ?? (
                    <Row spacing="1.5u" spacingY="0.5u" wrap="wrap" constrainChildren={false}>
                      <Text tagName="span" size="xsmall" tone="subtle">
                        {issueStatusLabel(intl, issue.status)}
                      </Text>
                      {issue.identifier ? (
                        <Text tagName="span" size="xsmall" tone="subtle">
                          {issue.identifier}
                        </Text>
                      ) : null}
                      {issue.assignee ? (
                        <Row spacing="0.5u" width="auto" minWidth="0" constrainChildren={false}>
                          <PersonAvatar
                            size="xs"
                            userId={issue.assigneeUserId}
                            name={issue.assignee}
                          />
                          <Text tagName="span" size="xsmall" tone="subtle" dir="auto" lang="">
                            {issue.assignee}
                          </Text>
                        </Row>
                      ) : null}
                    </Row>
                  )}
                </Box>
                <Row spacing="0" width="auto" constrainChildren={false}>
                  <Button size="sm" variant="ghost" render={<a href={queryHref(issue.id)} />}>
                    <ForwardIcon data-icon="inline-start" />
                    <FormattedMessage {...messages.openIssue} />
                  </Button>
                  {isUnlinked(issue.id) ? (
                    <Button
                      size="sm"
                      variant="outline"
                      pending={isLinking}
                      onClick={() => onLink(issue.id)}
                    >
                      <FormattedMessage {...doneMarkMessages.undo} />
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      pending={unlinkingId === issue.id}
                      disabled={unlinkingId !== undefined}
                      onClick={() => onUnlink(issue.id)}
                    >
                      <LinkBreakIcon data-icon="inline-start" />
                      <FormattedMessage {...messages.unlink} />
                    </Button>
                  )}
                </Row>
              </Row>
            </ListItem>
          ))}
        </List>
      )}
    </FormDialog>
  );
}
