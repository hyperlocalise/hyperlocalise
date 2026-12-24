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
import { useEffect, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { FileTextIcon } from "@phosphor-icons/react";
import { siNotion } from "simple-icons";
import { FormattedMessage, useIntl } from "react-intl";

import { buildOrganizationPath } from "@/components/app-shell/navigation-config";
import { SimpleBrandIcon } from "@/components/integration-logo/simple-brand-icon";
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
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { RelativeTime } from "@/components/ui/relative-time";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { notionPagePickerMessages as messages } from "./notion-page-picker.messages";

const SEARCH_DELAY_MS = 300;
const CONNECTION_ERRORS = new Set(["pipes_not_connected", "pipes_needs_reauthorization"]);

/** A page or a database that somebody chose. */
export type ChosenNotionPage = { id: string; title: string };
type ListedPage = ChosenNotionPage & { icon?: string | null; lastEditedAt?: string };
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

export function UntitledNotionPage() {
  return <FormattedMessage {...messages.untitled} />;
}

export function NotionPageList({
  label,
  pages,
  chosen,
  disabled,
  onToggle,
}: {
  label: string;
  pages: ListedPage[];
  chosen: ChosenNotionPage[];
  disabled: boolean;
  onToggle: (page: ChosenNotionPage, checked: boolean) => void;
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
                {page.title || <UntitledNotionPage />}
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

type NotionPages = ReturnType<typeof useNotionPages>;

/** What the person can choose from: pages, or databases, that their Notion connection can read. */
export function useNotionPages({
  organizationSlug,
  kind,
}: {
  organizationSlug: string;
  kind: "page" | "database";
}) {
  const { client, loading } = useGoSvcClient();
  const [search, setSearch] = useState("");
  const query = useDelayed(search.trim());
  const pagesQuery = useInfiniteQuery({
    queryKey: ["notion-pages", organizationSlug, kind, query],
    enabled: !loading,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      client.notion.listPages(organizationSlug, { query, cursor: pageParam, kind }, { signal }),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    retry: (count, error) => !isConnectionError(error) && count < 2,
  });
  const pages: ListedPage[] = pagesQuery.data?.pages.flatMap((page) => page.pages) ?? [];
  return {
    organizationSlug,
    kind,
    search,
    setSearch,
    loading: loading || pagesQuery.isPending,
    pagesQuery,
    pages,
    /** Nothing can be chosen before Notion is connected, or connected again. */
    disconnected: isConnectionError(pagesQuery.error),
  };
}

/** Searches and lists what `useNotionPages` found, or says why there is nothing to choose. */
export function NotionPagePicker({
  picker,
  ...props
}: {
  picker: NotionPages;
  label: string;
  chosen: ChosenNotionPage[];
  disabled?: boolean;
  onToggle: (page: ChosenNotionPage, checked: boolean) => void;
}) {
  const intl = useIntl();
  const { organizationSlug, kind, search, setSearch, pagesQuery, disconnected } = picker;

  if (disconnected) {
    return (
      <ConnectNotion
        organizationSlug={organizationSlug}
        reconnect={errorCode(pagesQuery.error) === "pipes_needs_reauthorization"}
      />
    );
  }

  // Enter in the search field looks for pages. It must not add the chosen ones.
  const keepEnterInSearch = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) event.preventDefault();
  };
  const searchLabel = intl.formatMessage(
    kind === "page" ? messages.search : messages.searchDatabases,
  );
  return (
    <>
      <SearchField
        autoFocus
        value={search}
        onValueChange={setSearch}
        onKeyDown={keepEnterInSearch}
        label={searchLabel}
        placeholder={searchLabel}
        pending={pagesQuery.isFetching && !pagesQuery.isFetchingNextPage}
      />
      <FoundPages picker={picker} {...props} />
    </>
  );
}

function FoundPages({
  picker,
  label,
  chosen,
  disabled = false,
  onToggle,
}: {
  picker: NotionPages;
  label: string;
  chosen: ChosenNotionPage[];
  disabled?: boolean;
  onToggle: (page: ChosenNotionPage, checked: boolean) => void;
}) {
  const { kind, pagesQuery, pages, loading } = picker;
  if (pagesQuery.isError && pages.length === 0) {
    return (
      <LoadError
        size="compact"
        title={
          <FormattedMessage
            {...(kind === "page" ? messages.loadFailed : messages.loadDatabasesFailed)}
          />
        }
        onRetry={() => void pagesQuery.refetch()}
      />
    );
  }
  if (loading) {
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
            <FormattedMessage {...(kind === "page" ? messages.noPages : messages.noDatabases)} />
          </EmptyTitle>
          <EmptyDescription>
            <FormattedMessage
              {...(kind === "page" ? messages.noPagesHint : messages.noDatabasesHint)}
            />
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <Rows spacing="1u">
      <NotionPageList
        label={label}
        pages={pages}
        chosen={chosen}
        disabled={disabled}
        onToggle={onToggle}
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
}
