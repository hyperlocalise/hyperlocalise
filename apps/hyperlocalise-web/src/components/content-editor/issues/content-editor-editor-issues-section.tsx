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
import { useEffect, useEffectEvent, useMemo, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { FormattedMessage, useIntl } from "react-intl";
import { XIcon, PlusIcon } from "@phosphor-icons/react";

import { WorkspaceIssueGroupedList } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/workspace-issue-grouped-list";
import type { IssueGroupedListItem } from "@/packages/queries/tracking-queries/issue-grouped-list";
import { buildIssueDetailHref } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-detail-utils";
import { WorkspaceCreateIssueDialog } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/workspace-create-issue-dialog";
import type { NewIssueStringLink } from "@/packages/queries/creating-queries/create-issue-dialog";
import { issueSheetCreateIssueDialogMessages } from "@/packages/queries/creating-queries/create-issue-dialog.messages";
import { useContentEditorResults } from "@/packages/content-editor/showing-results/use-results";
import { isOpenIssueStatus } from "@/packages/content-editor/filtering-strings/queue-filter";
import { emptyStateSourceLabel } from "@/packages/strings/describing-strings/empty-state-source-label";
import { Box } from "@/components/ui/layout/box";
import { Text, Title } from "@/components/ui/typography";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { withSyncedFields } from "@/lib/harmonia/synced-query-fields";
import { useSyncedQueryList } from "@/lib/harmonia/use-synced-queries";

import {
  CAT_ISSUE_GUIDANCE_OPEN_EVENT,
  EMPTY_CAT_ISSUE_GUIDANCE_STATUS,
  setCatIssueGuidanceStatus,
} from "./content-editor-issue-guidance-event";
import { contentEditorEditorIssuesSectionMessages as messages } from "./content-editor-editor-issues-section.messages";

type ContentEditorIssueSheetIssue = {
  id: string;
  identifier: string;
  title: string;
  status: string;
  targetLocale: string | null;
  assignee: string | null;
  assigneeUserId: string | null;
  updatedAt: string;
  values?: Record<string, unknown>;
};

/** Maximum accepted by the issue sheet list endpoint. */
const SEGMENT_ISSUE_PAGE_SIZE = 100;
/** Bounds the paging loop; one string in one locale never gets close to this. */
const SEGMENT_ISSUE_MAX_PAGES = 5;
const ISSUE_PANEL_FRAME_CLASSNAME =
  "fixed inset-x-2 bottom-[calc(var(--app-shell-plan-footer-height)+0.5rem)] z-panel flex h-[min(44rem,calc(100svh-var(--app-shell-plan-footer-height)-1rem))] flex-col overflow-hidden rounded-xl border border-border bg-background shadow-floating sm:inset-x-auto sm:end-3 sm:w-[38rem]";

function cellString(value: unknown) {
  if (value == null) {
    return "";
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return JSON.stringify(value) ?? "";
}

export function ContentEditorEditorIssuesSection({
  organizationSlug,
  projectId,
  translationKeyId,
  targetLocale,
  stringLink,
  canCreate,
  onOpenIssueCountChange,
  open = false,
  onOpenChange,
  createOpen = false,
  onCreateOpenChange,
}: {
  organizationSlug: string;
  projectId: string;
  translationKeyId: string | null;
  targetLocale: string | null;
  stringLink: NewIssueStringLink | null;
  canCreate: boolean;
  onOpenIssueCountChange?: (openIssueCount: number) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** The New query dialog. It opens with or without the panel. */
  createOpen?: boolean;
  onCreateOpenChange?: (open: boolean) => void;
}) {
  const intl = useIntl();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const results = useContentEditorResults();
  const requestFailed = intl.formatMessage(messages.requestFailed);
  const openIssueGuidance = useEffectEvent(() => {
    onOpenChange?.(true);
  });
  const reportOpenIssueCount = useEffectEvent((openCount: number) => {
    onOpenIssueCountChange?.(openCount);
  });

  useEffect(() => {
    function handleOpenIssueGuidance() {
      openIssueGuidance();
    }

    window.addEventListener(CAT_ISSUE_GUIDANCE_OPEN_EVENT, handleOpenIssueGuidance);
    return () => {
      window.removeEventListener(CAT_ISSUE_GUIDANCE_OPEN_EVENT, handleOpenIssueGuidance);
    };
  }, []);

  // A translation key is shared across locales, so scope to the locale being
  // edited to match the segment the panel is showing.
  const apiQuery = useMemo(() => {
    const query: {
      status: "all";
      sort: "status";
      sortDir: "asc";
      limit: number;
      translationKeyId?: string;
      locale?: string;
    } = {
      status: "all",
      sort: "status",
      sortDir: "asc",
      limit: SEGMENT_ISSUE_PAGE_SIZE,
    };
    if (translationKeyId) {
      query.translationKeyId = translationKeyId;
    }
    if (targetLocale) {
      query.locale = targetLocale;
    }
    return query;
  }, [targetLocale, translationKeyId]);

  // Share the `issue-sheet` key prefix so issue mutations elsewhere (assignee
  // edits, status changes) patch and invalidate this list too.
  const queryKey = useMemo(
    () => ["issue-sheet", organizationSlug, projectId, apiQuery] as const,
    [apiQuery, organizationSlug, projectId],
  );

  const issuesQuery = useQuery({
    queryKey,
    enabled: Boolean(translationKeyId),
    // The endpoint's `summary` counts the whole project, so status group counts
    // and the open-issue badge have to come from the rows themselves. Page until
    // the segment's filtered `total` is covered rather than showing a truncated
    // first page as if it were everything.
    queryFn: async () => {
      const issues: ContentEditorIssueSheetIssue[] = [];

      for (let page = 0; page < SEGMENT_ISSUE_MAX_PAGES; page += 1) {
        try {
          const body = await goSvcClient.issueSheet.list(organizationSlug, projectId, {
            ...apiQuery,
            offset: page * SEGMENT_ISSUE_PAGE_SIZE,
          });
          issues.push(...(body.issues as ContentEditorIssueSheetIssue[]));

          const total = body.total ?? issues.length;
          if (body.issues.length === 0 || issues.length >= total) {
            break;
          }
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, requestFailed), { cause: error });
        }
      }

      return { issues };
    },
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({
      queryKey: ["issue-sheet", organizationSlug, projectId],
    });
  };

  // Only while the panel shows them: most people who open the editor never do.
  const newerQuery = useSyncedQueryList({
    projectId,
    enabled: open && Boolean(translationKeyId),
    onChange: () => void refresh(),
  });
  const { data, dataUpdatedAt } = issuesQuery;
  const issues = useMemo(
    () => withSyncedFields(data?.issues ?? [], newerQuery, dataUpdatedAt),
    [data?.issues, dataUpdatedAt, newerQuery],
  );
  const listIssues: IssueGroupedListItem[] = useMemo(
    () =>
      issues.map((issue) => ({
        id: issue.id,
        identifier: issue.identifier,
        projectId,
        title: issue.title,
        status: issue.status,
        targetLocale: issue.targetLocale,
        assignee: issue.assignee,
        assigneeUserId: issue.assigneeUserId,
        updatedAt: issue.updatedAt,
        priority: cellString(issue.values?.priority) || null,
      })),
    [issues, projectId],
  );
  const openIssueCount = issues.filter((issue) => isOpenIssueStatus(issue.status)).length;

  useEffect(() => {
    if (issuesQuery.data) {
      reportOpenIssueCount(openIssueCount);
    }
    setCatIssueGuidanceStatus({ available: true, openIssueCount });
  }, [issuesQuery.data, openIssueCount]);

  useEffect(() => {
    return () => setCatIssueGuidanceStatus(EMPTY_CAT_ISSUE_GUIDANCE_STATUS);
  }, []);

  const createDialog =
    canCreate && stringLink ? (
      <WorkspaceCreateIssueDialog
        open={createOpen}
        onOpenChange={(next) => onCreateOpenChange?.(next)}
        organizationSlug={organizationSlug}
        projectId={projectId}
        stringLink={stringLink}
        // CAT's fixed default, independent of the project's configured default template. Still
        // swappable or removable in the dialog before creating.
        initialTemplateKey="tpl_context_request"
        onCreated={async () => {
          results.showOnString(stringLink.segmentId, {
            title: intl.formatMessage(issueSheetCreateIssueDialogMessages.issueAdded),
          });
          await refresh();
        }}
      />
    ) : null;

  if (!open) {
    return createDialog;
  }

  if (!translationKeyId) {
    return (
      <IssuePanelFrame canCreate={false} onClose={() => onOpenChange?.(false)}>
        <Box
          display="flex"
          minHeight="0"
          flexSize="grow"
          alignY="center"
          alignX="center"
          padding="2u"
        >
          <Box
            width="full"
            borderRadius="panel"
            border="standard"
            background="surface"
            paddingX="2u"
            paddingY="6u"
            textAlign="center"
          >
            <Text size="small" weight="medium" tone="content">
              <FormattedMessage {...messages.unavailable} />
            </Text>
          </Box>
        </Box>
      </IssuePanelFrame>
    );
  }

  return (
    <>
      <IssuePanelFrame
        canCreate={canCreate && Boolean(stringLink)}
        onCreate={() => onCreateOpenChange?.(true)}
        onClose={() => onOpenChange?.(false)}
      >
        <ScrollArea height="fill">
          <Box padding="2u">
            <WorkspaceIssueGroupedList
              organizationSlug={organizationSlug}
              issues={listIssues}
              showProject={false}
              isLoading={issuesQuery.isLoading}
              isError={issuesQuery.isError}
              onIssueActivate={(issue) => {
                router.push(
                  buildIssueDetailHref({
                    organizationSlug,
                    projectId,
                    issueId: issue.id,
                  }),
                );
              }}
              empty={<IssuesEmptyState sourceText={stringLink?.defaultTitle} />}
              error={<FormattedMessage {...messages.loadError} />}
            />
          </Box>
        </ScrollArea>
      </IssuePanelFrame>
      {createDialog}
    </>
  );
}

function IssuesEmptyState({ sourceText }: { sourceText?: string }) {
  const source = emptyStateSourceLabel(sourceText);

  return (
    <Box display="flex" flexDirection="column" spacing="0.5u" paddingX="0.5u" paddingY="1u">
      <Text size="small" weight="medium" tone="content">
        {source ? (
          <FormattedMessage {...messages.emptyTitle} values={{ source }} />
        ) : (
          <FormattedMessage {...messages.emptyTitleUnnamed} />
        )}
      </Text>
      <Text size="small" tone="subtle">
        {source ? (
          <FormattedMessage {...messages.emptyDescription} values={{ source }} />
        ) : (
          <FormattedMessage {...messages.emptyDescriptionUnnamed} />
        )}
      </Text>
    </Box>
  );
}

function IssuePanelFrame({
  canCreate,
  onCreate,
  onClose,
  children,
}: {
  canCreate: boolean;
  onCreate?: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const intl = useIntl();

  return (
    <section
      className={ISSUE_PANEL_FRAME_CLASSNAME}
      aria-label={intl.formatMessage(messages.title)}
    >
      <IssuePanelHeader canCreate={canCreate} onCreate={onCreate} onClose={onClose} />
      {children}
    </section>
  );
}

function IssuePanelHeader({
  canCreate,
  onCreate,
  onClose,
}: {
  canCreate: boolean;
  onCreate?: () => void;
  onClose: () => void;
}) {
  const intl = useIntl();

  return (
    <Box
      tagName="header"
      display="flex"
      flexSize="fixed"
      minHeight="header"
      alignY="center"
      spacing="1u"
      border="bottom"
      paddingX="1.5u"
    >
      <Title
        tagName="h2"
        minWidth="0"
        flexSize="grow"
        lineClamp={1}
        typographyRole="card-title"
        tone="content"
      >
        <FormattedMessage {...messages.title} />
      </Title>
      {canCreate && onCreate ? (
        <Button type="button" variant="ghost" size="sm" onClick={onCreate}>
          <PlusIcon data-icon="inline-start" />
          <FormattedMessage {...messages.createIssue} />
        </Button>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={intl.formatMessage(messages.close)}
        onClick={onClose}
      >
        <XIcon className="size-3.5" />
      </Button>
    </Box>
  );
}
