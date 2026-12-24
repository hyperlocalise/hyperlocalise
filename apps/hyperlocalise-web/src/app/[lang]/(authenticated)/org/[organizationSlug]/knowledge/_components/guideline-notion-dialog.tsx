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
import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { FileTextIcon } from "@phosphor-icons/react";
import { siNotion } from "simple-icons";
import { FormattedMessage, useIntl } from "react-intl";

import { buildOrganizationPath } from "@/components/app-shell/navigation-config";
import {
  guidelineSourceProblem,
  isGuidelineSourceErrorCode,
} from "@/components/guideline-source/guideline-source";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { RelativeTime } from "@/components/ui/relative-time";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { useBulkRun } from "@/hooks/use-bulk-run";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { guidelineDocumentPath } from "@/lib/notifications/guideline-document-path";

import { guidelineNotionDialogMessages as messages } from "./guideline-notion-dialog.messages";

const SEARCH_DELAY_MS = 300;
const CONNECTION_ERRORS = new Set(["pipes_not_connected", "pipes_needs_reauthorization"]);

type ChosenPage = { id: string; title: string };
type ListedPage = ChosenPage & { icon?: string | null; lastEditedAt?: string };
type FailedPage = { page: ChosenPage; error: unknown };

function errorCode(error: unknown): string | null {
  return error instanceof GoSvcClientError ? error.code : null;
}

function isConnectionError(error: unknown): boolean {
  return CONNECTION_ERRORS.has(errorCode(error) ?? "");
}

