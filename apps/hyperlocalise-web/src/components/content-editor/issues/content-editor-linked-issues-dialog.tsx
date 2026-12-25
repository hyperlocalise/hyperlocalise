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
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { WorkspaceCreateIssueDialog } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/workspace-create-issue-dialog";
import type { NewIssueStringLink } from "@/packages/queries/creating-queries/create-issue-dialog";
import { Row } from "@/components/ui/layout/row";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Text } from "@/components/ui/typography";
import { LoadError } from "@/components/ui/load-error";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useHarmoniaReads } from "@/lib/harmonia/harmonia-provider";
import { queryChange, sendQueryEdit, whenOnline } from "@/lib/harmonia/query-edits";
import { withSyncedFields } from "@/lib/harmonia/synced-query-fields";
import { useSyncedQueryList } from "@/lib/harmonia/use-synced-queries";

import { contentEditorLinkedIssuesDialogMessages as messages } from "./content-editor-linked-issues-dialog.messages";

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
  const { client: goSvcClient } = useGoSvcClient();
  const reads = useHarmoniaReads();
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

  const saveLink = async (
    issueId: string,
    change: Record<string, string | null>,
    failed: string,
  ) => {
    const intent = queryChange(issueId, change);
    if (intent && reads?.canEditQueries(projectId)) {
      // A refusal comes much later here, once the connection is back.
      await sendQueryEdit(reads, projectId, intent, (error) => toast.error(error.message));
      return;
    }
    await whenOnline();
    try {
      await goSvcClient.issueSheet.update(organizationSlug, projectId, issueId, change);
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, failed), { cause: error });
    }
  };
  // Without this a change made offline would wait in the page, and be lost with it.
  const networkMode = reads ? "always" : "online";

  const linkIssue = useMutation({
    networkMode,
    mutationFn: async (issueId: string) => {
      if (!segment?.translationKeyId) {
        throw new Error(intl.formatMessage(messages.linkingUnavailable));
      }
      await saveLink(
        issueId,
        {
          translationKeyId: segment.translationKeyId,
          segmentId: segment.segmentId,
          sourcePath: segment.sourcePath,
          targetLocale: segment.targetLocale,
          linkKind: "content_editor_segment",
        },
        intl.formatMessage(messages.linkFailed),
      );
    },
    onSuccess: async () => {
      toast.success(intl.formatMessage(messages.linked));
      setLinkPickerOpen(false);
      setLinkSearch("");
      await invalidateLinked();
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : intl.formatMessage(messages.linkFailed)),
  });

  const unlinkIssue = useMutation({
    networkMode,
    mutationFn: (issueId: string) =>
      saveLink(issueId, { translationKeyId: null }, intl.formatMessage(messages.unlinkFailed)),
    onSuccess: async () => {
      toast.success(intl.formatMessage(messages.unlinked));
      await invalidateLinked();
    },
    onError: (error) =>
      toast.error(
        error instanceof Error ? error.message : intl.formatMessage(messages.unlinkFailed),
      ),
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
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent size="lg" scroll="body" padding="0" spacing="0">
          <DialogHeader inset="standard" divider>
            <DialogTitle>
              <FormattedMessage {...messages.title} />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.description} />
            </DialogDescription>
          </DialogHeader>

          <Box
            display="flex"
            flexWrap="wrap"
            spacing="1u"
            border="bottom"
            paddingX="3u"
            paddingY="1.5u"
          >
            <Button type="button" size="sm" onClick={() => setCreateOpen(true)} disabled={!segment}>
              <FormattedMessage {...messages.createIssue} />
            </Button>
            {canManageLinks ? (
              <Popover open={linkPickerOpen} onOpenChange={setLinkPickerOpen}>
                <PopoverTrigger
                  render={<Button type="button" size="sm" variant="outline" disabled={!segment} />}
                >
                  <FormattedMessage {...messages.linkExisting} />
                </PopoverTrigger>
                <PopoverContent width="lg" padding="0" align="start">
                  <Command filter={false} query={linkSearch} onQueryChange={setLinkSearch}>
                    <CommandInput placeholder={intl.formatMessage(messages.searchIssues)} />
                    <CommandList>
                      {searchIssuesQuery.isLoading ? null : (
                        <CommandGroup>
                          {linkCandidates.map((issue) => (
                            <CommandItem
                              key={issue.id}
                              value={issue.id}
                              disabled={linkIssue.isPending}
                              onSelect={() => linkIssue.mutate(issue.id)}
                            >
                              <Text tagName="span" lineClamp={1} size="inherit">
                                {issue.title}
                              </Text>
                              <Box tagName="span" pushToEnd textSize="xsmall" textTone="subtle">
                                {issue.status}
                              </Box>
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
                      ) : (
                        <FormattedMessage {...messages.noMatches} />
                      )}
                    </CommandEmpty>
                  </Command>
                </PopoverContent>
              </Popover>
            ) : null}
          </Box>

          <ScrollArea overscroll="contain" height="fill">
            <Box paddingX="3u" paddingY="2u">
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
              ) : linkedIssues.length === 0 ? (
                <Text size="small" tone="subtle">
                  <FormattedMessage {...messages.emptyLinked} />
                </Text>
              ) : (
                <List spacing="1u">
                  {linkedIssues.map((issue) => (
                    <Box
                      tagName="li"
                      key={issue.id}
                      display="flex"
                      alignY="start"
                      spacing="1u"
                      borderRadius="standard"
                      border="standard"
                      paddingX="1.5u"
                      paddingY="1u"
                    >
                      <Column alignY="start">
                        <Text lineClamp={1} size="small" weight="medium">
                          {issue.title}
                        </Text>
                        <Text size="xsmall" tone="subtle">
                          {issue.status}
                        </Text>
                      </Column>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        render={<a href={issueDetailHref(issue.id)} />}
                      >
                        <FormattedMessage {...messages.openIssue} />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={unlinkIssue.isPending}
                        onClick={() => unlinkIssue.mutate(issue.id)}
                      >
                        <FormattedMessage {...messages.unlink} />
                      </Button>
                    </Box>
                  ))}
                </List>
              )}
            </Box>
          </ScrollArea>
        </DialogContent>
      </Dialog>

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
          onCreated={async () => {
            await invalidateLinked();
          }}
        />
      ) : null}
    </>
  );
}
