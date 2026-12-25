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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightIcon, LinkBreakIcon, LinkIcon, PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { WorkspaceCreateIssueDialog } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/workspace-create-issue-dialog";
import type { NewIssueStringLink } from "@/packages/queries/creating-queries/create-issue-dialog";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { LoadError } from "@/components/ui/load-error";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { withSyncedFields } from "@/lib/harmonia/synced-query-fields";
import { useSyncedQueryList } from "@/lib/harmonia/use-synced-queries";

import { issueStatusLabel } from "@/packages/queries/tracking-queries/issue-labels";
import { IssueStatusIcon } from "@/packages/queries/tracking-queries/issue-status-icon";

import { contentEditorLinkedIssuesDialogMessages as messages } from "./content-editor-linked-issues-dialog.messages";

const issueKey = (issue: { id: string }) => issue.id;

export type ContentEditorLinkedIssueSegmentContext = {
  segmentId: string;
  segmentKey: string;
  sourceText: string;
  translationKeyId: string | null;
  targetLocale: string;
  sourcePath: string;
};

export function ContentEditorLinkedIssuesDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  segment,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  segment: ContentEditorLinkedIssueSegmentContext | null;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const failure = useFailureNotice();
  const { client: goSvcClient } = useGoSvcClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkSearch, setLinkSearch] = useState("");

  const translationKeyId = segment?.translationKeyId ?? null;
  const canManageLinks = Boolean(translationKeyId);

  const linkedQueryKey = useMemo(
    () => ["cat-linked-issues", organizationSlug, projectId, translationKeyId] as const,
    [organizationSlug, projectId, translationKeyId],
  );

  const linkedIssuesQuery = useQuery({
    queryKey: linkedQueryKey,
    enabled: open && Boolean(translationKeyId),
    queryFn: async () => {
      try {
        const body = await goSvcClient.issueSheet.list(organizationSlug, projectId, {
          translationKeyId: translationKeyId!,
          status: "all",
          sort: "updated_at",
          sortDir: "desc",
          limit: 50,
        });
        return body.issues;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.requestFailed)), {
          cause: error,
        });
      }
    },
  });

  const searchIssuesQuery = useQuery({
    queryKey: ["cat-linkable-issues", organizationSlug, projectId, linkSearch],
    enabled: open && linkPickerOpen && canManageLinks,
    queryFn: async () => {
      try {
        const body = await goSvcClient.issueSheet.list(organizationSlug, projectId, {
          status: "all",
          sort: "updated_at",
          sortDir: "desc",
          limit: 25,
          ...(linkSearch.trim() ? { search: linkSearch.trim() } : {}),
        });
        return body.issues;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.requestFailed)), {
          cause: error,
        });
      }
    },
  });

  const invalidateLinked = async () => {
    await queryClient.invalidateQueries({ queryKey: linkedQueryKey });
  };

  const newerQuery = useSyncedQueryList({
    projectId,
    enabled: open && Boolean(translationKeyId),
    onChange: () => void invalidateLinked(),
  });
  const linkedIssues = withSyncedFields(
    linkedIssuesQuery.data ?? [],
    newerQuery,
    linkedIssuesQuery.dataUpdatedAt,
  );

  const done = useDoneMark();
  const unlinked = useRemovedRow(linkedIssues, issueKey, `${open}:${translationKeyId}`);

  const linkIssue = useMutation({
    mutationFn: async (issueId: string) => {
      if (!segment?.translationKeyId) {
        throw new Error(intl.formatMessage(messages.linkingUnavailable));
      }
      try {
        return await goSvcClient.issueSheet.update(organizationSlug, projectId, issueId, {
          translationKeyId: segment.translationKeyId,
          segmentId: segment.segmentId,
          sourcePath: segment.sourcePath,
          targetLocale: segment.targetLocale,
          linkKind: "content_editor_segment",
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.linkFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async (_issue, issueId) => {
      setLinkPickerOpen(false);
      setLinkSearch("");
      await invalidateLinked();
      unlinked.clear();
      done.show(intl.formatMessage(messages.linked), issueId);
    },
    onMutate: failure.clear,
    onError: (error) => {
      // The list would cover the notice.
      setLinkPickerOpen(false);
      failure.show(intl.formatMessage(messages.linkFailed), error);
    },
  });

  const unlinkIssue = useMutation({
    mutationFn: async (issueId: string) => {
      try {
        return await goSvcClient.issueSheet.update(organizationSlug, projectId, issueId, {
          translationKeyId: null,
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.unlinkFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async (_issue, issueId) => {
      const issue = linkedIssues.find(({ id }) => id === issueId);
      if (issue) unlinked.remove(issue, intl.formatMessage(messages.unlinked), { canUndo: true });
      await invalidateLinked();
    },
    onMutate: failure.clear,
    onError: (error) => failure.show(intl.formatMessage(messages.unlinkFailed), error),
  });

  const linkedIds = new Set(linkedIssues.map((issue) => issue.id));
  const linkCandidates = (searchIssuesQuery.data ?? []).filter(
    (issue) => !linkedIds.has(issue.id) && issue.translationKeyId !== translationKeyId,
  );

  // Keep a stable identity so the create form does not reinitialize (and discard
  // in-progress edits) whenever this dialog rerenders.
  const createStringLink = useMemo<NewIssueStringLink | null>(() => {
    if (!segment) {
      return null;
    }

    return {
      translationKeyId: segment.translationKeyId ?? undefined,
      segmentId: segment.segmentId,
      sourcePath: segment.sourcePath,
      targetLocale: segment.targetLocale,
      defaultTitle: intl.formatMessage(messages.defaultTitle, { key: segment.segmentKey }),
      // Source material the create dialog quotes below the applied template's description
      // skeleton, not the literal description — the only place source survives for segments
      // without a translationKeyId once a template takes over the description.
      defaultDescription: segment.sourceText,
    };
  }, [intl, segment]);

  const issueDetailHref = (issueId: string) =>
    `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/issue-sheet/${encodeURIComponent(issueId)}`;

  return (
    <>
      <FormDialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) failure.clear();
          onOpenChange(nextOpen);
        }}
        title={<FormattedMessage {...messages.title} />}
        description={<FormattedMessage {...messages.description} />}
        failure={failure.notice}
        otherAction={
          <Row spacing="1u" wrap="wrap" width="auto">
            <Button disabled={!segment} onClick={() => setCreateOpen(true)}>
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...messages.createIssue} />
            </Button>
            {canManageLinks ? (
              <Popover open={linkPickerOpen} onOpenChange={setLinkPickerOpen}>
                <PopoverTrigger render={<Button variant="outline" disabled={!segment} />}>
                  <LinkIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.linkExisting} />
                </PopoverTrigger>
                <PopoverContent width="lg" padding="0" align="start">
                  <Command filter={false} query={linkSearch} onQueryChange={setLinkSearch}>
                    <CommandInput placeholder={intl.formatMessage(messages.searchIssues)} />
                    <CommandList>
                      {searchIssuesQuery.isLoading || searchIssuesQuery.isError ? null : (
                        <CommandGroup>
                          {linkCandidates.map((issue) => (
                            <CommandItem
                              key={issue.id}
                              value={issue.id}
                              disabled={linkIssue.isPending}
                              onSelect={() => linkIssue.mutate(issue.id)}
                            >
                              <IssueStatusIcon status={issue.status} />
                              <Box tagName="span" minWidth="0" flexSize="fill">
                                <Text
                                  tagName="span"
                                  display="block"
                                  size="inherit"
                                  dir="auto"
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
                      {searchIssuesQuery.isLoading ? (
                        <Row spacing="0" alignX="center" width="auto">
                          <Spinner />
                        </Row>
                      ) : searchIssuesQuery.isError ? (
                        <LoadError
                          size="compact"
                          frame="none"
                          title={<FormattedMessage {...messages.searchError} />}
                          onRetry={() => void searchIssuesQuery.refetch()}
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
        {!canManageLinks ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.linkingUnavailable} />
          </Text>
        ) : linkedIssuesQuery.isLoading ? (
          <Box display="flex" alignX="center" paddingY="4u">
            <Spinner size="lg" />
          </Box>
        ) : linkedIssuesQuery.isError ? (
          <LoadError
            size="compact"
            title={<FormattedMessage {...messages.loadError} />}
            onRetry={() => void linkedIssuesQuery.refetch()}
          />
        ) : unlinked.rows.length === 0 ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.emptyLinked} />
          </Text>
        ) : (
          <List spacing="1.5u">
            {unlinked.rows.map((issue) => (
              <ListItem key={issue.id}>
                <Row spacing="1u" alignY="start" constrainChildren={false}>
                  <Box display="flex" paddingTop="0.5u">
                    <IssueStatusIcon status={issue.status} />
                  </Box>
                  <Box minWidth="0" flexSize="fill">
                    <Text size="small" weight="medium" dir="auto" breakBehavior="anywhere">
                      {issue.title}
                    </Text>
                    {/* In place of the details, so the row keeps its size. */}
                    {unlinked.markAt(issue.id) ?? done.markAt(issue.id) ?? (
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
                            <Text tagName="span" size="xsmall" tone="subtle" dir="auto">
                              {issue.assignee}
                            </Text>
                          </Row>
                        ) : null}
                      </Row>
                    )}
                  </Box>
                  <Row spacing="0" width="auto" constrainChildren={false}>
                    <Button
                      size="sm"
                      variant="ghost"
                      render={<a href={issueDetailHref(issue.id)} />}
                    >
                      <ArrowRightIcon data-icon="inline-start" />
                      <FormattedMessage {...messages.openIssue} />
                    </Button>
                    {unlinked.markAt(issue.id) ? (
                      <Button
                        size="sm"
                        variant="outline"
                        pending={linkIssue.isPending}
                        onClick={() => linkIssue.mutate(issue.id)}
                      >
                        <FormattedMessage {...doneMarkMessages.undo} />
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        pending={unlinkIssue.isPending && unlinkIssue.variables === issue.id}
                        disabled={unlinkIssue.isPending}
                        onClick={() => unlinkIssue.mutate(issue.id)}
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

      {createStringLink ? (
        <WorkspaceCreateIssueDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          organizationSlug={organizationSlug}
          projectId={projectId}
          stringLink={createStringLink}
          // CAT's fixed default, independent of the project's configured default template. Still
          // swappable or removable in the dialog before creating.
          initialTemplateKey="tpl_context_request"
          onCreated={async (issue) => {
            await invalidateLinked();
            done.show(intl.formatMessage(doneMarkMessages.added), issue.id);
          }}
        />
      ) : null}
    </>
  );
}