function useDelayed(value: string): string {
  const [delayed, setDelayed] = useState(value);
  useEffect(() => {
    const timeout = window.setTimeout(() => setDelayed(value), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [value]);
  return delayed;
}

function PageList({
  label,
  pages,
  chosen,
  disabled,
  onToggle,
}: {
  label: string;
  pages: ListedPage[];
  chosen: ChosenPage[];
  disabled: boolean;
  onToggle: (page: ChosenPage, checked: boolean) => void;
}) {
  return (
    <List variant="rows" aria-label={label}>
      {pages.map((page) => (
        <ListItem key={page.id}>
          <label className="flex cursor-pointer items-start gap-2.5 has-data-disabled:cursor-not-allowed">
            <Checkbox
              align="text"
              checked={chosen.some(({ id }) => id === page.id)}
              disabled={disabled}
              onCheckedChange={(checked) => onToggle(page, checked === true)}
            />
            <Text tagName="span" size="small" tone="subtle" aria-hidden="true">
              {page.icon || <FileTextIcon className="mt-0.5 size-4" />}
            </Text>
            <Box tagName="span" minWidth="0" flexSize="grow">
              <Text tagName="span" display="block" size="small" breakBehavior="anywhere">
                {page.title || <FormattedMessage {...messages.untitled} />}
              </Text>
              {page.lastEditedAt ? (
                <Text tagName="span" display="block" size="xsmall" tone="subtle">
                  <FormattedMessage
                    {...messages.edited}
                    values={{
                      time: <RelativeTime value={page.lastEditedAt} showTooltip={false} />,
                    }}
                  />
                </Text>
              ) : null}
            </Box>
          </label>
        </ListItem>
      ))}
    </List>
  );
}

function ConnectNotion({
  organizationSlug,
  reconnect,
}: {
  organizationSlug: string;
  reconnect: boolean;
}) {
  return (
    <Empty size="compact">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SimpleBrandIcon icon={siNotion} colored />
        </EmptyMedia>
        <EmptyTitle>
          <FormattedMessage {...(reconnect ? messages.reconnectTitle : messages.connectTitle)} />
        </EmptyTitle>
        <EmptyDescription>
          <FormattedMessage {...messages.connectHint} />
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button
          size="sm"
          render={<Link href={buildOrganizationPath(organizationSlug, "integrations")} />}
        >
          <FormattedMessage {...messages.openIntegrations} />
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function FailedPages({
  organizationSlug,
  failures,
}: {
  organizationSlug: string;
  failures: FailedPage[];
}) {
  const intl = useIntl();
  const reason = (error: unknown): ReactNode => {
    const code = errorCode(error);
    if (isGuidelineSourceErrorCode(code)) return guidelineSourceProblem(code, intl);
    if (code === "guideline_source_already_linked") {
      const { documentId, title } = (error as GoSvcClientError).details as {
        documentId: string;
        title: string;
      };
      return (
        <FormattedMessage
          {...messages.alreadyLinked}
          values={{
            title,
            link: (chunks) => (
              <Link
                href={guidelineDocumentPath(organizationSlug, documentId)}
                className="underline underline-offset-2"
              >
                {chunks}
              </Link>
            ),
          }}
        />
      );
    }
    if (code === "guideline_source_unavailable") return intl.formatMessage(messages.linkFailed);
    return goSvcErrorMessage(error, intl.formatMessage(messages.linkFailed));
  };
  return (
    <Alert intent="destructive" size="compact" announce="urgent">
      <AlertTitle>
        <FormattedMessage {...messages.failed} values={{ count: failures.length }} />
      </AlertTitle>
      <AlertDescription>
        <List size="small" spacing="0.5u">
          {failures.map(({ page, error }) => (
            <ListItem key={page.id}>
              <Text tagName="span" size="inherit" weight="medium" breakBehavior="anywhere">
                {page.title || <FormattedMessage {...messages.untitled} />}
              </Text>{" "}
              {reason(error)}
            </ListItem>
          ))}
        </List>
      </AlertDescription>
    </Alert>
  );
}

type GuidelineNotionDialogProps = {
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  /** Where the new guidelines apply, from the upload page. */
  locales: string[];
  isGlobal: boolean;
  /** The guidelines that were made. Called once, when the dialog is done. */
  onLinked: (documentIds: string[]) => void;
};

/** Picks Notion pages and makes a guideline of each, which then follows its page. */
export function GuidelineNotionDialog({
  open,
  ...props
}: GuidelineNotionDialogProps & { open: boolean }) {
  // Mounted while open, so each time starts with nothing chosen.
  return open ? <OpenGuidelineNotionDialog {...props} /> : null;
}

function OpenGuidelineNotionDialog({
  onOpenChange,
  organizationSlug,
  locales,
  isGlobal,
  onLinked,
}: GuidelineNotionDialogProps) {
  const intl = useIntl();
  const { client, loading } = useGoSvcClient();
  const [search, setSearch] = useState("");
  const query = useDelayed(search.trim());
  const [chosen, setChosen] = useState<ChosenPage[]>([]);
  const [failures, setFailures] = useState<FailedPage[]>([]);
  /** The guidelines made so far, and the pages they come from. */
  const [linked, setLinked] = useState<{ documentId: string; pageId: string }[]>([]);
  /** Set in the second step: the pages inside the ones that were added. */
  const [subpages, setSubpages] = useState<ChosenPage[] | null>(null);
  const linkRun = useBulkRun<"link">();

  const pagesQuery = useInfiniteQuery({
    queryKey: ["notion-pages", organizationSlug, query],
    enabled: !loading,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      client.notion.listPages(organizationSlug, { query, cursor: pageParam }, { signal }),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: (count, error) => !isConnectionError(error) && count < 2,
  });
  const pages = pagesQuery.data?.pages.flatMap((page) => page.pages) ?? [];
  const disconnected = isConnectionError(pagesQuery.error);

  const finish = (made: typeof linked) => {
    onOpenChange(false);
    if (made.length > 0) onLinked(made.map(({ documentId }) => documentId));
  };

  const toggle = (page: ChosenPage, checked: boolean) => {
    setChosen((current) => {
      const others = current.filter(({ id }) => id !== page.id);
      return checked ? [...others, { id: page.id, title: page.title }] : others;
    });
  };

  const link = async () => {
    if (chosen.length === 0) {
      finish(linked);
      return;
    }
    setFailures([]);
    const made = [...linked];
    const failed: FailedPage[] = [];
    const inside = new Map<string, ChosenPage>();
    await linkRun.run("link", {
      items: chosen,
      run: async ([page]) => {
        if (!page) return;
        try {
          const result = await client.guidelines.linkDocument(organizationSlug, {
            provider: "notion",
            externalId: page.id,
            locales,
            isGlobal,
          });
          made.push({ documentId: result.document.id, pageId: page.id });
          for (const subpage of result.subpages) inside.set(subpage.id, subpage);
        } catch (error) {
          failed.push({ page, error });
        }
      },
    });
    for (const subpage of subpages ?? []) {
      if (!chosen.some(({ id }) => id === subpage.id)) inside.delete(subpage.id);
    }
    for (const { pageId } of made) inside.delete(pageId);
    setLinked(made);
    setFailures(failed);
    // A page that is a guideline already can't work on the next try either.
    setChosen(
      failed
        .filter(({ error }) => errorCode(error) !== "guideline_source_already_linked")
        .map(({ page }) => page),
    );
    if (inside.size > 0) {
      setSubpages([...failed.map(({ page }) => page), ...inside.values()]);
    } else if (failed.length === 0) {
      finish(made);
    }
  };

  // Enter in the search field looks for pages. It must not add the chosen ones.
  const keepEnterInSearch = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) event.preventDefault();
  };

  const pageList = () => {
    if (disconnected) {
      return (
        <ConnectNotion
          organizationSlug={organizationSlug}
          reconnect={errorCode(pagesQuery.error) === "pipes_needs_reauthorization"}
        />
      );
    }
    if (pagesQuery.isError && pages.length === 0) {
      return (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadFailed} />}
          onRetry={() => void pagesQuery.refetch()}
        />
      );
    }
    if (loading || pagesQuery.isPending) {
      return (
        <Rows spacing="1u" aria-busy="true">
          <Skeleton height={8} width="full" />
          <Skeleton height={8} width="full" />
          <Skeleton height={8} width="full" />
        </Rows>
      );
    }
    if (pages.length === 0) {
      return (
        <Empty size="compact">
          <EmptyHeader>
            <EmptyTitle>
              <FormattedMessage {...messages.noPages} />
            </EmptyTitle>
            <EmptyDescription>
              <FormattedMessage {...messages.noPagesHint} />
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      );
    }
    return (
      <Rows spacing="1u">
        <PageList
          label={intl.formatMessage(messages.pages)}
          pages={pages}
          chosen={chosen}
          disabled={linkRun.isRunning}
          onToggle={toggle}
        />
        {pagesQuery.hasNextPage ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            width="content"
            pending={pagesQuery.isFetchingNextPage}
            onClick={() => void pagesQuery.fetchNextPage()}
          >
            <FormattedMessage {...messages.showMore} />
          </Button>
        ) : null}
      </Rows>
    );
  };

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open && !linkRun.isRunning) finish(linked);
      }}
      title={<FormattedMessage {...(subpages ? messages.subpagesTitle : messages.title)} />}
      description={
        <FormattedMessage {...(subpages ? messages.subpagesHint : messages.description)} />
      }
      note={disconnected ? undefined : <FormattedMessage {...messages.note} />}
      submitLabel={
        subpages && chosen.length === 0 ? (
          <FormattedMessage {...messages.skipSubpages} />
        ) : (
          <FormattedMessage {...messages.submit} values={{ count: chosen.length }} />
        )
      }
      submitDisabled={!subpages && chosen.length === 0}
      pending={linkRun.isRunning}
      onSubmit={() => void link()}
    >
      {failures.length > 0 ? (
        <FailedPages organizationSlug={organizationSlug} failures={failures} />
      ) : null}
      {subpages ? (
        <>
          <Text size="small" tone="subtle" wrapStyle="pretty">
            <FormattedMessage {...messages.subpagesHint} />
          </Text>
          <PageList
            label={intl.formatMessage(messages.subpages)}
            pages={subpages}
            chosen={chosen}
            disabled={linkRun.isRunning}
            onToggle={toggle}
          />
        </>
      ) : (
        <>
          {disconnected ? null : (
            <SearchField
              autoFocus
              value={search}
              onValueChange={setSearch}
              onKeyDown={keepEnterInSearch}
              label={intl.formatMessage(messages.search)}
              placeholder={intl.formatMessage(messages.search)}
              pending={pagesQuery.isFetching && !pagesQuery.isFetchingNextPage}
            />
          )}
          {pageList()}
        </>
      )}
    </FormDialog>
  );
}
